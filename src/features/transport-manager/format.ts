/**
 * Pure display helpers for the transport manager screens (same wording as the web portal).
 * No React, no network: unit-tested in __tests__/phase-3-manager-format.test.ts.
 */
import type { Tone } from "@/components/ui";

/** "IN_PROGRESS" → "Running", "NO_SHOW" → "No show". */
export function runStatusLabel(s: string | null | undefined): string {
  if (!s) return "Not set";
  if (s === "IN_PROGRESS") return "Running";
  return sentence(s);
}

export function runStatusTone(s: string | null | undefined): Tone {
  return s === "IN_PROGRESS" ? "green" : s === "COMPLETED" ? "neutral" : s === "DELAYED" ? "amber" : "blue";
}

/** "WRONG_BUS" → "Wrong bus". */
export function sentence(v: string | null | undefined): string {
  if (!v) return "";
  const t = String(v).replace(/_/g, " ").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export type GpsFreshness = "live" | "weak" | "offline";

/** live: fix ≤ 2 min old; weak: 2–10 min; offline: older or unknown (web lib/telematics/freshness.ts). */
export function gpsFreshness(ageSeconds: number | null | undefined): GpsFreshness {
  if (ageSeconds == null || !Number.isFinite(ageSeconds) || ageSeconds < 0) return "offline";
  if (ageSeconds <= 120) return "live";
  if (ageSeconds <= 600) return "weak";
  return "offline";
}

export function ageText(ageSeconds: number | null | undefined): string {
  if (ageSeconds == null || !Number.isFinite(ageSeconds)) return "time not known";
  if (ageSeconds < 60) return "just now";
  const m = Math.round(ageSeconds / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function freshnessLabel(ageSeconds: number | null | undefined): string {
  const f = gpsFreshness(ageSeconds);
  if (f === "live") return "GPS live";
  if (f === "weak") return `Weak GPS · last ${ageText(ageSeconds)}`;
  return `Offline · last seen ${ageText(ageSeconds)}`;
}

export const freshnessTone = (f: GpsFreshness): Tone => (f === "live" ? "green" : f === "weak" ? "amber" : "red");

/** Today in IST as YYYY-MM-DD (the server's day). */
export function todayIst(nowMs = Date.now()): string {
  return new Date(nowMs + 5.5 * 3600_000).toISOString().slice(0, 10);
}

/** Adds `days` to a YYYY-MM-DD date. */
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "Mon, 3 Feb" for a YYYY-MM-DD date. */
export function dateLabel(date: string): string {
  const d = new Date(`${date}T00:00:00+05:30`);
  if (!Number.isFinite(d.getTime())) return date;
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

/** Time of an ISO timestamp in IST, e.g. "7:45 am". */
export function timeIst(iso: string | null | undefined): string {
  if (!iso) return "Not set";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "Not set";
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

/** Date and time of an ISO timestamp in IST, e.g. "3 Feb 2027, 7:45 am". */
export function dateTimeIst(iso: string | null | undefined): string {
  if (!iso) return "Not set";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "Not set";
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

/** Seconds of the day → "HH:MM". */
export function hhmm(s: number): string {
  const t = ((s % 86400) + 86400) % 86400;
  return `${String(Math.floor(t / 3600)).padStart(2, "0")}:${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}`;
}

/** "Bus 12" from a number or a value that already says "Bus". */
export function busLabel(n: string | number | null | undefined): string {
  if (n === null || n === undefined || n === "") return "No bus";
  const s = String(n);
  return /^bus\b/i.test(s) ? s : `Bus ${s}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export const SEVERITY_LABEL: Record<string, string> = { CRITICAL: "Critical", HIGH: "High", MEDIUM: "Medium", LOW: "Low" };
export const INCIDENT_STATUS_LABEL: Record<string, string> = { ACTIVE: "Open", ACKNOWLEDGED: "Acknowledged", RESOLVED: "Resolved" };
export const incidentStatusTone = (s: string): Tone => (s === "ACTIVE" ? "red" : s === "ACKNOWLEDGED" ? "amber" : "green");

/** Fee status words for students_full.payment_status (status = word + colour). */
export const FEE_STATUS: Record<string, { word: string; tone: Tone }> = {
  APPROVED: { word: "Fee paid", tone: "green" },
  PARTIALLY_PAID: { word: "Fee partly paid", tone: "amber" },
  PENDING_APPROVAL: { word: "Payment awaiting approval", tone: "amber" },
  UNPAID: { word: "Fee not paid", tone: "red" },
  REJECTED: { word: "Payment rejected", tone: "red" },
};

/** Label of the boarding mode chosen by the transport engineer (web lib/attendance/policy.tsx). */
export function boardingModeLabel(locks: { faceId: boolean; dynamicQr: boolean; rfid: boolean; staticQr: boolean }): string {
  const active = [locks.faceId, locks.dynamicQr, locks.rfid, locks.staticQr].filter(Boolean).length;
  if (locks.faceId && locks.rfid && locks.staticQr) return "Universal Parallel Gate (All Checks Active)";
  if (active === 1) {
    if (locks.faceId) return "Autonomous Face ID";
    if (locks.dynamicQr) return "Dynamic Rotating QR";
    if (locks.rfid) return "RFID Smart Card";
    if (locks.staticQr) return "Physical Bus & Seat QR";
  }
  return "Multi-Modal Parallel Gate";
}

/** Locks from GET /api/fleet/settings (falls back to the attendance mode like the web). */
export function resolveLocks(
  mode: string | null | undefined,
  locks: Partial<{ faceId: boolean; rfid: boolean; staticQr: boolean }> | null | undefined
): { faceId: boolean; dynamicQr: boolean; rfid: boolean; staticQr: boolean } {
  if (locks && typeof locks === "object") {
    return { faceId: Boolean(locks.faceId), dynamicQr: false, rfid: Boolean(locks.rfid), staticQr: Boolean(locks.staticQr) };
  }
  switch (mode) {
    case "DYNAMIC_QR":
      return { faceId: false, dynamicQr: false, rfid: false, staticQr: false };
    case "RFID":
      return { faceId: false, dynamicQr: false, rfid: true, staticQr: false };
    case "STATIC_QR":
      return { faceId: false, dynamicQr: false, rfid: false, staticQr: true };
    case "FACE_ID":
      return { faceId: true, dynamicQr: false, rfid: false, staticQr: false };
    default:
      return { faceId: true, dynamicQr: false, rfid: true, staticQr: true };
  }
}

/** Face-camera features are on when the attendance mode is Face ID or All (web hub and security page). */
export const faceCameraOn = (mode: string | null | undefined) => !mode || mode === "FACE_ID" || mode === "ALL";

/**
 * Other runs today for one staff member, so the dispatch board can warn "also on Bus 37 07:15".
 * Completed runs do not count.
 */
export function otherRunsFor(
  runs: { tripId: string; status: string; driverId: string | null; conductorId: string | null; bus: { number: string | null } | null; shift: { start: string | null } | null }[],
  staffId: string,
  tripId: string
): string[] {
  if (!staffId) return [];
  return runs
    .filter((x) => x.tripId !== tripId && (x.driverId === staffId || x.conductorId === staffId) && x.status !== "COMPLETED")
    .map((x) => `${busLabel(x.bus?.number ?? "?")} ${x.shift?.start || ""}`.trim());
}
