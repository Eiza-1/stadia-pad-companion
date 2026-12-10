// Shell: sidebar navigation, profile switcher, connection status, driver banners and the pages.

import { settings, status, save, onSettings, onStatus, invoke, toast, appInfo } from "./ipc.js";
import { applyPadState } from "./pad.js";
import * as overview from "./pages/overview.js";
import * as mapping from "./pages/mapping.js";
import * as special from "./pages/special.js";
import * as sticks from "./pages/sticks.js";
import * as triggers from "./pages/triggers.js";
import * as rumble from "./pages/rumble.js";
import * as performance from "./pages/performance.js";
import * as profiles from "./pages/profiles.js";
import * as other from "./pages/other.js";

const PAGES = { overview, mapping, special, sticks, triggers, rumble, performance, profiles, other };
/** Pages that show live input or stats; the bridge streams events only while one of these is open. */
export const LIVE_PAGES = new Set(["overview", "mapping", "special", "sticks", "triggers", "performance"]);
export let page = "overview";
const $ = (id) => document.getElementById(id);

/** The support site (site/ in the repo, published to GitHub Pages): bug reports and feature requests
 *  become GitHub issues there. The app's details ride along so the report form is pre-filled. */
const SUPPORT_SITE = "https://eiza-1.github.io/stadia-pad-companion/";
let appVersion = "";
appInfo().then((i) => (appVersion = i?.version || "")).catch(() => {});
function supportUrl() {
  const p = new URLSearchParams();
  if (appVersion) p.set("v", appVersion);
  p.set("conn", status?.connection || "none");
  const fw = status?.device?.firmware || status?.device?.version;
  if (fw) p.set("fw", fw);
  return `${SUPPORT_SITE}?${p}#bug`;
}

export function showPage(name) {
  if (!PAGES[name]) name = "overview";
  page = name;
  document.querySelectorAll(".nav").forEach((n) => {
    const on = n.dataset.p === name;
    n.classList.toggle("on", on);
    if (on) n.setAttribute("aria-current", "page");
    else n.removeAttribute("aria-current");
  });
  document.querySelectorAll(".page").forEach((p) => {
    const on = p.id === `p-${name}`;
    p.classList.toggle("on", on);
    p.inert = !on;
  });
  document.body.classList.toggle("ov", name === "overview");
  PAGES[name].shown?.();
  window.dispatchEvent(new Event("viewchange")); // live streaming and the page's pad catch up
}

export function initDevice() {
  for (const [name, mod] of Object.entries(PAGES)) mod.init($(`p-${name}`));
  document.querySelectorAll(".nav").forEach((n) => (n.onclick = () => showPage(n.dataset.p)));
  $("profChip").onclick = () => showPage("profiles");
  $("bugBtn").onclick = () => invoke("open_external", { url: supportUrl() }).catch(() => toast("Couldn't open the support site", "error"));
  $("bugBtn").title = "Opens the support site to report a bug or suggest a feature";
  const prof = () => ($("profName").textContent = settings.active_profile);
  prof();
  onSettings(prof);
  onSettings(() => overview.render(status));
  onStatus(renderStatus);
  showPage("overview");
}

/** Sidebar connection line and banners (a missing ViGEmBus driver shows there), from the bridge Status. */
export function renderStatus(s) {
  const conn = s.connection;
  $("dhConnIco").textContent = conn === "Bluetooth" ? "bluetooth" : conn === "Usb" ? "usb" : "link_off";
  const text = conn === "Bluetooth" ? "Bluetooth" : conn === "Usb" ? "USB cable" : "Not connected";
  $("dhConn").textContent = conn && s.battery != null ? `${text} · ${s.charging ? "charging" : `${s.battery}%`}` : text;
  $("sideStat").className = `sidestat ${conn ? (s.vigem_ok ? "ok" : "bad") : ""}`;
  $("sideStat").title = !conn ? "Controller not connected" : s.vigem_ok ? "Games can see the controller" : "Games can't see the controller: ViGEmBus is missing";
  if (!conn) {
    const neutral = { buttons: "", lx: 128, ly: 128, rx: 128, ry: 128, l2: 0, r2: 0 };
    document.querySelectorAll("svg.pad").forEach((p) => applyPadState(p, neutral));
  }
  renderBanners(s);
}

function renderBanners(s) {
  const list = [];
  if (!s.vigem_ok)
    list.push(["", "error", "ViGEmBus driver is missing, so games can't see the controller. Install it, then restart Pad Companion.", "Install", "https://github.com/nefarius/ViGEmBus/releases/latest"]);
  if (!s.hidhide_ok)
    list.push(["warn", "warning", "HidHide isn't installed. Some games and Steam may see two controllers.", "Install", "https://github.com/nefarius/HidHide/releases/latest"]);
  for (const m of s.other_mappers || [])
    list.push(["warn", "warning", `${m} is also running and may double your input. Close it for the best experience.`]);
  if (settings.assistant === "Overlay" && !settings.overlay_intro_seen)
    list.push(["intro", "auto_awesome", "The Assistant button now opens the Gemini overlay over any app: tap to type, hold to talk. Switch back under Special buttons.", "Got it", "intro"]);
  const box = $("banners");
  box.innerHTML = list
    .map(([cls, ico, text, btn, url]) => `<div class="banner ${cls}"><span class="ms">${ico}</span><span>${text}</span>${btn ? `<button data-url="${url}">${btn}</button>` : ""}</div>`)
    .join("");
  box.querySelectorAll("button").forEach((b) => (b.onclick = () => {
    if (b.dataset.url !== "intro") return invoke("open_external", { url: b.dataset.url });
    save((st) => (st.overlay_intro_seen = true));
    renderBanners(status || s);
  }));
}
