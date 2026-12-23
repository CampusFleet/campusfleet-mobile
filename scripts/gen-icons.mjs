#!/usr/bin/env node
/**
 * App icons for both store apps from one mark (a map pin with a bus front: "where is my bus").
 * Writes assets/brand/*.svg (sources) and assets/images/*.png. Re-run after changing the mark:
 *   npm i --no-save @resvg/resvg-js@2 && node scripts/gen-icons.mjs
 * CampusFleet: violet background. CampusFleet Staff: deep indigo background, amber stripe (tell them apart).
 * Android adaptive icon: the mark sits inside the 66/108 safe circle (scale 0.72: ±260 px of the 313 px safe radius) so no launcher mask clips it.
 */
import { Resvg } from "@resvg/resvg-js";
import { mkdirSync, writeFileSync } from "node:fs";

const PIN = "M512 900 C 420 770 252 630 252 440 A 260 260 0 1 1 772 440 C 772 630 604 770 512 900 Z";
// Bus front inside the pin (drawn in `ink`), amber lights and sign.
const bus = (ink, light) => `
  <rect x="382" y="300" width="260" height="250" rx="52" fill="${ink}"/>
  <rect x="414" y="334" width="196" height="96" rx="22" fill="#fff"/>
  <rect x="452" y="312" width="120" height="12" rx="6" fill="${light}"/>
  <circle cx="432" cy="496" r="20" fill="${light}"/><circle cx="592" cy="496" r="20" fill="${light}"/>
  <rect x="404" y="540" width="52" height="46" rx="14" fill="${ink}"/><rect x="568" y="540" width="52" height="46" rx="14" fill="${ink}"/>`;
const mark = (ink) => `<path d="${PIN}" fill="#fff"/>${bus(ink, "#fbbf24")}`;
// Pin bounding box centre is (512, 540); place it centred at `scale`.
const placed = (inner, scale) => `<g transform="translate(512 512) scale(${scale}) translate(-512 -540)">${inner}</g>`;

const VARIANTS = {
  student: { suffix: "", from: "#8b5cf6", to: "#5b21b6", ink: "#6d28d9", splash: "#5b21b6" },
  staff: { suffix: "-staff", from: "#312e81", to: "#0f0a2e", ink: "#312e81", splash: "#1e1b4b" },
};

const svg = (body, defs = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><defs>${defs}</defs>${body}</svg>`;
const grad = (v) => `<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${v.from}"/><stop offset="1" stop-color="${v.to}"/></linearGradient>`;
const staffStripe = (v) => (v === VARIANTS.staff ? `<rect x="0" y="930" width="1024" height="94" fill="#fbbf24"/>` : "");

const png = (s, size) => new Resvg(s, { fitTo: { mode: "width", value: size } }).render().asPng();
mkdirSync("assets/brand", { recursive: true });

for (const [name, v] of Object.entries(VARIANTS)) {
  const full = svg(`<rect width="1024" height="1024" fill="url(#bg)"/>${staffStripe(v)}${placed(mark(v.ink), 0.82)}`, grad(v));
  const fg = svg(placed(mark(v.ink), 0.72)); // transparent, inside the adaptive safe zone
  const bg = svg(`<rect width="1024" height="1024" fill="url(#bg)"/>`, grad(v));
  // Themed (monochrome) icon: the pin with the bus cut out, alpha only.
  const mono = svg(
    `<mask id="m"><rect width="1024" height="1024" fill="#000"/>${placed(`<path d="${PIN}" fill="#fff"/>${bus("#000", "#000").replace(/fill="#fff"/g, 'fill="#fff"')}`, 0.56)}</mask><rect width="1024" height="1024" fill="#fff" mask="url(#m)"/>`
  );
  const splash = svg(placed(mark(v.ink), 0.6));
  writeFileSync(`assets/brand/icon${v.suffix}.svg`, full);
  writeFileSync(`assets/images/icon${v.suffix}.png`, png(full, 1024));
  writeFileSync(`assets/images/android-icon-foreground${v.suffix}.png`, png(fg, 512));
  writeFileSync(`assets/images/android-icon-background${v.suffix}.png`, png(bg, 512));
  writeFileSync(`assets/images/android-icon-monochrome${v.suffix}.png`, png(mono, 432));
  writeFileSync(`assets/images/splash-icon${v.suffix}.png`, png(splash, 1024));
  if (name === "student") {
    const rounded = svg(`<rect width="1024" height="1024" rx="230" fill="url(#bg)"/>${placed(mark(v.ink), 0.82)}`, grad(v));
    writeFileSync("assets/brand/logo-mark.svg", rounded); // for the website, docs, store listing
    writeFileSync("assets/images/favicon.png", png(rounded, 48));
    writeFileSync("assets/brand/play-store-icon-512.png", png(full, 512));
  } else {
    writeFileSync("assets/brand/play-store-icon-512-staff.png", png(full, 512));
  }
}
console.log("icons written");
