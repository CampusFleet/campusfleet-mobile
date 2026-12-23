/** Formatting for the transport admin screens. Pure; IST everywhere (the platform runs on IST). */

const IST_OFFSET_MS = 5.5 * 3600_000;

/** Today's date in IST as YYYY-MM-DD, or `offsetDays` from it. */
export function istDay(offsetDays = 0, now = Date.now()): string {
  return new Date(now + IST_OFFSET_MS + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/** "07:30" / "07:30:00" → "7:30 AM". Unknown → "Not set" (never "Invalid Date"). */
export function formatTime(t: string | null | undefined): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(t || "");
  if (!m) return "Not set";
  const h = Number(m[1]);
  const min = m[2];
  if (h > 23) return "Not set";
  return `${((h + 11) % 12) + 1}:${min} ${h < 12 ? "AM" : "PM"}`;
}

/** "2026-12-15" or an ISO time → "15 Dec 2026". Missing → "Not set". */
export function formatDate(v: string | null | undefined): string {
  if (!v) return "Not set";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : new Date(v);
  if (Number.isNaN(d.getTime())) return "Not set";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: /^\d{4}-\d{2}-\d{2}$/.test(v) ? "UTC" : "Asia/Kolkata",
  });
}

/** ISO time → "15 Dec, 9:05 am" in IST. */
export function formatDateTime(v: string | null | undefined): string {
  if (!v) return "Not set";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "Not set";
  return d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** "Today", "Tomorrow", "Yesterday", else the weekday. Dates are YYYY-MM-DD (IST). */
export function dayLabel(date: string, today: string): string {
  const d = (s: string) => Date.parse(`${s}T00:00:00Z`);
  const diff = Math.round((d(date) - d(today)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return new Date(d(date)).toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" });
}

/** ₹ amount in rupees: "₹12,000"; missing → "Not set" (never a default amount). */
export function inr(n: unknown): string {
  if (n === null || n === undefined || n === "") return "Not set";
  const v = Number(n);
  return Number.isNaN(v) ? "Not set" : `₹${v.toLocaleString("en-IN")}`;
}

/** Paise → "₹45" or "₹45.50". */
export function rupeesFromPaise(paise: number | null | undefined): string {
  const r = (Number(paise) || 0) / 100;
  return `₹${Number.isInteger(r) ? r.toLocaleString("en-IN") : r.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "SEAT_SELECTED" → "Seat selected". */
export function sentence(s: string | null | undefined): string {
  if (!s) return "Not set";
  const lower = s.replace(/_/g, " ").toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t.trim());
export const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d.trim()) && !Number.isNaN(Date.parse(`${d.trim()}T00:00:00Z`)) && new Date(`${d.trim()}T00:00:00Z`).toISOString().slice(0, 10) === d.trim();

/** GPS age → live / weak / offline (same thresholds as the web: 2 min, 10 min). */
export type GpsFreshness = "live" | "weak" | "offline";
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

export function runStatusLabel(s: string): string {
  if (s === "IN_PROGRESS") return "Running";
  if (s === "SCHEDULED") return "Scheduled";
  if (s === "COMPLETED") return "Done";
  if (s === "DELAYED") return "Delayed";
  return sentence(s);
}
export function runStatusTone(s: string): "green" | "neutral" | "amber" | "blue" {
  return s === "IN_PROGRESS" ? "blue" : s === "COMPLETED" ? "green" : s === "DELAYED" ? "amber" : "neutral";
}

export const DIRECTION_LABEL: Record<string, string> = {
  HOME_TO_CAMPUS: "Home → Campus",
  CAMPUS_TO_HOME: "Campus → Home",
  CAMPUS_TO_CAMPUS: "Inter-campus",
};

/** Haversine distance in metres. */
export function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

export const isValidCoord = (lat: unknown, lng: unknown): boolean => {
  const la = Number(lat);
  const ln = Number(lng);
  return Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180 && !(la === 0 && ln === 0);
};

/** Escapes one CSV cell. */
export function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
}
