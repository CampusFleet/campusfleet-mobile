#!/usr/bin/env node
/**
 * App icons for both store apps from one mark: a wide map pin (semicircle top) with a bus front in the middle.
 *   npm i --no-save @resvg/resvg-js@2 && node scripts/gen-icons.mjs
 * Two weights of the same mark (same as campusfleet-desktop and platform tools/gen-brand.mjs):
 * - "large" (Option 1): app icon, Android adaptive + themed icon, splash, Play Store icon.
 * - "small" (Option 2: wider pin, bigger bus): favicon and anything shown at 32–48 px.
 * CampusFleet: violet. CampusFleet Staff: deep indigo with an amber stripe.
 */
import { Resvg } from "@resvg/resvg-js";
import { mkdirSync, writeFileSync } from "node:fs";

const MARKS = {
  large: { r: 300, k: 1.45, bus: 1.4 },
  small: { r: 330, k: 1.32, bus: 1.55 },
};
const BUS = (ink, light = "#fbbf24", glass = "#fff") =>
  `<rect x="382" y="300" width="260" height="250" rx="52" fill="${ink}"/><rect x="414" y="334" width="196" height="96" rx="22" fill="${glass}"/>` +
  `<rect x="452" y="312" width="120" height="12" rx="6" fill="${light}"/><circle cx="432" cy="496" r="20" fill="${light}"/><circle cx="592" cy="496" r="20" fill="${light}"/>` +
  `<rect x="404" y="540" width="52" height="46" rx="14" fill="${ink}"/><rect x="568" y="540" width="52" height="46" rx="14" fill="${ink}"/>`;
const CY = 470;
function pinPath({ r, k }) {
  const cx = 512, tip = CY + k * r;
  return `M ${cx - r} ${CY} A ${r} ${r} 0 0 1 ${cx + r} ${CY} C ${cx + r} ${CY + 0.62 * r} ${cx + 0.42 * r} ${tip - 0.3 * r} ${cx} ${tip} C ${cx - 0.42 * r} ${tip - 0.3 * r} ${cx - r} ${CY + 0.62 * r} ${cx - r} ${CY} Z`;
}
/** Vertical centre of the mark's bounding box (so it sits in the middle of the icon). */
const centreY = ({ r, k }) => (CY - r + CY + k * r) / 2;
const busIn = (m, inner) => `<g transform="translate(512 ${CY}) scale(${m.bus}) translate(-512 -443)">${inner}</g>`;
const mark = (m, ink) => `<path d="${pinPath(m)}" fill="#fff"/>${busIn(m, BUS(ink))}`;
const placed = (m, inner, scale) => `<g transform="translate(512 512) scale(${scale}) translate(-512 -${centreY(m)})">${inner}</g>`;

const VARIANTS = {
  student: { suffix: "", from: "#8b5cf6", to: "#5b21b6", ink: "#6d28d9" },
  staff: { suffix: "-staff", from: "#312e81", to: "#0f0a2e", ink: "#312e81" },
};
const svg = (body, defs = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><defs>${defs}</defs>${body}</svg>`;
const grad = (v) => `<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${v.from}"/><stop offset="1" stop-color="${v.to}"/></linearGradient>`;
const png = (s, size) => new Resvg(s, { fitTo: { mode: "width", value: size } }).render().asPng();
const L = MARKS.large, S = MARKS.small;
mkdirSync("assets/brand", { recursive: true });

for (const [name, v] of Object.entries(VARIANTS)) {
  const stripe = name === "staff" ? `<rect x="0" y="930" width="1024" height="94" fill="#fbbf24"/>` : "";
  const full = svg(`<rect width="1024" height="1024" fill="url(#bg)"/>${stripe}${placed(L, mark(L, v.ink), 0.82)}`, grad(v));
  // Adaptive foreground: inside the 66/108 safe circle (radius 313 of 512).
  const fg = svg(placed(L, mark(L, v.ink), 0.6));
  const bg = svg(`<rect width="1024" height="1024" fill="url(#bg)"/>`, grad(v));
  const mono = svg(
    `<mask id="m"><rect width="1024" height="1024" fill="#000"/>${placed(L, `<path d="${pinPath(L)}" fill="#fff"/>${busIn(L, BUS("#000", "#000", "#fff"))}`, 0.6)}</mask><rect width="1024" height="1024" fill="#fff" mask="url(#m)"/>`
  );
  const splash = svg(placed(L, mark(L, v.ink), 0.62));
  writeFileSync(`assets/brand/icon${v.suffix}.svg`, full);
  writeFileSync(`assets/images/icon${v.suffix}.png`, png(full, 1024));
  writeFileSync(`assets/images/android-icon-foreground${v.suffix}.png`, png(fg, 512));
  writeFileSync(`assets/images/android-icon-background${v.suffix}.png`, png(bg, 512));
  writeFileSync(`assets/images/android-icon-monochrome${v.suffix}.png`, png(mono, 432));
  writeFileSync(`assets/images/splash-icon${v.suffix}.png`, png(splash, 1024));
  writeFileSync(`assets/brand/play-store-icon-512${v.suffix}.png`, png(full, 512));
  if (name === "student") {
    const rounded = (m, s) => svg(`<rect width="1024" height="1024" rx="230" fill="url(#bg)"/>${placed(m, mark(m, v.ink), s)}`, grad(v));
    writeFileSync("assets/brand/logo-mark.svg", rounded(L, 0.82));
    writeFileSync("assets/brand/logo-mark-small.svg", rounded(S, 0.86));
    writeFileSync("assets/images/favicon.png", png(rounded(S, 0.86), 48));
  }
}
console.log("icons written");
