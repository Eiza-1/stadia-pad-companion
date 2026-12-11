// A page laid out as settings orbiting the pad: panels in a left and a right column, the pad photo
// between them, and a hairline leader from each panel to the part of the pad it governs.

import { renderPad, padPoints } from "./pad.js";
import { h } from "./ui.js";

/** Points on the photo that are not controls: the grips (where the motors sit) and the USB port. */
const EXTRA = { GRIP_L: [150, 430], GRIP_R: [730, 430], USB: [442, 8] };

/**
 * Builds the stage into `page`.
 * left / right: [{ panel, at }] where `at` names a control (pad-points.js) or an EXTRA point; leave
 * `at` out for a panel with no pad part. `side: true` puts every panel in one column beside the pad.
 * `bars: true` shows the live L2/R2 bars above the pad, for pages that govern the triggers.
 */
export function stage(page, { left = [], right = [], side = false, bars = false }) {
  const wrap = h(`<div class="orbit${side ? " side" : ""}">
    <div class="ocol l"></div>
    <div class="ocenter"><i class="oglow" aria-hidden="true"></i><svg class="opad"></svg></div>
    <div class="ocol r"></div>
    <svg class="olines" aria-hidden="true"></svg>
  </div>`);
  const [colL, center, colR, lines] = wrap.children;
  const pad = center.querySelector(".opad");
  const items = [];
  for (const [col, list, dir] of [[colL, left, "l"], [colR, right, "r"]])
    for (const it of list) {
      col.append(it.panel);
      if (it.at) items.push({ ...it, dir });
    }
  if (!bars) pad.classList.add("home-pad");
  renderPad(pad);

  const draw = () => {
    if (!page.classList.contains("on") || !items.length) return;
    const ctm = pad.getScreenCTM();
    if (!ctm) return;
    const box = wrap.getBoundingClientRect();
    const pts = { ...padPoints(), ...EXTRA };
    let d = "", dots = "";
    for (const { panel, at, dir } of items) {
      const p = new DOMPoint(pts[at][0], pts[at][1]).matrixTransform(ctm);
      const r = panel.getBoundingClientRect();
      const x0 = (dir === "l" ? r.right : r.left) - box.left, y0 = r.top - box.top + 30;
      const x1 = p.x - box.left, y1 = p.y - box.top;
      const elbow = dir === "l" ? x0 + 22 : x0 - 22;
      d += `M${x0.toFixed(1)},${y0.toFixed(1)}H${elbow.toFixed(1)}L${x1.toFixed(1)},${y1.toFixed(1)}`;
      dots += `<circle class="ring" cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="9"/><circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="3.5"/>`;
    }
    // The dark under-stroke keeps each leader visible where it crosses the white pad body.
    lines.innerHTML = `<path class="u" d="${d}"/><path d="${d}"/>${dots}`;
  };
  const later = () => requestAnimationFrame(draw);
  const ro = new ResizeObserver(later);
  for (const n of [wrap, colL, colR]) ro.observe(n);
  document.fonts?.ready.then(later);
  window.addEventListener("viewchange", later);
  page.append(wrap);
  return { wrap, pad, redraw: later };
}
