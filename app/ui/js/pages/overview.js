// Overview: the pad on stage. A giant state word says whether games can use it, the battery and
// report rate sit beside it, a card pages through connection details and system checks, and the
// photo itself lights up as buttons are pressed.

import { renderPad, padPoints } from "../pad.js";
import { status, invoke, onStatus, toast, profile } from "../ipc.js";
import { h } from "../ui.js";

const MANUAL_URL = "https://support.google.com/stadia/answer/9565956?hl=en";
const VIGEM_URL = "https://github.com/nefarius/ViGEmBus/releases/latest";
const HIDHIDE_URL = "https://github.com/nefarius/HidHide/releases/latest";
const RING = 2 * Math.PI * 46; // circumference of the battery gauge arc

let el, word, line, batt, rate, card, cardPage = 0, last = null;

const connName = (c) => (c === "Bluetooth" ? "Bluetooth" : c === "Usb" ? "USB cable" : "Not connected");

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
    <div class="stage">
      <div class="glow" aria-hidden="true"></div>
      <div class="plinth" aria-hidden="true"></div>
      <svg class="ovpad"></svg>
      <h1 class="disp w1" aria-hidden="true">Stadia</h1>
      <div class="disp w2" aria-live="polite"></div>
      <svg class="olines" aria-hidden="true"></svg>
    </div>

    <section class="ovstat">
      <div class="big"><span class="disp" id="ovRate"></span><em>Hz</em></div>
      <p class="cap">Report rate</p>
      <div class="seen"><span class="ms">usb</span><span class="ms">sports_esports</span><small id="ovSeen">Waiting for the controller</small></div>
    </section>

    <div class="gauge" id="ovBatt">
      <svg viewBox="0 0 108 108" aria-hidden="true">
        <circle class="ticks" cx="54" cy="54" r="52"/>
        <circle class="track" cx="54" cy="54" r="46"/>
        <circle class="val" cx="54" cy="54" r="46"/>
      </svg>
      <div class="gtext"><small>Battery</small><b>--</b></div>
    </div>

    <section class="ovcard" aria-label="Controller details">
      <header><b></b><small class="pager"><button class="pg" data-d="-1" aria-label="Previous">[</button><span></span><button class="pg" data-d="1" aria-label="Next">]</button></small></header>
      <div class="cbody"></div>
    </section>

    <div class="ovtime">
      <small>Typical interval</small>
      <b class="disp" id="ovLat"></b>
      <span>Worst 1% <i id="ovP99">--</i></span>
    </div>

    <section class="ovcta">
      <p id="ovLine"></p>
      <div class="ctarow">
        <button class="pill" data-go="mapping">Map buttons<span class="ms">north_east</span></button>
        <button class="ghost" id="ovManual"><span class="ms">menu_book</span>User manual</button>
      </div>
    </section>`;

  const $ = (s) => el.querySelector(s);
  word = $(".w2");
  line = $("#ovLine");
  batt = $("#ovBatt");
  rate = $("#ovRate");
  card = $(".ovcard");
  renderPad($(".ovpad"));
  batt.querySelector(".val").style.strokeDasharray = `${RING}`;

  card.querySelectorAll(".pg").forEach((b) => (b.onclick = () => { cardPage += Number(b.dataset.d); renderCard(status); }));
  $("#ovManual").onclick = () => invoke("open_external", { url: MANUAL_URL }).catch(() => toast("Couldn't open the manual", "error"));
  el.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => document.querySelector(`.nav[data-p="${b.dataset.go}"]`)?.click()));

  window.addEventListener("padstats", (e) => { last = e.detail; showStats(); });
  onStatus(render);
  render(status);
  const later = () => requestAnimationFrame(hotspots);
  new ResizeObserver(later).observe(el);
  window.addEventListener("viewchange", later);
}

/** Hairline leaders from the battery gauge and the timing read-out to points on the pad photo, so
 *  they land on the pad at any window size. */
function hotspots() {
  if (!el.classList.contains("on")) return;
  const pad = el.querySelector(".ovpad"), ctm = pad.getScreenCTM();
  if (!ctm) return;
  const box = el.getBoundingClientRect(), pts = padPoints();
  const at = (x, y) => { const p = new DOMPoint(x, y).matrixTransform(ctm); return [p.x - box.left, p.y - box.top]; };
  const g = batt.getBoundingClientRect(), t = el.querySelector(".ovtime").getBoundingClientRect();
  const lines = [
    [g.right - box.left + 8, g.top - box.top + g.height / 2, ...at(pts.L3[0] - 110, pts.L3[1] + 90)],
    [t.left - box.left - 10, t.top - box.top + 40, ...at(pts.R3[0] + 120, pts.R3[1] + 110)],
  ];
  el.querySelector(".stage .olines").innerHTML = lines.map(([x0, y0, x1, y1]) =>
    `<path class="u" d="M${x0.toFixed(1)},${y0.toFixed(1)}L${x1.toFixed(1)},${y1.toFixed(1)}"/><path d="M${x0.toFixed(1)},${y0.toFixed(1)}L${x1.toFixed(1)},${y1.toFixed(1)}"/><circle class="ring" cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="10"/><circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="4"/>`).join("");
}

/** State word, battery gauge, the line under it and the details card, from the bridge Status. */
export function render(s) {
  if (!el || !s) return;
  const conn = s.connection;
  const ready = !!conn && s.vigem_ok;
  word.textContent = ready ? "Ready" : conn ? "No driver" : "Offline";
  word.className = `disp w2 ${ready ? "ok" : conn ? "bad" : "off"}`;
  el.classList.toggle("idle", !conn);
  line.textContent = !conn
    ? "Plug in the cable, or hold Stadia + Y for 2 s to pair over Bluetooth."
    : s.vigem_ok
      ? `Connected over ${conn === "Usb" ? "USB" : "Bluetooth"}. Games see an Xbox 360 controller, using the ${profile().name} profile.`
      : "Connected, but games can't see it yet: install the ViGEmBus driver, then restart Pad Companion.";

  el.querySelector("#ovSeen").textContent = ready ? `${connName(conn)} · seen as Xbox 360` : conn ? connName(conn) : "Waiting for the controller";
  el.querySelector(".seen .ms").textContent = conn === "Bluetooth" ? "bluetooth" : "usb";
  if (!conn) last = null;
  showStats();

  const known = conn && s.battery != null;
  batt.classList.toggle("low", !!known && !s.charging && s.battery <= 15);
  batt.querySelector(".val").style.strokeDashoffset = `${known ? RING * (1 - s.battery / 100) : RING}`;
  batt.querySelector("b").textContent = known ? `${s.battery}%` : "--";
  batt.querySelector("small").textContent = s.charging && conn ? "Charging" : "Battery";
  renderCard(s);
}

/** The card pages through: connection, system checks, the pad's identity. */
function renderCard(s) {
  const conn = s?.connection;
  const pages = [
    ["Connection", connectionRows(s)],
    ["System checks", null],
    ...(conn ? [["Controller", identity(s)]] : []),
  ];
  cardPage = (cardPage + pages.length) % pages.length;
  const [title, rows] = pages[cardPage];
  card.querySelector("header b").textContent = title;
  card.querySelector(".pager span").textContent = `${String(cardPage + 1).padStart(2, "0")} / ${String(pages.length).padStart(2, "0")}`;
  const body = card.querySelector(".cbody");
  body.innerHTML = "";
  if (!rows) return body.append(checksList(s));
  const dl = h(`<dl class="facts"></dl>`);
  for (const [k, v] of rows) {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = k;
    dd.textContent = v;
    dl.append(dt, dd);
  }
  body.append(dl);
  if (title !== "Controller") return;
  const copy = h(`<button class="ghost sm"><span class="ms">content_copy</span>Copy details</button>`);
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(identity(status).map(([k, v]) => `${k}: ${v}`).join("\n"));
      toast("Controller details copied");
    } catch {
      toast("Couldn't copy to the clipboard", "error");
    }
  };
  body.append(copy);
}

function connectionRows(s) {
  const conn = s?.connection;
  const rows = [["Link", connName(conn)]];
  if (conn && s.battery != null) rows.push(["Battery", s.charging ? `${s.battery}%, charging` : `${s.battery}%`]);
  if (conn === "Bluetooth" && s.link_ms) rows.push(["Interval", `${+s.link_ms.toFixed(2)} ms`]);
  if (s?.rumble != null) rows.push(["Vibration", s.rumble ? "Supported" : "Not over Bluetooth"]);
  rows.push(["Profile", profile().name]);
  return rows;
}

function checksList(s) {
  const list = [
    s.vigem_ok ? ["ok", "ViGEmBus driver", "Installed"] : ["bad", "ViGEmBus driver", "Missing: games can't see the pad", VIGEM_URL],
    s.hidhide_ok ? ["ok", "HidHide", "Installed"] : ["warn", "HidHide", "Not installed: games may see two pads", HIDHIDE_URL],
    (s.other_mappers || []).length
      ? ["warn", "Other mappers", `${s.other_mappers.join(", ")} running`]
      : ["ok", "Other mappers", "None running"],
  ];
  const ICON = { ok: "check_circle", warn: "warning", bad: "error" };
  const ul = h(`<ul class="checks"></ul>`);
  for (const [kind, name, text, url] of list) {
    const li = h(`<li class="${kind}"><span class="ms">${ICON[kind]}</span><span class="ct"><b></b><small></small></span></li>`);
    li.querySelector("b").textContent = name;
    li.querySelector("small").textContent = text;
    if (url) {
      const b = h(`<button class="ghost sm">Install</button>`);
      b.onclick = () => invoke("open_external", { url });
      li.append(b);
    }
    ul.append(li);
  }
  return ul;
}

/** Shows the last measurement the bridge sent; cleared while no controller is connected, so the
 *  numbers never describe a pad that is gone. */
function showStats() {
  const s = last, ok = !!s && s.samples > 1;
  rate.textContent = ok ? s.rate_hz.toFixed(0) : "";
  el.querySelector("#ovLat").textContent = ok ? `${s.interval_p50_ms.toFixed(1)} ms` : "";
  el.querySelector("#ovP99").textContent = ok ? `${s.interval_p99_ms.toFixed(1)} ms` : "--";
}
