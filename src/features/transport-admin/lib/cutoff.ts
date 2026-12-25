/**
 * Final boarding chart (booking cutoff) recommendation. Same rule as the platform's
 * GET /api/transport-admin/shifts/cutoff-advice: the longest depot → campus drive of the campus's depots
 * (a depot with no known drive time counts as 60 min), plus 10 min, rounded up to a multiple of 5.
 * Then a standby bus waiting at its depot can still reach campus after the chart locks.
 */
export const UNKNOWN_DRIVE_MIN = 60;
export const CUTOFF_MARGIN_MIN = 10;

export interface CutoffAdvice {
  recommendedMinutes: number;
  longestDriveMin: number;
}

const known = (m: number | null | undefined): m is number => typeof m === "number" && Number.isFinite(m) && m >= 0;

/** Longest drive in minutes; unknown drives (and a campus with no depots) count as 60. */
export function longestDriveMinutes(driveMins: readonly (number | null | undefined)[]): number {
  if (driveMins.length === 0) return UNKNOWN_DRIVE_MIN;
  return Math.max(...driveMins.map((m) => (known(m) ? m : UNKNOWN_DRIVE_MIN)));
}

/** max(drive, unknown = 60) + 10, rounded up to 5. */
export function recommendedCutoffMinutes(driveMins: readonly (number | null | undefined)[]): number {
  return Math.ceil((longestDriveMinutes(driveMins) + CUTOFF_MARGIN_MIN) / 5) * 5;
}

export function cutoffAdviceHint(a: CutoffAdvice): string {
  return `Recommended: at least ${a.recommendedMinutes} min (longest depot drive ${Math.round(a.longestDriveMin)} min + ${CUTOFF_MARGIN_MIN}). Then a bus waiting at its depot can still reach campus after the chart locks.`;
}

export const CUTOFF_LOW_WARNING = "Lower than recommended: a standby bus at the depot may not reach campus in time.";

/** True when the typed cutoff is a number below the recommendation. Empty input never warns. */
export function isBelowRecommended(value: string, a: CutoffAdvice | null | undefined): boolean {
  if (!a || !value.trim()) return false;
  const n = Number(value);
  return Number.isFinite(n) && n < a.recommendedMinutes;
}
