/**
 * Boarding checks for the transport admin screens. All rules and wording live in src/lib/boarding-locks.ts (same as
 * the web's lib/attendance/locks.ts and policy.tsx `boardingWays`); this file only adapts them for null locks.
 */
import { boardingMethodNames, boardingWays, joinWays, type LocksInput } from "@/lib/boarding-locks";

/** Boarding checks that are on, in staff words (always-on backups are not checks). */
export function boardingCheckNames(locks: LocksInput | null | undefined): string[] {
  return locks ? boardingMethodNames(locks) : [];
}

export { boardingWays, joinWays };
