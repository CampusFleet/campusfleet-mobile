/**
 * Pure helpers over the duty payload (same rules as platform src/components/conductor/ConductorContext.tsx).
 * No React, no I/O: covered by __tests__/phase-2-crew-*.test.ts.
 */
import type { PendingAttendanceEvent } from "@/lib/types";
import type { CrewDuty, DutyPassenger, DutyTrip } from "./schemas";

export interface Rider extends DutyPassenger {
  isBoarded: boolean;
  isAbsent: boolean;
  /** On today's chart without a seat yet (seat is given when boarding). */
  isUnseated: boolean;
  /** A mark for this rider waits in the offline queue. */
  queued: boolean;
}

export function isBoardedStatus(p: Pick<DutyPassenger, "status" | "boardedAt">): boolean {
  return p.status === "BOARDED" || p.status === "ALIGHTED" || Boolean(p.boardedAt);
}

/** Manifest with the offline queue applied on top (the latest queued mark per rider wins). */
export function ridersOf(duty: CrewDuty | null | undefined, outbox: PendingAttendanceEvent[] = []): Rider[] {
  const trip = duty?.trip;
  if (!trip) return [];
  const queued = new Map<string, PendingAttendanceEvent>();
  for (const e of outbox) if (e.tripId === trip.id) queued.set(e.studentId, e);
  return (duty?.manifest ?? []).map((p) => {
    const q = queued.get(p.studentId);
    const base: DutyPassenger = q
      ? {
          ...p,
          status: q.status,
          boardedAt: q.status === "BOARDED" ? q.recordedAt : null,
          seat: q.seat ?? p.seat,
        }
      : p;
    const isBoarded = q ? q.status === "BOARDED" : isBoardedStatus(base);
    const isAbsent = base.status === "ABSENT";
    return { ...base, isBoarded, isAbsent, isUnseated: !base.seat && !isAbsent, queued: Boolean(q) };
  });
}

export interface RiderCounts {
  total: number;
  onChart: number;
  boarded: number;
  /** On the chart, not on the bus yet. */
  outside: number;
  absent: number;
  unseated: number;
  roaming: number;
  running: number;
  onboardConfirmed: number;
}

export function countRiders(riders: Rider[]): RiderCounts {
  const onChart = riders.filter((r) => !r.isAbsent);
  const boarded = riders.filter((r) => r.isBoarded).length;
  return {
    total: riders.length,
    onChart: onChart.length,
    boarded,
    outside: onChart.filter((r) => !r.isBoarded).length,
    absent: riders.filter((r) => r.isAbsent).length,
    unseated: riders.filter((r) => r.isUnseated && !r.isBoarded).length,
    roaming: riders.filter((r) => !r.isBoarded && r.roamingStatus === "ROAMING").length,
    running: riders.filter((r) => !r.isBoarded && r.roamingStatus === "RUNNING_TO_BUS").length,
    onboardConfirmed: boarded,
  };
}

/** "Bus 12" (bus number only; never a trip id). */
export const busLabel = (trip: Pick<DutyTrip, "bus"> | null | undefined) => (trip ? `Bus ${trip.bus.busNumber}` : "Bus not set");

export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");

/** "Morning · 07:30–08:45 · North route". Empty parts are left out. */
export function tripSubtitle(trip: DutyTrip | null | undefined): string {
  if (!trip) return "";
  const times = trip.shift?.startTime ? `${hhmm(trip.shift.startTime)}–${hhmm(trip.shift.endTime)}` : null;
  return [trip.shift?.name, times, trip.route?.name].filter(Boolean).join(" · ");
}

export type TripPhase = "NOT_STARTED" | "RUNNING" | "COMPLETED";
export function tripPhase(trip: DutyTrip | null | undefined): TripPhase {
  if (trip?.status === "IN_PROGRESS") return "RUNNING";
  if (trip?.status === "COMPLETED") return "COMPLETED";
  return "NOT_STARTED";
}

/** Riders per stop: total on the chart and boarded so far. */
export function stopSummaries(riders: Rider[]): { id: string; name: string; total: number; boarded: number }[] {
  const m = new Map<string, { id: string; name: string; total: number; boarded: number }>();
  for (const r of riders) {
    if (!r.boardingStopId) continue;
    const c = m.get(r.boardingStopId) ?? { id: r.boardingStopId, name: r.boardingStopName || "Not set", total: 0, boarded: 0 };
    c.total += 1;
    if (r.isBoarded) c.boarded += 1;
    m.set(r.boardingStopId, c);
  }
  return [...m.values()];
}

/** Waiting to board / already on board, per boarding stop (crew live map, driver stop list). */
export function perStopCounts(manifest: DutyPassenger[]): Map<string, { waiting: number; onBoard: number }> {
  const m = new Map<string, { waiting: number; onBoard: number }>();
  for (const p of manifest) {
    const c = m.get(p.boardingStopId) ?? { waiting: 0, onBoard: 0 };
    if (p.status === "BOARDED") c.onBoard++;
    else if (p.status === "ASSIGNED" || p.status === "SEAT_SELECTED") c.waiting++;
    m.set(p.boardingStopId, c);
  }
  return m;
}

/** Match riders by name, ID, seat or stop (manifest search, scanner "Type code"). */
export function searchRiders(riders: Rider[], query: string): Rider[] {
  const q = query.trim().toLowerCase();
  if (!q) return riders;
  return riders.filter((r) =>
    [r.fullName, r.studentIdCode, r.phone, r.seat, r.boardingStopName].some((v) => (v || "").toLowerCase().includes(q))
  );
}

export type AuditMethod = "FACE_ID" | "QR_SCAN" | "RFID" | "MANUAL";
export function auditMethodOf(raw?: string | null): AuditMethod {
  const m = (raw || "").toUpperCase();
  if (m.includes("FACE") || m.includes("BIOMETRIC")) return "FACE_ID";
  if (m.includes("QR")) return "QR_SCAN";
  if (m.includes("RFID")) return "RFID";
  return "MANUAL";
}

export function boardedVia(unlockedBy: string): string {
  const m = unlockedBy.toUpperCase();
  if (m.includes("FACE") || m.includes("BIOMETRIC")) return "Face ID";
  if (m.includes("DYNAMIC") || m.includes("QR")) return "QR";
  if (m.includes("RFID")) return "RFID card";
  if (m.includes("MANUAL")) return "Manual";
  return unlockedBy;
}

/** Straight-line distance in metres. */
export function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const R = 6371000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.latitude * Math.PI) / 180) * Math.cos((b.latitude * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(x)));
}

export const formatDistance = (m: number) => (m > 999 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

export const clock = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }) : "";
