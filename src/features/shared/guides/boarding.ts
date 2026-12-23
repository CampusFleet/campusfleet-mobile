/**
 * Boarding methods in plain words, from transport_settings.validation_locks (web: lib/attendance/policy.tsx).
 * Never hard-code how a student boards; always build it from the campus's locks.
 */
export interface BoardingLocks {
  faceId: boolean;
  dynamicQr?: boolean;
  rfid: boolean;
  staticQr: boolean;
}

export function boardingWays(locks: BoardingLocks): string[] {
  const ways: string[] = [];
  if (locks.faceId) ways.push("look at the door camera");
  if (locks.staticQr) ways.push("scan the bus QR");
  if (locks.rfid) ways.push("tap your RFID card");
  return ways;
}

/** "a", "a or b", "a, b or c". */
export function joinWays(ways: string[]): string {
  if (ways.length <= 1) return ways[0] || "";
  return `${ways.slice(0, -1).join(", ")} or ${ways[ways.length - 1]}`;
}
