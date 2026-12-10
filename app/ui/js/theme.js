import { colorPad } from "./pad.js";

// Each Stadia pad colour seeds the app's accent; the charcoal surfaces stay the same for all of them
// (tokens.css). The pads themselves are product photos (assets/pads); `hi` is the pressed-control
// highlight on them, where the accent would not show on that photo.

const BASE = { surf: "#0b0d12", l0: "#0b0d12", l1: "#121620", l2: "#171c27", l3: "#1f2533", l4: "#283041", on: "#f4f5fa", sv: "#9299aa", ol: "#4a5266" };

export const SCHEMES = {
  JustBlack: { ...BASE, name: "Just Black", swatch: "#282828", glow: "#ff4c1d",
    pri: "#ff8a5c", onp: "#2b0f04", pc: "#3d2219", onpc: "#ffdccd", sec: "#2c2328" },
  ClearlyWhite: { ...BASE, name: "Clearly White", swatch: "#e7ebea", hi: "#ff4c1d", glow: "#8b7cff",
    pri: "#a597ff", onp: "#160f3d", pc: "#2c2752", onpc: "#e3deff", sec: "#252440" },
  // Chartreuse, like the pad's stick rings: the state green (--ok) must stay unmistakable next to it.
  Wasabi: { ...BASE, name: "Wasabi", swatch: "#cae4db", hi: "#3b6b25", glow: "#c9dc4f",
    pri: "#d4e15c", onp: "#252900", pc: "#33361a", onpc: "#eef3b5", sec: "#2a2b1f" },
  NightBlue: { ...BASE, name: "Founder's Edition Night Blue", swatch: "#202634", glow: "#4a6fb5",
    pri: "#7fb0ff", onp: "#04214a", pc: "#1b2c4a", onpc: "#d6e4ff", sec: "#1d2638" },
};

export let current = "JustBlack";

/** Re-seeds the app accent and switches every pad photo to a colour. */
export function applyScheme(color) {
  const p = SCHEMES[color] || SCHEMES.JustBlack;
  current = SCHEMES[color] ? color : "JustBlack";
  const root = document.documentElement.style;
  const map = { "--primary": p.pri, "--on-primary": p.onp, "--pc": p.pc, "--on-pc": p.onpc, "--sec-c": p.sec,
    "--surface": p.surf, "--sc-lowest": p.l0, "--sc-low": p.l1, "--sc": p.l2, "--sc-high": p.l3, "--sc-highest": p.l4,
    "--on-surface": p.on, "--on-sv": p.sv, "--outline": p.ol, "--glow": p.glow };
  for (const [k, v] of Object.entries(map)) root.setProperty(k, v);
  // Pressed-control highlight: a colour that stands out on this pad's photo (default: the accent).
  if (p.hi) root.setProperty("--hi", p.hi);
  else root.removeProperty("--hi");
  document.querySelectorAll("svg.pad").forEach((s) => colorPad(s, current));
  // Rebuilt drawings start neutral: let the live pad state redraw on the one in view.
  window.dispatchEvent(new Event("viewchange"));
}
