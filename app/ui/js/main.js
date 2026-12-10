// Boot: load settings + status, theme the app, wire the title bar and the pages.

import { init, invoke, listen, settings } from "./ipc.js";
import { applyScheme } from "./theme.js";
import { applyPadState } from "./pad.js";
import { initDevice, showPage, renderStatus, LIVE_PAGES, page } from "./device.js";

const $ = (id) => document.getElementById(id);

// Live pad/stats events flow only while a page that shows them is open and the window is visible,
// so profiles, settings or a minimised window cost the bridge and the PC nothing.
let liveOn = null;
function syncLive() {
  const on = LIVE_PAGES.has(page) && !document.hidden;
  if (on !== liveOn) invoke("set_live", { on }).then(() => (liveOn = on), () => {});
}

async function boot() {
  const { status } = await init();
  applyScheme(settings.pad_color); // before building pages, so they render in the saved colour
  initDevice();
  applyScheme(settings.pad_color); // again, to colour the pad drawings the pages just created
  renderStatus(status);

  $("winMin").onclick = () => invoke("window_minimize");
  $("winMax").onclick = () => invoke("window_maximize");
  $("winClose").onclick = () => invoke("window_close");
  // "Open settings" from the tray menu: on a new window via #page, on an open one via an event.
  listen("goto", showPage);
  const start = location.hash.slice(1);
  if (start) showPage(start);

  // Live pad: only the drawing on the open page follows the controller, at most once per frame, and
  // nothing is drawn while the window is minimised. Hidden pages catch up when they are shown.
  let frame = null, latest = null, lastEvent = null;
  const draw = () => {
    frame = null;
    if (!latest) return;
    document.querySelectorAll(".page.on svg.pad").forEach((s) => applyPadState(s, latest));
    window.dispatchEvent(new CustomEvent("padstate", { detail: lastEvent }));
  };
  const schedule = () => { if (!frame && !document.hidden) frame = requestAnimationFrame(draw); };
  listen("pad", (p) => { latest = p.state; lastEvent = p; schedule(); });
  window.addEventListener("viewchange", () => { syncLive(); schedule(); });
  document.addEventListener("visibilitychange", () => { syncLive(); schedule(); });
  syncLive();
  listen("stats", (s) => !document.hidden && window.dispatchEvent(new CustomEvent("padstats", { detail: s })));

  // Any remaining motion stops whenever the window isn't the one you're using, so it never competes
  // with a game for the GPU.
  const still = () => document.body.classList.toggle("still", document.hidden || !document.hasFocus());
  window.addEventListener("blur", still);
  window.addEventListener("focus", still);
  document.addEventListener("visibilitychange", still);
  still();
}

boot().catch((e) => {
  document.body.insertAdjacentHTML("beforeend", `<div class="banner" style="position:fixed;top:60px;left:50%;translate:-50% 0"><span class="ms">error</span><span>Pad Companion couldn't load: ${e}</span></div>`);
});
