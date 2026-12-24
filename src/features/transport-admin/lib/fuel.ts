/**
 * Fuel words and checks for the phone screens (pure). Same texts as the website (platform src/lib/fuel/labels.ts):
 * unknown values read "No fuel sensor fitted" / "Price not set", never a made-up number.
 */
import type { FuelEvent } from "../schemas";
import { fuelLine, kmText, NO_SENSOR_TEXT } from "@/features/shared/fuel-words";
export { fuelLine, kmText, NO_SENSOR_TEXT };

export const PRICE_NOT_SET_TEXT = "Price not set";
export const FUEL_TYPES = ["DIESEL", "PETROL", "CNG", "EV"] as const;
export type FuelType = (typeof FUEL_TYPES)[number];
export const FUEL_TYPE_LABELS: Record<FuelType, string> = { DIESEL: "Diesel", PETROL: "Petrol", CNG: "CNG", EV: "Electric" };
export const fuelTypeLabel = (t: string | null | undefined) => (t ? FUEL_TYPE_LABELS[t as FuelType] ?? t : "Fuel type not set");

/** "₹4,671.25" / "₹4,700"; null → null. */
export function rupees(paise: number | null | undefined): string | null {
  if (paise == null || !Number.isFinite(paise)) return null;
  const decimals = paise % 100 !== 0;
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: decimals ? 2 : 0 })}`;
}
export const litresText = (v: number | null | undefined) => (v != null && Number.isFinite(v) ? `${v.toFixed(1)} L` : "Not known");
export const kmplText = (v: number | null | undefined) => (v != null && Number.isFinite(v) ? `${v.toFixed(2)} km/L` : "No km/L yet");

/** One line under an event: amount, level change, cost (refuels). */
export function eventLine(e: Pick<FuelEvent, "kind" | "litres" | "fuelBefore" | "fuelAfter" | "costPaise" | "costSource" | "hasReceipt">): string {
  const parts = [e.litres != null ? `${e.litres.toFixed(1)} L` : "Amount not known"];
  if (e.fuelBefore != null && e.fuelAfter != null) parts.push(`${e.fuelBefore.toFixed(1)} → ${e.fuelAfter.toFixed(1)} L`);
  if (e.kind === "REFUEL") parts.push(`${rupees(e.costPaise) ?? PRICE_NOT_SET_TEXT}${e.costSource === "PRICE" ? " (from price)" : ""}`);
  if (e.hasReceipt) parts.push("receipt");
  return parts.join(" · ");
}

/** Typed rupees → number, null for empty; undefined = invalid. */
export function parseRupees(text: string): number | null | undefined {
  const t = text.trim().replace(/,/g, "");
  if (t === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return undefined;
  const n = Number(t);
  return n > 0 ? n : undefined;
}

/** The price in force today for each campus + fuel type (latest effective date ≤ today). */
export function currentPrices<T extends { campusId: string; fuelType: string; effectiveFrom: string }>(prices: T[], today: string): T[] {
  const out = new Map<string, T>();
  for (const p of prices) {
    if (p.effectiveFrom > today) continue;
    const k = `${p.campusId}|${p.fuelType}`;
    const cur = out.get(k);
    if (!cur || cur.effectiveFrom < p.effectiveFrom) out.set(k, p);
  }
  return Array.from(out.values());
}

/** IST month "YYYY-MM" of now. */
export const istMonth = (now = Date.now()) => new Date(now + 5.5 * 3600_000).toISOString().slice(0, 7);
/** Previous / next month of "YYYY-MM". */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}
