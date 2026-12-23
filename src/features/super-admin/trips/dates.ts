/** Date helpers for inter-campus trips, ported from platform/src/lib/super-admin/inter-campus-allocator.ts. */

export const MAX_INTER_CAMPUS_SPAN_DAYS = 30;

export function addDaysToDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffDays(fromDate: string, toDate: string): number {
  const [y1, m1, d1] = fromDate.split("-").map(Number);
  const [y2, m2, d2] = toDate.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** Same day or overnight: keep the bus and crew; longer trips free them for the daily routes. */
export function defaultKeepBusBetweenDays(tripDate: string, returnDate: string | null | undefined): boolean {
  if (!returnDate) return true;
  return diffDays(tripDate, returnDate) <= 1;
}
