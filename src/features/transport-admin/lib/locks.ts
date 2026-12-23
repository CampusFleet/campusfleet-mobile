import type { ValidationLocks } from "../types";

/** Boarding checks that are on, in staff words. The rotating QR pass is a permanent backup, not a check. */
export function boardingCheckNames(locks: ValidationLocks | null | undefined): string[] {
  if (!locks) return [];
  return [locks.faceId && "Face ID", locks.staticQr && "Bus QR", locks.rfid && "RFID card"].filter(Boolean) as string[];
}

/** "a", "a or b", "a, b or c". */
export function joinWays(ways: string[]): string {
  if (ways.length <= 1) return ways[0] || "";
  return `${ways.slice(0, -1).join(", ")} or ${ways[ways.length - 1]}`;
}

/** The student-facing wording (web boardingWays). */
export function boardingWays(locks: ValidationLocks): string[] {
  const ways: string[] = [];
  if (locks.faceId) ways.push("look at the door camera");
  if (locks.staticQr) ways.push("scan the bus QR");
  if (locks.rfid) ways.push("tap your RFID card");
  return ways;
}
