/** Formatting and validation helpers shared by the admin and super admin screens (no UI imports, unit-tested). */

/** Error text of a failed mutation, as the server sent it. */
export function errorText(e: unknown, fallback = "Something went wrong. Try again."): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

/** "₹12,000"; "Not set" when missing. Never substitutes a default amount. */
export function inr(n: unknown): string {
  if (n === null || n === undefined || n === "") return "Not set";
  const v = Number(n);
  return Number.isFinite(v) ? `₹${v.toLocaleString("en-IN")}` : "Not set";
}

/** Today's date in India (YYYY-MM-DD). */
export function todayIst(now = Date.now()): string {
  return new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
}

export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
export const isHm = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** "12 Dec 2026" from YYYY-MM-DD or an ISO time (IST). */
export function formatDay(value: string | null | undefined): string {
  if (!value) return "Not set";
  const d = new Date(value.length === 10 ? `${value}T00:00:00+05:30` : value);
  if (Number.isNaN(d.getTime())) return "Not set";
  return d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
}

/** "12 Dec, 9:05 am" (IST). */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "Not set";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Not set";
  return d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
}
