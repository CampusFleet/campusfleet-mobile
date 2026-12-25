/**
 * Pure transport manager logic shared by screens (no React Native imports, so it is unit-tested directly in
 * __tests__/phase-3-manager-logic.test.ts).
 */
import { busLabel, gpsFreshness, type GpsFreshness } from "./format";
import type { BusDirectoryItem, CrewDuty, FleetRun, PassColourFeed, PaymentSubmission } from "./schemas";

// ── Live fleet ──────────────────────────────────────────────────────────────────
export interface FleetMarker {
  id: number;
  tripId: string;
  label: string;
  latitude: number;
  longitude: number;
  freshness: GpsFreshness;
}

/** One marker per bus with a known position: its running run, else any run (web LiveFleetTelematicsView). */
export function fleetMarkers(runs: FleetRun[]): FleetMarker[] {
  const sorted = [...runs].filter((r) => r.bus && r.gps).sort((a, b) => (a.status === "IN_PROGRESS" ? -1 : 0) - (b.status === "IN_PROGRESS" ? -1 : 0));
  const seen = new Set<number>();
  const out: FleetMarker[] = [];
  for (const r of sorted) {
    if (seen.has(r.bus!.id)) continue;
    seen.add(r.bus!.id);
    out.push({ id: r.bus!.id, tripId: r.tripId, label: busLabel(r.bus!.number), latitude: r.gps!.latitude, longitude: r.gps!.longitude, freshness: gpsFreshness(r.gps!.ageSeconds) });
  }
  return out;
}

export type RunFilter = "ALL" | "IN_PROGRESS" | "SCHEDULED" | "COMPLETED";
/** "Not started" includes delayed runs (web). */
export const runMatches = (r: { status: string }, f: RunFilter) => f === "ALL" || r.status === f || (f === "SCHEDULED" && r.status === "DELAYED");

// ── A run ───────────────────────────────────────────────────────────────────────
/** Riders still to board and on board, per boarding stop (web CrewLiveMap). */
export function stopCounts(manifest: CrewDuty["manifest"]): Map<string, { waiting: number; onBoard: number }> {
  const m = new Map<string, { waiting: number; onBoard: number }>();
  for (const p of manifest) {
    const c = m.get(p.boardingStopId) || { waiting: 0, onBoard: 0 };
    if (p.status === "BOARDED") c.onBoard++;
    else if (p.status === "ASSIGNED" || p.status === "SEAT_SELECTED") c.waiting++;
    m.set(p.boardingStopId, c);
  }
  return m;
}

// ── Bus monitor ─────────────────────────────────────────────────────────────────
export type BusFilter = "ALL" | "GPS_LIVE" | "MDVR_READY" | "ALERTS";
/** GPS counts as live in the bus monitor when the fix is at most 3 minutes old (web). */
export const busGpsLive = (b: Pick<BusDirectoryItem, "gps">) => Boolean(b.gps && b.gps.ageSeconds <= 180);

export function filterBuses(buses: BusDirectoryItem[], filter: BusFilter, query: string): BusDirectoryItem[] {
  const q = query.trim().toLowerCase();
  return buses.filter((b) => {
    if (filter === "GPS_LIVE" && !busGpsLive(b)) return false;
    if (filter === "MDVR_READY" && !b.mdvr.configured) return false;
    if (filter === "ALERTS" && b.alerts.active === 0) return false;
    if (!q) return true;
    return (
      String(b.busNumber).includes(q) ||
      b.registrationNo.toLowerCase().includes(q) ||
      (b.routeName || "").toLowerCase().includes(q) ||
      (b.driverName || "").toLowerCase().includes(q) ||
      (b.mdvr.deviceIdNo || "").toLowerCase().includes(q)
    );
  });
}

// ── Fee payments ────────────────────────────────────────────────────────────────
/** Razorpay received it (pay_ id) but it is not approved yet: the pass did not activate (web "Needs attention"). */
export const needsAttention = (s: Pick<PaymentSubmission, "status" | "transaction_id">) =>
  s.status !== "APPROVED" && s.status !== "REJECTED" && String(s.transaction_id || "").startsWith("pay_");

// ── Pass scanner ────────────────────────────────────────────────────────────────
/** The pass colour for phone time `phoneNowMs`, or null when the feed does not cover that second. */
export function colourAt(feed: PassColourFeed | null | undefined, phoneNowMs: number, offsetMs: number): string | null {
  if (!feed) return null;
  const i = Math.floor((phoneNowMs - offsetMs) / 1000) - feed.from;
  return i >= 0 && i < feed.colours.length ? feed.colours[i] : null;
}

export type ScanStatus = "APPROVED" | "DUPLICATE" | "REJECTED" | "WRONG_BUS";
export interface ScanResult {
  status: ScanStatus;
  studentName?: string;
  seat?: string;
  message: string;
  at: string;
}

/** Turns a failed PREVIEW_VERIFY / CONFIRM_BOARDING reply into what the scanner shows (web wording). */
export function resultFromFailure(data: any, fallback: string, at = new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", second: "2-digit" })): ScanResult {
  if (data?.code === "WRONG_BUS" || data?.status === "WRONG_BUS" || data?.code === "NOT_YOUR_BUS") {
    return { status: "WRONG_BUS", studentName: data.studentName, message: data.message || "This student is booked on another bus.", at };
  }
  if (data?.code === "ACTIVE_CLASS_RESTRICTION" || data?.status === "CLASS_RESTRICTION") {
    return {
      status: "REJECTED",
      studentName: data.activeClass?.studentName || data.studentName || "Student",
      message: data.message || `Not allowed to board: the student has a class (${data.activeClass?.subject || data.subject || "lecture"}) right now.`,
      at,
    };
  }
  if (data?.code === "ALREADY_BOARDED" || data?.status === "DUPLICATE") {
    const name = data.student?.fullName || data.studentName || "this student";
    return {
      status: "DUPLICATE",
      studentName: name,
      seat: data.booking?.seatNumber || data.seatNumber || undefined,
      message: data.message || `Already boarded: ${name} was checked in earlier. A pass works once per shift.`,
      at,
    };
  }
  return { status: "REJECTED", message: data?.message || data?.error || fallback, at };
}

// ── Campus check-in QR ──────────────────────────────────────────────────────────
/** "07:41" (24-hour, IST) for a check-in time; "" when the time is not valid. */
export function checkInClock(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });
}
/** Spec row: "<name> · <student ID> · Bus 37 · Seat 14 · 07:41" (missing parts are left out). */
export function campusCheckInRow(c: { name: string; studentIdCode: string | null; busNumber: string | null; seatNumber: string | null; at: string }): string {
  return [c.name, c.studentIdCode, c.busNumber ? `Bus ${c.busNumber}` : null, c.seatNumber ? `Seat ${c.seatNumber}` : null, checkInClock(c.at)]
    .filter(Boolean)
    .join(" · ");
}
export const campusQrSubtitle = (campusName: string | null | undefined, stepSeconds = 2) =>
  `${campusName || "Your campus"} · New code every ${stepSeconds} s`;
export const campusCheckInsHeading = (n: number) => `Checked in with this QR today (${n})`;
export const CAMPUS_QR_TITLE = "Campus check-in QR";
export const CAMPUS_QR_HINT = "Any student of your campus scans it to mark their own bus. Use it when a bus's GPS or camera is down.";
export const CAMPUS_CHECK_INS_EMPTY = "Nobody has checked in with this QR today.";
