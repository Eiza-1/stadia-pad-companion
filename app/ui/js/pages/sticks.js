// Stick settings: radial dead zone and response curve, with a live preview of the raw stick
// position (grey) and what games receive (coloured).

import { stage } from "../stage.js";
import { profile, save, onSettings } from "../ipc.js";
import { h, seg, slider, panel } from "../ui.js";

const CURVES = [
  { value: "Linear", label: "Linear" },
  { value: "Smooth", label: "Smooth" },
  { value: "Aggressive", label: "Aggressive" },
];
let ctl = {}, viz = {};

function stickPanel(side, title) {
  const p = panel(title, "joystick");
  const v = h(`<div class="stickviz"><svg viewBox="-70 -70 140 140"><circle class="ring" r="64"/><circle class="dz" r="5"/><circle class="raw" r="5"/><circle class="out" r="6"/></svg><div class="ctl"></div></div>`);
  const box = v.querySelector(".ctl");
  ctl[`${side}dz`] = slider({ label: "Dead zone", min: 0, max: 30, value: profile()[side].deadzone_pct,
    onInput: (x) => save(() => (profile()[side].deadzone_pct = x)) });
  ctl[`${side}curve`] = seg(CURVES, profile()[side].curve, (c) => save(() => (profile()[side].curve = c)));
  box.append(ctl[`${side}dz`], h(`<div class="slabel" style="margin-top:16px"><span>Response curve</span></div>`), ctl[`${side}curve`]);
  p.append(v);
  viz[side] = { dz: v.querySelector(".dz"), raw: v.querySelector(".raw"), out: v.querySelector(".out") };
  return p;
}

export function init(el) {
  el.innerHTML = `<h1>Stick settings</h1><p class="lede">The dead zone ignores small movements around the centre; the curve shapes how fast the stick ramps up. Smooth gives fine aim near the centre, Aggressive reaches full speed sooner.</p>`;
  stage(el, { left: [{ panel: stickPanel("left", "Left stick"), at: "L3" }], right: [{ panel: stickPanel("right", "Right stick"), at: "R3" }] });
  onSettings(refresh);
  refresh();

  window.addEventListener("padstate", (e) => {
    if (!el.classList.contains("on")) return;
    const { state, out } = e.detail;
    const place = (c, x, y) => { c.setAttribute("cx", x * 64); c.setAttribute("cy", y * 64); };
    place(viz.left.raw, (state.lx - 127.5) / 127.5, (state.ly - 127.5) / 127.5);
    place(viz.left.out, out.lx / 32767, -out.ly / 32767);
    place(viz.right.raw, (state.rx - 127.5) / 127.5, (state.ry - 127.5) / 127.5);
    place(viz.right.out, out.rx / 32767, -out.ry / 32767);
  });
}

function refresh() {
  const p = profile();
  for (const side of ["left", "right"]) {
    ctl[`${side}dz`].set(p[side].deadzone_pct);
    ctl[`${side}curve`].set(p[side].curve);
    viz[side].dz.setAttribute("r", Math.max(2, (p[side].deadzone_pct / 100) * 64));
  }
}
