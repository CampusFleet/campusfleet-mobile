/**
 * One live bill capture: the capture time is the shutter press, the phone's location is read at the same moment
 * (in parallel with the photo), and the JPEG is retaken at a lower quality until it fits MAX_PHOTO_BYTES.
 * The camera and location are passed in, so this runs in tests without native modules.
 */
import { base64Bytes, MAX_PHOTO_BYTES, PHOTO_QUALITIES, type CapturedBill } from "./logic";
import type { LocationOutcome } from "./api";

export type CaptureOutcome =
  | { ok: true; photo: CapturedBill }
  | { ok: false; reason: "NO_PHOTO" | "TOO_LARGE" }
  | { ok: false; reason: "LOCATION_NEEDED"; canAskAgain: boolean };

export async function captureBill(
  take: (quality: number) => Promise<{ uri: string; base64?: string | null } | null | undefined>,
  getFix: () => Promise<LocationOutcome>,
  now: () => Date = () => new Date()
): Promise<CaptureOutcome> {
  const capturedAt = now().toISOString();
  const fixP = getFix().catch((): LocationOutcome => ({ ok: false, canAskAgain: true }));
  let shot: { uri: string; base64: string } | null = null;
  try {
    for (const q of PHOTO_QUALITIES) {
      const p = await take(q);
      if (!p?.base64) throw new Error("No picture");
      if (base64Bytes(p.base64) <= MAX_PHOTO_BYTES) {
        shot = { uri: p.uri, base64: p.base64 };
        break;
      }
    }
  } catch {
    await fixP;
    return { ok: false, reason: "NO_PHOTO" };
  }
  const fix = await fixP;
  if (!shot) return { ok: false, reason: "TOO_LARGE" };
  if (!fix.ok) return { ok: false, reason: "LOCATION_NEEDED", canAskAgain: fix.canAskAgain };
  return { ok: true, photo: { ...shot, capturedAt, fix: fix.fix } };
}

export const CAPTURE_ERROR_TEXT = {
  NO_PHOTO: "Could not take the photo. Try again.",
  TOO_LARGE: "The photo is too large. Hold the phone closer to the bill and try again.",
} as const;
