//! Tray icon. Left-click opens Pad Companion; right-click opens a small custom menu (tray.html): the
//! pad's photo, name, connection and battery ring, then Open, Settings, Start with Windows and Quit.
//!
//! The menu is a WebView window built hidden at startup, so it opens at once. Right-click shows it and
//! clicking away hides it again; while hidden its page is suspended and kept to low memory.

use crate::{open_window, open_window_at, quit};
use pad_core::bridge::{Status, Transport};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2_19, ICoreWebView2_3, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
};
use webview2_com::TrySuspendCompletedHandler;
use windows_core::Interface;

pub const MENU: &str = "traymenu";
/// Menu size in logical pixels (tray.html is laid out for exactly this, shadow margin included).
const W: f64 = 316.0;
const H: f64 = 280.0;

pub fn status_text(s: &Status) -> String {
    if !s.vigem_ok {
        return "ViGEmBus driver missing".into();
    }
    match s.connection {
        None => "Controller not connected".into(),
        Some(Transport::Usb) => "Connected · USB cable".into(),
        Some(Transport::Bluetooth) => {
            let mut t = "Connected · Bluetooth".to_string();
            if let Some(b) = s.battery {
                t += &format!(" · {b}%");
            }
            t
        }
    }
}

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().cloned().expect("bundled icon"))
        .tooltip("Pad Companion")
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button, button_state: MouseButtonState::Up, position, .. } = e {
                match button {
                    MouseButton::Left => {
                        hide_menu(tray.app_handle());
                        open_window(tray.app_handle());
                    }
                    MouseButton::Right => toggle_menu(tray.app_handle(), position),
                    _ => {}
                }
            }
        })
        .build(app)?;
    prewarm(app);
    Ok(())
}

/// The menu page has loaded (tray_loaded), so an open is just show and focus.
static LOADED: AtomicBool = AtomicBool::new(false);
/// A right-click came before the page had loaded: tray_loaded opens it.
static OPEN_PENDING: AtomicBool = AtomicBool::new(false);

/// Builds the menu hidden, so a right-click only has to show it: starting WebView2 on every click took
/// most of a second.
fn prewarm(app: &AppHandle) {
    LOADED.store(false, Ordering::SeqCst);
    let handle = app.clone();
    crate::build_window(move || {
        if handle.get_webview_window(MENU).is_some() {
            return;
        }
        let built = WebviewWindowBuilder::new(&handle, MENU, WebviewUrl::App("tray.html".into()))
            .title("Pad Companion menu")
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .resizable(false)
            .maximizable(false)
            .minimizable(false)
            .skip_taskbar(true)
            .always_on_top(true)
            .inner_size(W, H)
            .visible(false)
            .focused(false)
            .build();
        match built {
            Ok(win) => {
                let h = handle.clone();
                win.on_window_event(move |e| {
                    if let WindowEvent::Focused(false) = e {
                        hide_if_clicked_away(&h);
                    }
                });
            }
            Err(e) => pad_core::log!("tray menu create failed: {e}"),
        }
    });
}

/// Hidden, the menu's page is suspended and WebView2 is asked to trim its memory; shown, it runs again.
fn wake(w: &WebviewWindow, awake: bool) {
    let _ = w.with_webview(move |wv| unsafe {
        let c = wv.controller();
        let _ = c.SetIsVisible(awake); // true also resumes a suspended page
        let Ok(core) = c.CoreWebView2() else { return };
        if let Ok(v19) = core.cast::<ICoreWebView2_19>() {
            let level = if awake { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW };
            let _ = v19.SetMemoryUsageTargetLevel(level);
        }
        if !awake {
            if let Ok(v3) = core.cast::<ICoreWebView2_3>() {
                let _ = v3.TrySuspend(&TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(()))));
            }
        }
    });
}

fn hide_menu(app: &AppHandle) {
    OPEN_PENDING.store(false, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window(MENU) {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
            wake(&w, false);
        }
    }
}

/// Focus loss hides the menu only when it is real. WebView2 moves focus into its own child window, so
/// the menu can report Focused(true) then Focused(false) at once; hiding on that hid every menu before
/// it could appear. So wait a moment, then hide only a menu that is on screen and still unfocused.
fn hide_if_clicked_away(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(150));
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(w) = handle.get_webview_window(MENU) {
                if w.is_visible().unwrap_or(false) && !w.is_focused().unwrap_or(true) {
                    hide_menu(&handle);
                }
            }
        });
    });
}

/// Where the menu goes: next to the cursor (above it with a bottom taskbar, below it with a top one),
/// kept inside the monitor's work area.
fn place(app: &AppHandle, at: PhysicalPosition<f64>) -> PhysicalPosition<f64> {
    let monitor = app.monitor_from_point(at.x, at.y).ok().flatten().or_else(|| app.primary_monitor().ok().flatten());
    let (scale, area) = match &monitor {
        Some(m) => (m.scale_factor(), Some(*m.work_area())),
        None => (1.0, None),
    };
    let (w, h) = (W * scale, H * scale);
    let (mut x, mut y) = (at.x - w + 24.0 * scale, at.y - h - 6.0 * scale);
    if let Some(a) = area {
        let (l, t) = (a.position.x as f64, a.position.y as f64);
        let (r, b) = (l + a.size.width as f64, t + a.size.height as f64);
        if y < t {
            y = at.y + 6.0 * scale; // taskbar at the top of the screen
        }
        x = x.clamp(l + 4.0, (r - w - 4.0).max(l));
        y = y.clamp(t + 4.0, (b - h).max(t));
    }
    PhysicalPosition::new(x, y)
}

/// Opens the menu at the cursor; a second right-click while it is open hides it.
fn toggle_menu(app: &AppHandle, at: PhysicalPosition<f64>) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let Some(w) = handle.get_webview_window(MENU) else {
            // The warm menu is gone (its WebView2 failed): build it again and open it once loaded.
            OPEN_PENDING.store(true, Ordering::SeqCst);
            prewarm(&handle);
            return;
        };
        if w.is_visible().unwrap_or(false) {
            hide_menu(&handle);
            return;
        }
        let _ = w.set_position(place(&handle, at));
        if LOADED.load(Ordering::SeqCst) {
            // tray.js refreshes the pad card, then calls tray_ready to show it.
            wake(&w, true);
            let _ = w.emit("menu-open", ());
        } else {
            OPEN_PENDING.store(true, Ordering::SeqCst);
        }
    });
}

/// What the menu's buttons do.
#[tauri::command]
pub fn tray_action(app: AppHandle, action: String) {
    hide_menu(&app);
    match action.as_str() {
        "open" => open_window(&app),
        "settings" => open_window_at(&app, Some("other")),
        "quit" => quit(&app),
        _ => {}
    }
}

/// The menu's Start with Windows switch. Saved here rather than by the menu page, and sent to the main
/// window, so its own copy of the settings can't later overwrite the change.
#[tauri::command]
pub fn tray_set_autostart(app: AppHandle, state: tauri::State<'_, crate::AppState>, on: bool) -> Result<(), String> {
    let mut s = crate::ipc::get_settings(state.clone());
    if s.start_with_windows == on {
        return Ok(());
    }
    s.start_with_windows = on;
    crate::ipc::set_settings(app.clone(), state, s)?;
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.emit("autostart", on);
    }
    Ok(())
}

/// tray.js calls this once the refreshed menu is drawn: show and focus (clicking away then hides it).
#[tauri::command]
pub fn tray_ready(window: WebviewWindow) {
    let _ = window.show();
    let _ = window.set_focus();
}

/// tray.js calls this once the page has first loaded: open it if a right-click is waiting, otherwise
/// suspend it until one comes. Returns whether it opened.
#[tauri::command]
pub fn tray_loaded(window: WebviewWindow) -> bool {
    LOADED.store(true, Ordering::SeqCst);
    let open = OPEN_PENDING.swap(false, Ordering::SeqCst);
    if open {
        tray_ready(window);
    } else {
        wake(&window, false);
    }
    open
}

/// Status goes to the tooltip always, and to the menu while it is on screen (it re-reads it on open).
pub fn set_status(app: &AppHandle, s: &Status) {
    let text = status_text(s);
    if let Some(icon) = app.tray_by_id("main") {
        let _ = icon.set_tooltip(Some(format!("Pad Companion — {text}")));
    }
    if let Some(w) = app.get_webview_window(MENU) {
        if w.is_visible().unwrap_or(false) {
            let _ = w.emit("status", s);
        }
    }
}
