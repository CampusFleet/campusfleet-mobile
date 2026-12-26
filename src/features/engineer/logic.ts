/** Pure helpers of the engineer screens (no React Native imports, unit-tested). */
import { activeMethodCount, attendanceModeFor as modeForLocks, normalizeLocks, type AttendanceMode } from "@/lib/boarding-locks";
import type { Box, CameraFunction, HardwareStatus, ValidationLocks } from "./schemas";

/** "just now", "40 s ago", "5 min ago", "3 h ago", "2 days ago"; "" when no time. */
export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const sec = Math.max(0, Math.floor((now - t) / 1000));
  if (sec < 10) return "just now";
  if (sec < 60) return `${sec} s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.floor(h / 24)} days ago`;
}

/** "23 Dec 2026, 3:04:05 pm" (India time, like the website). */
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "Not known";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "Not known";
  return d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" });
}

/** 90 → "1 h 30 min", 120 → "2 hours", 45 → "45 min". */
export function formatHoursMins(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} ${h === 1 ? "hour" : "hours"}`;
  return `${h} h ${m} min`;
}

/** Boarding checks that are on: GPS check-in, Face ID, RFID, ESP32 door display (always-on backups do not count). */
export const activeLockCount = (l: Partial<ValidationLocks>) => activeMethodCount(l);
/**
 * attendance_mode saved with the locks, like the server: exactly one of Face ID / RFID / ESP32 door display and
 * nothing else → FACE_ID / RFID / DYNAMIC_QR; every other mix (GPS-only included) → ALL.
 */
export const attendanceModeFor = (l: Partial<ValidationLocks>): AttendanceMode => modeForLocks(l);
export type LockKey = "gps" | "faceId" | "rfid" | "dynamicQr";
export const KEEP_ONE_ON = "Keep at least one boarding check on: GPS check-in, Face ID, RFID smart card or ESP32 door display.";
/** Switch one boarding check. Turning off the last one is refused with the message to show. */
export function toggleLock(l: ValidationLocks, key: LockKey): { locks: ValidationLocks } | { error: string } {
  const locks = normalizeLocks(l);
  if (locks[key] && activeMethodCount(locks) <= 1) return { error: KEEP_ONE_ON };
  return { locks: { ...locks, [key]: !locks[key] } };
}
/** A check that can run on some buses only: every bus ("all") or the chosen buses ("some"). Empty list = every bus. */
export type BusScope = "all" | "some";
/** Face ID runs on every bus ("all") or on the chosen pilot buses ("some"). */
export type FaceIdScope = BusScope;
const toggleId = (ids: number[], busId: number) => (ids.includes(busId) ? ids.filter((id) => id !== busId) : [...ids, busId]);
export const faceIdScopeOf = (l: Pick<ValidationLocks, "faceIdBusIds">): FaceIdScope => (l.faceIdBusIds.length ? "some" : "all");
/** "All buses" clears the pilot list; "Only these buses" keeps it (the engineer then picks buses). */
export function setFaceIdScope(l: ValidationLocks, scope: FaceIdScope): ValidationLocks {
  return scope === "all" ? { ...l, faceIdBusIds: [] } : l;
}
/** Add or remove one pilot bus (ids stay sorted and unique). */
export function togglePilotBus(l: ValidationLocks, busId: number): ValidationLocks {
  return normalizeLocks({ ...l, faceIdBusIds: toggleId(l.faceIdBusIds, busId) });
}
/** Why the boarding checks cannot be saved yet, or null. An empty pilot list would mean "every bus". */
export function faceIdScopeError(l: ValidationLocks, scope: FaceIdScope): string | null {
  if (l.faceId && scope === "some" && l.faceIdBusIds.length === 0) return "Pick at least one bus for Face ID, or choose “All buses”.";
  return null;
}
/** The ESP32 door display runs on every bus ("all") or on the chosen buses ("some"), like the Face ID pilot. */
export type DoorScope = BusScope;
export const DOOR_SCOPE_ERROR = "Pick at least one bus, or choose “All buses”.";
export const DOOR_SCOPE_HINT = "Students on other buses use the other checks. A bus also needs a display set up in Bus door displays.";
export const DOOR_SCOPE_SHARED = "Pick a campus first. The shared settings cannot have a door display bus list.";
export const doorScopeOf = (l: Pick<ValidationLocks, "dynamicQrBusIds">): DoorScope => (l.dynamicQrBusIds?.length ? "some" : "all");
/** "All buses" clears the door display list; "Only these buses" keeps it (the engineer then picks buses). */
export function setDoorScope(l: ValidationLocks, scope: DoorScope): ValidationLocks {
  return scope === "all" ? { ...l, dynamicQrBusIds: [] } : l;
}
/** Add or remove one door display bus (ids stay sorted and unique). */
export function toggleDoorBus(l: ValidationLocks, busId: number): ValidationLocks {
  return normalizeLocks({ ...l, dynamicQrBusIds: toggleId(normalizeLocks(l).dynamicQrBusIds, busId) });
}
/** Why the door display list blocks saving, or null. An empty list would mean "every bus". */
export function doorScopeError(l: ValidationLocks, scope: DoorScope): string | null {
  if (l.dynamicQr && scope === "some" && normalizeLocks(l).dynamicQrBusIds.length === 0) return DOOR_SCOPE_ERROR;
  return null;
}
/**
 * The `validationLocks` sent to POST /api/fleet/settings: exactly the seven fields, normalised. `dynamicQrBusIds` is
 * always sent (the server keeps the saved list only when an older app leaves it out).
 */
export function locksForSave(l: ValidationLocks): ValidationLocks {
  const n = normalizeLocks(l);
  return {
    gps: n.gps,
    gpsRadiusM: n.gpsRadiusM,
    faceId: n.faceId,
    faceIdBusIds: n.faceIdBusIds,
    rfid: n.rfid,
    dynamicQr: n.dynamicQr,
    dynamicQrBusIds: n.dynamicQrBusIds,
  };
}
export const functionLabel = (f: CameraFunction) => {
  const on = [f.face && "face attendance", f.headcount && "head count", f.seats && "seat check"].filter(Boolean) as string[];
  if (!on.length) return "Off";
  const t = on.join(" + ");
  return t[0].toUpperCase() + t.slice(1);
};

/** A reader counts as online when it sent a packet in the last 45 s (same as the web). */
export const isReaderActive = (s: HardwareStatus | null | undefined, now = Date.now()) =>
  Boolean(s?.lastSeen && now - new Date(s.lastSeen).getTime() < 45_000);

/** "2C" < "10A": row number first, then letter (same as the server). */
export const seatOrder = (a: string, b: string) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b);

/** Two points (fractions) → a normalised box rounded to 4 decimals, or null for a tap. */
export function toBox(x0: number, y0: number, x1: number, y1: number): Box | null {
  const c = (v: number) => Math.min(1, Math.max(0, v));
  const b: Box = [Math.min(c(x0), c(x1)), Math.min(c(y0), c(y1)), Math.max(c(x0), c(x1)), Math.max(c(y0), c(y1))];
  if (b[2] - b[0] < 0.01 || b[3] - b[1] < 0.01) return null;
  return b.map((v) => Math.round(v * 10000) / 10000) as Box;
}

// ─── Bus devices: status and the engineer's on/off switch (platform docs/DEVICE_SETUP_SPLIT.md) ───

export type DeviceKindName = "reader" | "display";
export const NOT_INSTALLED_TEXT: Record<DeviceKindName, string> = {
  reader: "No reader installed. The developer sets it up.",
  display: "No display installed. The developer sets it up.",
};
export const RFID_WEB_SETUP_TEXT = "Set up RFID readers on the website (Chrome on a computer)";

/** Status badge of a bus's RFID reader: online, offline (installed) or not installed. */
export function readerBadge(reader: { online?: boolean } | null): { label: "Online" | "Offline" | "Not installed"; tone: "green" | "amber" | "neutral" } {
  if (!reader) return { label: "Not installed", tone: "neutral" };
  return reader.online ? { label: "Online", tone: "green" } : { label: "Offline", tone: "amber" };
}

/** "24:6F:28:AA:BB:CC · firmware 1.2.0 · last seen 5 min ago". */
export function readerLine(reader: { deviceId: string; firmwareVersion?: string | null; lastSeenAt?: string | null; online?: boolean }, now = Date.now()): string {
  const seen = reader.online ? "online now" : reader.lastSeenAt ? `last seen ${timeAgo(reader.lastSeenAt, now)}` : "not seen yet";
  return [reader.deviceId, reader.firmwareVersion ? `firmware ${reader.firmwareVersion}` : null, seen].filter(Boolean).join(" · ");
}

/** "All buses" is on when at least one bus has the device and every bus with it is on. */
export function allBusesOn(rows: { installed: boolean; on: boolean }[]): boolean {
  const installed = rows.filter((r) => r.installed);
  return installed.length > 0 && installed.every((r) => r.on);
}

/** "2 of 3 buses on" (installed buses only). */
export function onCountText(rows: { installed: boolean; on: boolean }[]): string {
  const installed = rows.filter((r) => r.installed);
  const on = installed.filter((r) => r.on).length;
  return installed.length === 0 ? "No bus has one installed yet" : `${on} of ${installed.length} ${installed.length === 1 ? "bus" : "buses"} on`;
}
