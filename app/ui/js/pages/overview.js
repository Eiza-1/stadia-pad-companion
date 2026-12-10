// Overview: is the pad connected and can games see it, what the app knows about it, the checks that
// decide whether games get input, and a live drawing of the pad with stick and trigger read-outs.

import { renderPad, colorPad, preloadPads } from "../pad.js";
import { SCHEMES, applyScheme, current } from "../theme.js";
import { settings, status, save, invoke, onStatus, onSettings, toast, profile } from "../ipc.js";
import { h } from "../ui.js";

const MANUAL_URL = "https://support.google.com/stadia/answer/9565956?hl=en";
const VIGEM_URL = "https://github.com/nefarius/ViGEmBus/releases/latest";
const HIDHIDE_URL = "https://github.com/nefarius/HidHide/releases/latest";

let el, pad, swatches, facts, checks, stateLine, battChip, hint, sticks = {}, trig = {};

const connName = (c) => (c === "Bluetooth" ? "Bluetooth" : c === "Usb" ? "USB cable" : "Not connected");

function battIcon(pct) {
  const bars = Math.max(0, Math.min(6, Math.round((pct / 100) * 6)));
  return pct >= 95 ? "battery_full" : `battery_${bars}_bar`;
}

/** The pad's details as label/value pairs, only what the bridge actually reported. */
function identity(s) {
  const d = s?.connection ? s.device : null;
  if (!d) return [];
  return [
    ["Model", d.model],
    ["Firmware", d.firmware ?? `Version ${d.version}`],
    ["Bluetooth mode", d.bluetooth_firmware ? "Installed" : "Pair over Bluetooth to confirm"],
    ["Hardware ID", d.hardware_id],
    ...(d.serial ? [["Serial", d.serial]] : []),
  ];
}

export function init(root) {
  el = root;
  el.innerHTML = `
    <header class="ovhead">
      <div class="ovtitle">
        <h1>Stadia Controller</h1>
        <p class="ovstate"><i class="dot"></i><span></span></p>
      </div>
      <span class="chipstat" id="ovBatt" hidden><span class="ms"></span><span></span></span>
    </header>
    <div class="ovgrid">
      <div class="ovcol">
        <section class="panel">
          <h3><span class="ms">cable</span>Connection</h3>
          <dl class="facts"></dl>
          <div class="ovactions">
            <button class="btn tonal sm" id="ovCopy"><span class="ms">content_copy</span>Copy details</button>
            <button class="btn text sm" id="ovManual"><span class="ms">menu_book</span>User manual</button>
          </div>
        </section>
        <section class="panel">
          <h3><span class="ms">verified</span>System checks</h3>
          <ul class="checks"></ul>
        </section>
      </div>
      <section class="panel live">
        <div class="livehead">
          <h3><span class="ms">sports_esports</span>Live input</h3>
          <div class="swpick"><small id="swLabel">Pad colour</small><div class="swrow" role="radiogroup" aria-labelledby="swLabel"></div></div>
        </div>
        <p class="livehint">Press a button or move a stick: it lights up here as games receive it.</p>
        <svg class="ovpad"></svg>
        <div class="readouts">
          <div class="ro stick" data-s="left"><svg viewBox="-34 -34 68 68" aria-hidden="true"><circle class="ring" r="30"/><line x1="-30" x2="30"/><line y1="-30" y2="30"/><circle class="pt" r="4.5"/></svg><div><small>Left stick</small><b>–</b></div></div>
          <div class="ro stick" data-s="right"><svg viewBox="-34 -34 68 68" aria-hidden="true"><circle class="ring" r="30"/><line x1="-30" x2="30"/><line y1="-30" y2="30"/><circle class="pt" r="4.5"/></svg><div><small>Right stick</small><b>–</b></div></div>
          <div class="ro trig" data-t="l"><small>L2</small><div class="meter"><i></i></div><b>–</b></div>
          <div class="ro trig" data-t="r"><small>R2</small><div class="meter"><i></i></div><b>–</b></div>
        </div>
      </section>
    </div>
    <nav class="quick" aria-label="Go to">
      <button data-go="mapping"><span class="ms">gamepad</span>Button mapping<span class="ms">arrow_forward</span></button>
      <button data-go="sticks"><span class="ms">joystick</span>Stick settings<span class="ms">arrow_forward</span></button>
      <button data-go="triggers"><span class="ms">swap_vert</span>Trigger settings<span class="ms">arrow_forward</span></button>
      <button data-go="rumble"><span class="ms">vibration</span>Vibration<span class="ms">arrow_forward</span></button>
    </nav>`;

  const $ = (s) => el.querySelector(s);
  stateLine = $(".ovstate");
  battChip = $("#ovBatt");
  facts = $(".facts");
  checks = $(".checks");
  hint = $(".livehint");
  pad = $(".ovpad");
  renderPad(pad, settings.pad_color);
  preloadPads();
  for (const side of ["left", "right"]) {
    const r = $(`.ro[data-s="${side}"]`);
    sticks[side] = { pt: r.querySelector(".pt"), val: r.querySelector("b") };
  }
  for (const t of ["l", "r"]) {
    const r = $(`.ro[data-t="${t}"]`);
    trig[t] = { bar: r.querySelector("i"), val: r.querySelector("b") };
  }

  // Pad colour: the drawing and the app's accent follow it at once.
  swatches = $(".swrow");
  swatches.innerHTML = Object.entries(SCHEMES)
    .map(([k, s]) => `<button class="sw" role="radio" data-c="${k}" title="${s.name}" aria-label="${s.name}"><i style="background:${s.swatch}"></i></button>`)
    .join("");
  const tiles = [...swatches.children];
  for (const [i, t] of tiles.entries()) {
    t.onclick = () => {
      if (t.dataset.c === current) return;
      applyScheme(t.dataset.c);
      colorPad(pad, t.dataset.c);
      save((s) => (s.pad_color = t.dataset.c));
      toast(`Pad colour: ${SCHEMES[t.dataset.c].name}`);
    };
    t.onkeydown = (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const n = tiles[(i + step + tiles.length) % tiles.length];
      n.focus();
      n.click();
    };
  }

  $("#ovCopy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(identity(status).map(([k, v]) => `${k}: ${v}`).join("\n"));
      toast("Controller details copied");
    } catch {
      toast("Couldn't copy to the clipboard", "error");
    }
  };
  $("#ovManual").onclick = () => invoke("open_external", { url: MANUAL_URL }).catch(() => toast("Couldn't open the manual", "error"));
  el.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => document.querySelector(`.nav[data-p="${b.dataset.go}"]`)?.click()));

  window.addEventListener("padstate", (e) => el.classList.contains("on") && e.detail && status?.connection && showInput(e.detail));
  onStatus(render);
  onSettings(markSwatch);
  render(status);
}

export function shown() {
  colorPad(pad, current);
  markSwatch();
}

function markSwatch() {
  for (const t of swatches.children) {
    const on = t.dataset.c === settings.pad_color;
    t.classList.toggle("on", on);
    t.setAttribute("aria-checked", String(on));
    t.tabIndex = on ? 0 : -1;
  }
}

/** Heading state line, battery, connection facts and system checks, from the bridge Status. */
export function render(s) {
  if (!el || !s) return;
  const conn = s.connection;
  const ready = !!conn && s.vigem_ok;
  stateLine.className = `ovstate ${ready ? "ok" : conn ? "bad" : ""}`;
  stateLine.querySelector("span").textContent = !conn
    ? "Not connected. Plug in the cable, or hold Stadia + Y for 2 s to pair over Bluetooth."
    : s.vigem_ok
      ? `Connected over ${conn === "Usb" ? "USB" : "Bluetooth"}. Games see an Xbox 360 controller · profile ${profile().name}`
      : `Connected over ${conn === "Usb" ? "USB" : "Bluetooth"}, but games can't see it: ViGEmBus is missing.`;

  battChip.hidden = !(s.charging || s.battery != null) || !conn;
  battChip.classList.toggle("low", !s.charging && s.battery != null && s.battery <= 15);
  battChip.querySelector(".ms").textContent = s.charging ? "battery_charging_full" : battIcon(s.battery ?? 0);
  battChip.querySelector("span:last-child").textContent = s.charging ? "Charging" : `${s.battery}%`;

  const rows = [["Connection", connName(conn)]];
  if (conn && s.battery != null) rows.push(["Battery", s.charging ? `${s.battery}%, charging` : `${s.battery}%`]);
  if (conn === "Bluetooth" && s.link_ms) rows.push(["Link interval", `${+s.link_ms.toFixed(2)} ms`]);
  if (s.rumble != null) rows.push(["Vibration", s.rumble ? "Supported" : "Not over Bluetooth"]);
  rows.push(...identity(s));
  facts.innerHTML = "";
  for (const [k, v] of rows) {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = k;
    dd.textContent = v;
    facts.append(dt, dd);
  }
  el.querySelector("#ovCopy").hidden = !conn;

  const list = [
    s.vigem_ok
      ? ["ok", "ViGEmBus driver", "Installed: games get an Xbox 360 controller."]
      : ["bad", "ViGEmBus driver", "Missing, so games can't see the controller. Install it, then restart Pad Companion.", VIGEM_URL],
    s.hidhide_ok
      ? ["ok", "HidHide", "Installed: games see one controller, not two."]
      : ["warn", "HidHide", "Not installed. Some games and Steam may see two controllers.", HIDHIDE_URL],
    (s.other_mappers || []).length
      ? ["warn", "Other mappers", `${s.other_mappers.join(", ")} ${s.other_mappers.length > 1 ? "are" : "is"} also running and may double your input.`]
      : ["ok", "Other mappers", "None running."],
  ];
  const ICON = { ok: "check_circle", warn: "warning", bad: "error" };
  checks.innerHTML = "";
  for (const [kind, name, text, url] of list) {
    const li = h(`<li class="${kind}"><span class="ms">${ICON[kind]}</span><span class="ct"><b></b><small></small></span></li>`);
    li.querySelector("b").textContent = name;
    li.querySelector("small").textContent = text;
    if (url) {
      const b = h(`<button class="btn tonal sm">Install</button>`);
      b.onclick = () => invoke("open_external", { url });
      li.append(b);
    }
    checks.append(li);
  }
  hint.textContent = conn
    ? "Press a button or move a stick: it lights up here as games receive it."
    : "Connect the controller to see your input here.";
  el.querySelector(".panel.live").classList.toggle("idle", !conn);
  if (!conn) showInput(null);
}

/** Stick dots and trigger meters show what games receive (after dead zones and curves). */
function showInput(detail) {
  const out = detail?.out;
  if (!out) { // no controller: nothing to show, so no made-up zeros either
    for (const s of Object.values(sticks)) { s.pt.style.visibility = "hidden"; s.val.textContent = "–"; }
    for (const t of Object.values(trig)) { t.bar.style.transform = "scaleX(0)"; t.val.textContent = "–"; }
    return;
  }
  for (const s of Object.values(sticks)) s.pt.style.visibility = "";
  for (const [side, x, y] of [["left", out.lx, out.ly], ["right", out.rx, out.ry]]) {
    const fx = x / 32767, fy = -y / 32767;
    sticks[side].pt.setAttribute("cx", (fx * 30).toFixed(1));
    sticks[side].pt.setAttribute("cy", (fy * 30).toFixed(1));
    sticks[side].val.textContent = `${Math.round(fx * 100)}, ${Math.round(-fy * 100)}`;
  }
  for (const [t, v] of [["l", out.lt], ["r", out.rt]]) {
    trig[t].bar.style.transform = `scaleX(${v / 255})`;
    trig[t].val.textContent = `${Math.round((v / 255) * 100)}%`;
  }
}
