/** Pure helpers of the engineer screens (no React Native imports, unit-tested). */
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

/** Boarding checks that are on (the rotating QR pass is a permanent backup and does not count). */
export const activeLockCount = (l: ValidationLocks) => [l.faceId, l.rfid, l.staticQr].filter(Boolean).length;

/** Same as the server: one check on → that mode, more → ALL. */
export function attendanceModeFor(l: ValidationLocks): string {
  if (activeLockCount(l) !== 1) return "ALL";
  return l.faceId ? "FACE_ID" : l.rfid ? "RFID" : "STATIC_QR";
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
