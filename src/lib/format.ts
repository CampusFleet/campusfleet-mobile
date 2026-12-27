import { boardingWays, type LocksInput } from "./boarding-locks";
import type { PublicRide, RideLive, RideStop } from "./types";

export function formatSavedAgo(iso: string | null, nowMs = Date.now()): string | null {
  if (!iso) return null;
  const savedMs = Date.parse(iso);
  if (!Number.isFinite(savedMs)) return null;
  const diffSec = Math.max(0, Math.round((nowMs - savedMs) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(savedMs).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function formatSavedTime(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

/** "07:45" or "07:45:00" → "7:45 AM". Display only. */
export function to12h(t: string | null | undefined): string | null {
  if (!t) return null;
  const parts = t.split(":");
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return t;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export function formatRupees(paise: number): string {
  const val = (Number(paise) || 0) / 100;
  return `₹${val.toLocaleString("en-IN", { minimumFractionDigits: val % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMin = (m: number) => {
  const x = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};
const plus = (t: string | null | undefined, mins: number) => (t ? fromMin(toMin(t) + mins) : null);

export function formatRideDateLabel(tripDate: string | null | undefined, nowMs = Date.now()): string | null {
  if (!tripDate || !/^\d{4}-\d{2}-\d{2}$/.test(tripDate)) return null;
  const parsed = new Date(`${tripDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== tripDate) return null;
  const istTodayStr = new Date(nowMs + 5.5 * 3600_000).toISOString().slice(0, 10);
  const istTodayMs = new Date(`${istTodayStr}T00:00:00Z`).getTime();
  const diffDays = Math.round((parsed.getTime() - istTodayMs) / 86_400_000);
  const shortDate = parsed.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Tomorrow";
  if (diffDays === -1) return "Yesterday";
  if (diffDays >= 2 && diffDays <= 6) {
    const weekday = parsed.toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" });
    return `${weekday}, ${shortDate}`;
  }
  return shortDate;
}

export function rideTimes(
  ride: Pick<PublicRide, "departureTime" | "arrivalTime" | "direction" | "stops" | "myStopId">,
  delayMinutes = 0
) {
  const delay = Math.max(0, Math.round(delayMinutes || 0));
  const stops: RideStop[] = [...(ride.stops || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const mine = stops.find((s) => s.id === ride.myStopId) ?? null;
  const last = stops[stops.length - 1] ?? null;
  const goingHome = ride.direction === "CAMPUS_TO_HOME";
  const atMyStop = plus(mine?.plannedTime ?? null, delay);
  const reaches = goingHome
    ? atMyStop
    : plus(last && last.id !== mine?.id ? last.plannedTime : null, delay) ?? plus(ride.arrivalTime, delay);
  const boardAt = goingHome ? plus(ride.departureTime, delay) : atMyStop;
  const rideMinutes = boardAt && reaches ? (((toMin(reaches) - toMin(boardAt)) + 1440) % 1440) || null : null;
  return {
    departs: ride.departureTime,
    atMyStop,
    reachLabel: goingHome ? "Reaches your stop" : "Reaches campus",
    reaches,
    rideMinutes,
    estimated: delay > 0 || Boolean(mine?.estimatedTime) || Boolean(!goingHome && last?.estimatedTime),
  };
}

export function isRideEnded(
  ride: Pick<PublicRide, "tripDate" | "departureTime" | "arrivalTime">,
  nowMs = Date.now()
): boolean {
  if (!ride.tripDate) return false;
  const ist = new Date(nowMs + 5.5 * 3600_000);
  const today = ist.toISOString().slice(0, 10);
  if (ride.tripDate < today) return true;
  if (ride.tripDate > today) return false;
  const nowMin = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const startMin = ride.departureTime ? toMin(ride.departureTime) : null;
  let endMin = ride.arrivalTime ? toMin(ride.arrivalTime) : null;
  if (startMin != null && (endMin == null || endMin <= startMin)) {
    endMin = startMin + 120;
  }
  return endMin != null && nowMin >= endMin;
}

export function resolveRideStatus(
  rawStatus: RideLive["status"],
  ride: Pick<PublicRide, "tripDate" | "departureTime" | "arrivalTime">,
  reservationStatus?: string | null,
  nowMs = Date.now()
): RideLive["status"] {
  if (rawStatus === "SCHEDULED" || rawStatus === "DELAYED") {
    if (reservationStatus === "ABSENT" || isRideEnded(ride, nowMs)) return "COMPLETED";
  }
  return rawStatus;
}

/**
 * The ways a student can board, as list items ("Tap “Mark me on the bus” at your bus"): the shared `boardingWays`
 * phrases (same words as the web) with a capital first letter. Empty without locks.
 */
export function describeBoardingMethods(locks: LocksInput | null | undefined): string[] {
  if (!locks) return [];
  return boardingWays(locks).map((w) => w.charAt(0).toUpperCase() + w.slice(1));
}

export function isCrewOrManageRole(role?: string | null): boolean {
  return (
    role === "driver" ||
    role === "conductor" ||
    role === "transport_manager" ||
    role === "transport_admin" ||
    role === "admin"
  );
}

export function isManageRole(role?: string | null): boolean {
  return role === "transport_manager" || role === "transport_admin" || role === "admin";
}

export function isTeacherRole(role?: string | null): boolean {
  return role === "teacher" || role === "faculty";
}

export function canMarkAttendanceRole(role?: string | null): boolean {
  return (
    role === "conductor" ||
    role === "transport_manager" ||
    role === "transport_admin" ||
    role === "admin"
  );
}

export function initialsOf(name: string | null | undefined): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatRoleLabel(role: string | null | undefined): string {
  if (!role) return "Student";
  return role
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function makeClientEventId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `mob_${Date.now().toString(36)}_${rand}`;
}

/** IST 24 h clock without a leading zero: "7:42", "15:14" ("" for a bad time). */
export function tapClock(iso: string | null | undefined): string {
  const ms = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return "";
  const ist = new Date(ms + 5.5 * 3600_000);
  return `${ist.getUTCHours()}:${String(ist.getUTCMinutes()).padStart(2, "0")}`;
}
