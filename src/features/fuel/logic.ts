/**
 * Fuel bill capture: pure rules and words (spec platform docs/FUEL_BILLS.md). No React, no network.
 * - Form checks for "Litres", "Amount (₹)", "Odometer (km)" and the note.
 * - The live "₹/L" preview, the saved line "Bill saved · ₹9,120 for 96 L (₹95.00/L)" and the location line
 *   "Next to Bus 37 · Indian Oil, Haldwani Road".
 * - Flag chips with the spec's exact words, refusal code → message, and which refusals need a new photo.
 */

/** Server limit is "JPEG ≤ 2 MB"; the app keeps under 2,000,000 bytes so either reading of MB passes. */
export const MAX_PHOTO_BYTES = 2_000_000;
/** The server refuses a capture time more than 2 min away from its own clock (STALE_PHOTO). */
export const PHOTO_VALID_MS = 2 * 60 * 1000;

export const FUEL_BILL_COPY = {
  addButton: "Add fuel bill",
  cameraTitle: "Take a photo of the fuel bill",
  takePhoto: "Take photo",
  retake: "Retake photo",
  litres: "Litres",
  amount: "Amount (₹)",
  odometer: "Odometer (km)",
  note: "Note",
  save: "Save bill",
  addAnother: "Add another bill",
  liveOnly: "Stand next to the bus and take a live photo of the bill. Your location is saved with it.",
  saveSoon: "Save within 2 minutes of taking the photo.",
  odometerFromRecorder: "From the bus recorder. Change it if the dashboard shows another number.",
  odometerNeeded: "This bus has no recorder reading. Type the dashboard odometer.",
} as const;

/** Flag code → warning chip words (spec "Screen copy", same order as the flag table). */
export const FLAG_LABELS: Record<string, string> = {
  BILL_SENSOR_MISMATCH: "Bill and sensor differ",
  OVER_TANK: "More than the tank holds",
  AWAY_FROM_PUMP: "Away from approved pumps",
  BUS_GPS_OFFLINE: "Bus GPS was offline",
  PRICE_ABOVE_LIST: "Price above the list",
  TOO_SOON: "Refuelled too soon",
  OFF_DUTY_HOURS: "Late-night refuel",
  DUPLICATE_PHOTO: "Photo used before",
  ODOMETER_BACKWARDS: "Odometer went back",
  LOW_TANK_KMPL: "Low km/L since last refuel",
};

/** Chip words for a flag; a flag this app version does not know shows as plain words of its code. */
export function flagLabel(code: string): string {
  const known = FLAG_LABELS[code];
  if (known) return known;
  const words = code.toLowerCase().replace(/_+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : code;
}

export const flagLabels = (flags: readonly string[] | null | undefined): string[] => (flags ?? []).map(flagLabel);

/**
 * A typed number: "9,120", " 96.5 " → number. Empty → null. Not a number, negative, or more than
 * `decimals` decimals → undefined (invalid).
 */
export function parseAmount(text: string, decimals = 2): number | null | undefined {
  const t = text.replace(/[,\s₹]/g, "");
  if (!t) return null;
  const re = decimals > 0 ? new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`) : /^\d+$/;
  if (!re.test(t)) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

export interface BillFormInput {
  litres: string;
  amount: string;
  odometer: string;
  note: string;
}

export interface BillFormValues {
  litres: number;
  amountRupees: number;
  odometerKm: number | null;
  note: string | null;
}

export type BillFormErrors = Partial<Record<keyof BillFormInput, string>>;

export const MAX_LITRES = 2000;
export const MAX_AMOUNT_RUPEES = 500_000;
export const MAX_ODOMETER_KM = 9_999_999;
export const MAX_NOTE = 500;

/** Checks the form. `odometerRequired` is true when the bus recorder has no odometer (bill-context odometerKm null). */
export function validateBillForm(
  input: BillFormInput,
  { odometerRequired }: { odometerRequired: boolean }
): { ok: true; values: BillFormValues } | { ok: false; errors: BillFormErrors } {
  const errors: BillFormErrors = {};
  const litres = parseAmount(input.litres, 2);
  if (litres == null) errors.litres = litres === null ? "Enter the litres on the bill." : "Enter the litres as a number, for example 96 or 96.5.";
  else if (litres <= 0) errors.litres = "Litres must be more than 0.";
  else if (litres > MAX_LITRES) errors.litres = `Litres cannot be more than ${MAX_LITRES}.`;

  const amount = parseAmount(input.amount, 2);
  if (amount == null) errors.amount = amount === null ? "Enter the amount on the bill." : "Enter the amount in rupees, for example 9120 or 9120.50.";
  else if (amount <= 0) errors.amount = "The amount must be more than ₹0.";
  else if (amount > MAX_AMOUNT_RUPEES) errors.amount = "That amount is too large for one bill. Check the number.";

  const odo = parseAmount(input.odometer, 1);
  if (odo === undefined) errors.odometer = "Enter the odometer in km, for example 48210.";
  else if (odo === null && odometerRequired) errors.odometer = "Enter the odometer reading from the dashboard.";
  else if (odo != null && odo > MAX_ODOMETER_KM) errors.odometer = "That odometer reading is too large. Check the number.";

  const note = input.note.trim();
  if (note.length > MAX_NOTE) errors.note = `Keep the note under ${MAX_NOTE} characters.`;

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, values: { litres: litres as number, amountRupees: amount as number, odometerKm: odo ?? null, note: note || null } };
}

/** "₹9,120" (whole rupees) or "₹9,120.50". */
export function rupeesText(n: number): string {
  const whole = Math.abs(n - Math.round(n)) < 0.005;
  return `₹${n.toLocaleString("en-IN", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
}

/** "96 L", "96.5 L". */
export function litresText(n: number): string {
  return `${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })} L`;
}

/** Amount ÷ litres, or null when either is missing or not positive. */
export function pricePerLitre(amountRupees: number | null | undefined, litres: number | null | undefined): number | null {
  if (amountRupees == null || litres == null || !(amountRupees > 0) || !(litres > 0)) return null;
  return amountRupees / litres;
}

/** "₹95.00/L". */
export function pricePerLitreText(p: number): string {
  return `₹${p.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/L`;
}

/** Live preview under the form while typing: "₹95.00/L", or null until both numbers are valid. */
export function pricePreview(amountText: string, litresText_: string): string | null {
  const p = pricePerLitre(parseAmount(amountText) ?? null, parseAmount(litresText_) ?? null);
  return p == null ? null : pricePerLitreText(p);
}

/** "Bill saved · ₹9,120 for 96 L (₹95.00/L)". The price per litre is the server's (computed there). */
export function savedText(v: { amountRupees: number; litres: number; pricePerL?: number | null }): string {
  const p = v.pricePerL ?? pricePerLitre(v.amountRupees, v.litres);
  return `Bill saved · ${rupeesText(v.amountRupees)} for ${litresText(v.litres)}${p != null ? ` (${pricePerLitreText(p)})` : ""}`;
}

/**
 * "Next to Bus 37 · Indian Oil, Haldwani Road" (approved pump name, else the place name). When the bus GPS was
 * offline the server could not check the distance (distanceToBusM null), so the line does not claim "Next to".
 */
export function locationLine(b: { busNumber: string | number; pumpName?: string | null; placeName?: string | null; distanceToBusM?: number | null }): string {
  const where = b.pumpName || b.placeName || null;
  const bus = b.distanceToBusM == null ? `Bus ${b.busNumber}` : `Next to Bus ${b.busNumber}`;
  return where ? `${bus} · ${where}` : bus;
}

export const REFUSAL_CODES = ["NOT_YOUR_BUS", "STALE_PHOTO", "FAR_FROM_BUS", "LOW_ACCURACY", "MOCK_LOCATION", "LOCATION_NEEDED", "BAD_IMAGE", "WAIT"] as const;
export type RefusalCode = (typeof REFUSAL_CODES)[number];

const REFUSAL_TEXT: Record<RefusalCode, string> = {
  NOT_YOUR_BUS: "This is not your bus today. You can add a bill only for the bus you drive today.",
  STALE_PHOTO: "The photo is too old. Take the photo again and save within 2 minutes.",
  FAR_FROM_BUS: "You're too far from the bus. Take the bill photo next to the bus.",
  LOW_ACCURACY: "Your location is not exact enough. Step into the open and take the photo again.",
  MOCK_LOCATION: "A fake location app is on. Turn it off and take the photo again.",
  LOCATION_NEEDED: "Allow location for CampusFleet Staff and turn on location, then take the photo again.",
  BAD_IMAGE: "The photo could not be read. Take it again.",
  WAIT: "A bill was just saved. Wait a moment, then try again.",
};

/**
 * Message for a refusal. FAR_FROM_BUS keeps the server's own words ("You're 1.2 km from Bus 37. …") because only
 * the server knows the distance; the others use the app's words. Unknown codes show the server message.
 */
export function refusalText(code: string | null | undefined, serverMessage?: string | null): string {
  if (code === "FAR_FROM_BUS" && serverMessage) return serverMessage;
  if (code && code in REFUSAL_TEXT) return REFUSAL_TEXT[code as RefusalCode];
  return serverMessage || "Could not save the bill. Try again.";
}

/** Refusals tied to the photo or the place it was taken: the fix is a new photo, not editing the form. */
export function needsRetake(code: string | null | undefined): boolean {
  return code === "STALE_PHOTO" || code === "FAR_FROM_BUS" || code === "LOW_ACCURACY" || code === "MOCK_LOCATION" || code === "LOCATION_NEEDED" || code === "BAD_IMAGE";
}

/** Bytes of the JPEG behind a base64 string (no data: prefix). */
export function base64Bytes(b64: string): number {
  const clean = b64.replace(/\s/g, "");
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - pad;
}

/** JPEG quality steps tried in turn until the photo fits MAX_PHOTO_BYTES. */
export const PHOTO_QUALITIES = [0.6, 0.4, 0.25] as const;

export interface CaptureFix {
  latitude: number;
  longitude: number;
  accuracyM: number;
  mocked?: boolean;
}

export interface CapturedBill {
  base64: string;
  uri: string;
  capturedAt: string;
  fix: CaptureFix;
}

export interface FuelBillBody {
  busId: number | string;
  image: string;
  capturedAt: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  mocked?: boolean;
  source: "app";
  litres: number;
  amountRupees: number;
  odometerKm?: number;
  note?: string;
}

/** POST /api/fuel/bills body (contract in FUEL_BILLS.md). Optional fields are left out when empty. */
export function fuelBillBody(busId: number | string, photo: CapturedBill, v: BillFormValues): FuelBillBody {
  return {
    busId,
    image: photo.base64,
    capturedAt: photo.capturedAt,
    latitude: photo.fix.latitude,
    longitude: photo.fix.longitude,
    accuracyM: photo.fix.accuracyM,
    ...(typeof photo.fix.mocked === "boolean" ? { mocked: photo.fix.mocked } : {}),
    source: "app",
    litres: v.litres,
    amountRupees: v.amountRupees,
    ...(v.odometerKm != null ? { odometerKm: v.odometerKm } : {}),
    ...(v.note ? { note: v.note } : {}),
  };
}

/** True when the photo is older than the server accepts (checked before sending, so the driver retakes at once). */
export function photoTooOld(capturedAt: string, now = Date.now()): boolean {
  const t = Date.parse(capturedAt);
  return !Number.isFinite(t) || now - t > PHOTO_VALID_MS;
}
