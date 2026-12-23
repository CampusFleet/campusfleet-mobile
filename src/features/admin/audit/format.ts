/** Audit log formatting (pure; unit-tested). Ported from platform/src/lib/audit/format.ts. */
import { formatDateTime } from "../shared/format";

/** "student_reservations" → "Student reservations". */
export function entityLabel(entity: string | null | undefined): string {
  if (!entity) return "";
  const words = entity.replace(/[_\-.]+/g, " ").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", else the IST date and time. */
export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "Time not recorded";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "Time not recorded";
  const s = Math.round((now - t) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  return formatDateTime(iso);
}

export function pretty(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
