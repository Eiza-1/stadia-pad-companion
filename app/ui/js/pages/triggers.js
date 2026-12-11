// Trigger settings: where a press starts counting, where it reaches full, and hair trigger, with a
// live bar per trigger showing how far it is pulled (tick) and what games receive (fill).

import { stage } from "../stage.js";
import { profile, save, onSettings } from "../ipc.js";
import { h, slider, toggle, panel } from "../ui.js";

let ctl = {}, live = {};

export function init(el) {
  el.innerHTML = `<h1>Trigger settings</h1><p class="lede">Start ignores light resting pressure; End reaches full press before the trigger bottoms out. Both apply to L2 and R2 in the active profile.</p>`;
  const tr = profile().triggers;

  const range = panel("Range", "swap_vert");
  ctl.start = slider({ label: "Start", min: 0, max: 40, value: tr.start_pct,
    onInput: (x) => save(() => (profile().triggers.start_pct = Math.min(x, profile().triggers.end_pct - 5))) });
  ctl.end = slider({ label: "End", min: 60, max: 100, value: tr.end_pct,
    onInput: (x) => save(() => (profile().triggers.end_pct = Math.max(x, profile().triggers.start_pct + 5))) });
  ctl.hair = toggle({ label: "Hair trigger", desc: "Full press as soon as the trigger passes the start point. Great for shooters.", checked: tr.hair,
    onChange: (v) => save(() => (profile().triggers.hair = v)) });
  range.append(ctl.start, ctl.end, ctl.hair);

  const test = panel("Try it", "touch_app", `<p>Pull each trigger. The tick shows how far it's pulled; the fill is what games receive. Shaded ends are ignored or already full.</p>`);
  const bars = h(`<div class="tlive"></div>`);
  for (const t of ["l", "r"]) {
    const row = h(`<div class="trow"><small>${t.toUpperCase()}2</small><div class="tbar"><u class="lo"></u><u class="hi"></u><i></i><s></s></div><b>0%</b></div>`);
    live[t] = { fill: row.querySelector("i"), tick: row.querySelector("s"), val: row.querySelector("b"), lo: row.querySelector(".lo"), hi: row.querySelector(".hi") };
    bars.append(row);
  }
  test.append(bars);

  stage(el, { left: [{ panel: range, at: "L2_CLICK" }], right: [{ panel: test, at: "R2_CLICK" }], bars: true });
  onSettings(refresh);
  refresh();

  window.addEventListener("padstate", (e) => {
    if (!el.classList.contains("on") || !e.detail) return;
    const { state, out } = e.detail;
    for (const [t, raw, o] of [["l", state.l2, out.lt], ["r", state.r2, out.rt]]) {
      live[t].tick.style.left = `${(raw / 255) * 100}%`;
      live[t].fill.style.transform = `scaleX(${o / 255})`;
      live[t].val.textContent = `${Math.round((o / 255) * 100)}%`;
    }
  });
}

function refresh() {
  const tr = profile().triggers;
  ctl.start.set(tr.start_pct);
  ctl.end.set(tr.end_pct);
  ctl.hair.set(tr.hair);
  for (const t of ["l", "r"]) {
    live[t].lo.style.width = `${tr.start_pct}%`;
    live[t].hi.style.width = `${100 - tr.end_pct}%`;
  }
}
