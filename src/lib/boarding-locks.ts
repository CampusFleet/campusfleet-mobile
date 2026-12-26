/**
 * Boarding-method settings (transport_settings.validation_locks), pure and shared by every portal. Same rules as the
 * web: platform src/lib/attendance/locks.ts (normalizeLocks and the helpers) and policy.tsx (`boardingWays`),
 * spec platform docs/BOARDING_LAYERS.md.
 *
 * - `gps` missing → on (settings saved before GPS check-in existed), `gpsRadiusM` clamped to 30–300 (default 100),
 *   bus id lists cleaned. `dynamicQr` = ESP32 door display (there is no static QR). `faceIdBusIds` /
 *   `dynamicQrBusIds` limit Face ID / the door display to some buses (empty or missing = every bus).
 * - Read server or cached locks through `normalizeLocks`: the query cache can hold copies from older app versions
 *   without the new fields. The helpers below normalise their input themselves.
 * - Always-on backups are not locks: conductor's QR, transport manager's QR, bus pass scan, bus card check.
 */
import { z } from "zod";
import type { ValidationLocks } from "./types";

export type { ValidationLocks };

/** Legacy single mode (transport_settings.attendance_mode). Combinations without a legacy value are stored as "ALL". */
export type AttendanceMode = "FACE_ID" | "RFID" | "DYNAMIC_QR" | "ALL";

/** Locks as the app may hold them: normalised, or an older cached copy without the new fields. */
export type LocksInput = Partial<ValidationLocks>;

export const GPS_RADIUS_DEFAULT_M = 100;
export const GPS_RADIUS_MIN_M = 30;
export const GPS_RADIUS_MAX_M = 300;

/** The web's DEFAULT_VALIDATION_LOCKS ("Reset to defaults"). */
export const DEFAULT_LOCKS: ValidationLocks = {
  gps: true,
  gpsRadiusM: GPS_RADIUS_DEFAULT_M,
  faceId: true,
  faceIdBusIds: [],
  rfid: true,
  dynamicQr: true,
  dynamicQrBusIds: [],
};

/** Check-in distance in metres, clamped to the allowed range (bad or missing values give the default). */
export function clampGpsRadius(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return GPS_RADIUS_DEFAULT_M;
  return Math.round(Math.min(GPS_RADIUS_MAX_M, Math.max(GPS_RADIUS_MIN_M, n)));
}

/** Bus id lists (Face ID pilot, door display buses): positive integers, no duplicates, sorted; anything else is dropped. */
export function cleanBusIds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const ids = value.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
  return Array.from(new Set(ids)).sort((a, b) => a - b);
}

const LEGACY: Record<AttendanceMode, Pick<ValidationLocks, "faceId" | "rfid" | "dynamicQr">> = {
  DYNAMIC_QR: { faceId: false, rfid: false, dynamicQr: true },
  RFID: { faceId: false, rfid: true, dynamicQr: false },
  FACE_ID: { faceId: true, rfid: false, dynamicQr: false },
  ALL: { faceId: true, rfid: true, dynamicQr: true },
};

/**
 * Stored settings → the full lock set. Without a stored object the legacy single mode is used (missing mode = "ALL").
 */
export function normalizeLocks(raw: unknown, mode?: string | null): ValidationLocks {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const l = raw as Record<string, unknown>;
    return {
      gps: l.gps === undefined || l.gps === null ? true : Boolean(l.gps),
      gpsRadiusM: clampGpsRadius(l.gpsRadiusM),
      faceId: Boolean(l.faceId),
      faceIdBusIds: cleanBusIds(l.faceIdBusIds),
      rfid: Boolean(l.rfid),
      dynamicQr: Boolean(l.dynamicQr),
      dynamicQrBusIds: cleanBusIds(l.dynamicQrBusIds),
    };
  }
  const base = LEGACY[(mode || "ALL") as AttendanceMode] ?? LEGACY.ALL;
  return { gps: true, gpsRadiusM: GPS_RADIUS_DEFAULT_M, faceIdBusIds: [], dynamicQrBusIds: [], ...base };
}

/**
 * validation_locks in an API response (GET /api/fleet/settings), normalised. Loose on purpose: a field the server
 * adds later is ignored instead of failing the whole response, and odd values are cleaned like on the server.
 */
export const validationLocksSchema = z.looseObject({}).transform((l): ValidationLocks => normalizeLocks(l));

/** Does Face ID run on this bus? On for the campus, and the bus is in the pilot list (empty list = every bus). */
export function faceIdOnForBus(locks: LocksInput, busId: number | string | null | undefined): boolean {
  const l = normalizeLocks(locks);
  if (!l.faceId) return false;
  if (l.faceIdBusIds.length === 0) return true;
  const id = Number(busId);
  return Number.isInteger(id) && l.faceIdBusIds.includes(id);
}

/**
 * Does the ESP32 door display check run on this bus? On for the campus, and the bus is in the door display list
 * (empty list = every bus). Without a bus (no ride now) only a campus-wide setting counts. Web: `doorDisplayOnForBus`.
 */
export function doorDisplayOnForBus(locks: LocksInput, busId: number | string | null | undefined): boolean {
  const l = normalizeLocks(locks);
  if (!l.dynamicQr) return false;
  if (l.dynamicQrBusIds.length === 0) return true;
  if (busId === null || busId === undefined) return false;
  const id = Number(busId);
  return Number.isInteger(id) && l.dynamicQrBusIds.includes(id);
}

/** Must every student set up Face ID at onboarding? Only when Face ID covers every bus (not during a pilot). */
export function faceIdRequiredAtOnboarding(locks: LocksInput): boolean {
  const l = normalizeLocks(locks);
  return l.faceId && l.faceIdBusIds.length === 0;
}

/** Face ID runs on some buses only (a pilot). */
export function faceIdIsPilot(locks: LocksInput): boolean {
  const l = normalizeLocks(locks);
  return l.faceId && l.faceIdBusIds.length > 0;
}

/** Switchable boarding methods that are on (the always-on backups are not counted). */
export function activeMethodCount(locks: LocksInput): number {
  const l = normalizeLocks(locks);
  return [l.gps, l.faceId, l.rfid, l.dynamicQr].filter(Boolean).length;
}

/**
 * What a student can do at the bus to be marked on board, one phrase per method that is on (web policy.tsx
 * `boardingWays`, same words). Use it for every student-facing instruction so text never names a method that is off.
 */
export function boardingWays(locks: LocksInput): string[] {
  const l = normalizeLocks(locks);
  const ways: string[] = [];
  if (l.gps) ways.push("tap “Mark me on the bus” at your bus");
  if (l.faceId) ways.push(l.faceIdBusIds.length ? "look at the bus camera (Face ID buses only)" : "look at the bus camera");
  if (l.dynamicQr) ways.push(l.dynamicQrBusIds.length ? "scan the bus door screen (door display buses only)" : "scan the bus door screen");
  if (l.rfid) ways.push("tap your RFID card");
  return ways;
}

/** "a", "a or b", "a, b or c". */
export function joinWays(ways: string[]): string {
  if (ways.length <= 1) return ways[0] || "";
  return `${ways.slice(0, -1).join(", ")} or ${ways[ways.length - 1]}`;
}

/** Staff names of the switchable methods (web server-policy BOARDING_METHOD_LABEL). */
export const BOARDING_METHOD_LABEL = {
  gps: "GPS check-in",
  faceId: "Face ID",
  rfid: "RFID card",
  dynamicQr: "ESP32 door display",
} as const;

/** "Face ID (2 buses)" for a method limited to some buses, the plain name otherwise. */
const onSomeBuses = (name: string, buses: number) => (buses ? `${name} (${buses} ${buses === 1 ? "bus" : "buses"})` : name);

/**
 * Switchable methods that are on, in staff words, in the order of the settings screen. A Face ID pilot and a door
 * display bus list say how many buses they cover.
 */
export function boardingMethodNames(locks: LocksInput): string[] {
  const l = normalizeLocks(locks);
  return [
    l.gps && BOARDING_METHOD_LABEL.gps,
    l.faceId && onSomeBuses(BOARDING_METHOD_LABEL.faceId, l.faceIdBusIds.length),
    l.rfid && BOARDING_METHOD_LABEL.rfid,
    l.dynamicQr && onSomeBuses(BOARDING_METHOD_LABEL.dynamicQr, l.dynamicQrBusIds.length),
  ].filter((n): n is string => Boolean(n));
}

/** The backups that work whatever the settings (engineer and admin screens). */
export const ALWAYS_ON_BACKUPS = "Always on as backup: conductor's QR, transport manager's QR, bus pass scan, bus card check.";

/**
 * attendance_mode to store with these locks, like the server: exactly one legacy method (Face ID, RFID or the
 * ESP32 display) and nothing else → that mode; every other mix, GPS included, has no legacy value → "ALL".
 */
export function attendanceModeFor(locks: LocksInput): AttendanceMode {
  const l = normalizeLocks(locks);
  if (activeMethodCount(l) !== 1 || l.gps) return "ALL";
  return l.faceId ? "FACE_ID" : l.rfid ? "RFID" : "DYNAMIC_QR";
}

/** Every switchable method off: help text before the campus policy loads shows only always-on backups. */
export const NO_LOCKS: ValidationLocks = { gps: false, gpsRadiusM: 100, faceId: false, faceIdBusIds: [], rfid: false, dynamicQr: false, dynamicQrBusIds: [] };
