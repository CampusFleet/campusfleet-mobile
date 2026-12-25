/**
 * Boarding methods in plain words, from transport_settings.validation_locks (web: lib/attendance/policy.tsx
 * `boardingWays`, same wording; rules in src/lib/boarding-locks.ts). Never hard-code how a student boards;
 * always build it from the campus's locks.
 */
import { boardingWays as waysFor, joinWays, type LocksInput, type ValidationLocks } from "@/lib/boarding-locks";

/**
 * A lock set as screens hold it: the full normalised one, or an older copy with only the first three switches.
 * Missing `gps` counts as on and missing `faceIdBusIds` as "every bus"; read them with `normalizeLocks`.
 */
export type BoardingLocks = Pick<ValidationLocks, "faceId" | "rfid" | "dynamicQr"> & LocksInput;

/** One phrase per switched-on method, e.g. "tap “Mark me on the bus” at your bus", "scan the bus door screen". */
export function boardingWays(locks: BoardingLocks): string[] {
  return waysFor(locks);
}

export { joinWays };
