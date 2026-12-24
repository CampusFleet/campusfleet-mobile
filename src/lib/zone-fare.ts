import { z } from "zod";
import { formatRupees } from "@/lib/format";

/**
 * Per-trip zone fares (pure; same rules as the web's src/lib/fares/zone-fare.ts). One ride (one direction) costs
 * the per-trip fare of the student's stop zone, from any stop in that zone, whichever bus. No fare set = pay per
 * trip is not offered in that zone; the app never shows a default price. The server decides; this only formats
 * and checks input before it is sent.
 */

export const MAX_TRIP_FARE_RUPEES = 10_000;

/** Same as the server's zod rule on POST /api/zones and PATCH /api/zones/[id]: null, or > ₹0 and ≤ ₹10,000. */
export const perTripFareRupeesSchema = z
  .number({ error: "Enter the per-trip fare in rupees, or leave it empty." })
  .refine((v) => Number.isFinite(v) && v > 0 && Math.round(v * 100) >= 1, { message: "The per-trip fare must be more than ₹0." })
  .refine((v) => v <= MAX_TRIP_FARE_RUPEES, { message: `The per-trip fare can be at most ₹${MAX_TRIP_FARE_RUPEES.toLocaleString("en-IN")}.` })
  .nullable();

/** Form text → rupees for the API. Empty = not set (null). */
export function parseTripFareField(text: string): { ok: true; rupees: number | null } | { ok: false; error: string } {
  const t = text.trim();
  if (t === "") return { ok: true, rupees: null };
  const parsed = perTripFareRupeesSchema.safeParse(Number(t));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message || "Invalid per-trip fare." };
  return { ok: true, rupees: parsed.data };
}

/** Paise from the API → form text ("" when not set). */
export function tripFareFieldFromPaise(paise: number | null | undefined): string {
  return paise != null && paise > 0 ? String(paise / 100) : "";
}

/** "₹40" or "Not set". */
export function zoneFareText(paise: number | null | undefined): string {
  return paise != null && paise > 0 ? formatRupees(paise) : "Not set";
}

/** May a campus turn pay per trip on? At least one active zone of it has a fare (the server checks it too). */
export function campusHasZoneFare(zones: { isActive?: boolean | null; perTripFarePaise?: number | null }[]): boolean {
  return zones.some((z) => z.isActive !== false && z.perTripFarePaise != null && z.perTripFarePaise > 0);
}

/** "Fare each way" value: "₹40 (Zone B)". Null when the fare is not set. */
export function fareEachWayText(farePaise: number | null | undefined, zoneName: string | null | undefined): string | null {
  if (farePaise == null || farePaise <= 0) return null;
  return `${formatRupees(farePaise)}${zoneName ? ` (${zoneName})` : ""}`;
}

export type PerTripState = "OPEN" | "ZONE_NO_FARE" | "CAMPUS_OFF";

/** What the plan screen shows for pay per trip (from GET /api/students/plan). */
export function perTripState(p: { perTripEnabled: boolean; campusPerTripEnabled: boolean }): PerTripState {
  if (p.perTripEnabled) return "OPEN";
  return p.campusPerTripEnabled ? "ZONE_NO_FARE" : "CAMPUS_OFF";
}

/** Text when pay per trip is not available because the student's zone has no fare. */
export function zoneNoFareText(zoneName: string | null | undefined): string {
  return `Pay per trip is not available for ${zoneName || "your zone"} yet: the transport office has not set a per-trip fare. Choose the semester pass or contact the transport office.`;
}

/** Fares and plans form check before saving the switches (the server checks the zone fares again). */
export function faresFormError(f: { sub: boolean; trip: boolean }, zones: { isActive?: boolean | null; perTripFarePaise?: number | null }[]): string | null {
  if (!f.sub && !f.trip) return "Keep at least one way to pay on.";
  if (f.trip && !campusHasZoneFare(zones)) return "Set a per-trip fare for at least one active zone below before turning pay per trip on.";
  return null;
}
