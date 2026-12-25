/**
 * Student boarding words and rules (pure; tests in __tests__/student-boarding.test.tsx). Rules and the exact copy
 * come from platform docs/BOARDING_LAYERS.md ("Screen copy"); the website uses the same strings.
 *
 * - Result of "Mark me on the bus" (POST /api/students/gps-check-in) and of a scanned check-in QR
 *   (POST /api/students/board-self-service): success → bus and seat; refusal → the message for its `code`.
 * - Messages that name a bus or a distance are built here when the values are known (bus from the response, else
 *   from boarding-options; distance from the response). Otherwise the server's own message is shown. The bus a
 *   scanned code belongs to is known only to the server (the QR holds an internal id), so WRONG_BUS uses its message.
 */

export const BOARDING_COPY = {
  gpsTitle: "Mark me on the bus",
  gpsBody: "Stand at your bus. We check your phone's location against your bus's live GPS.",
  gpsButton: "Mark me on the bus",
  gpsChecking: "Checking your location…",
  faceIdTitle: "Face ID at the door",
  faceIdBody: "Look at the camera above the door as you get on. Nothing to show or scan.",
  rfidTitle: "Tap your RFID card",
  rfidBody: "Tap your campus card on the reader at the bus door.",
  esp32Title: "Scan the bus door screen",
  esp32Body: "Scan the QR on the screen at your bus door.",
  fallbackTitle: "If that does not work",
  crewQrTitle: "Scan the conductor's QR",
  crewQrBody: "Ask your conductor to show the live QR. It works only for your own bus.",
  openScanner: "Open scanner",
  passTitle: "Show my bus pass",
  passBody: "The conductor scans it or checks it against other students' cards.",
  scanTitle: "Scan a check-in QR",
  scanHint: "Scan the live QR on the conductor's or transport manager's phone, or on the bus door screen.",
  passStaffCheck: "Staff check: same colour and clock as other students' cards right now.",
  faceIdPilotHint: "Face ID is optional at onboarding while it runs on some buses.",
} as const;

/** Refusal codes of the two student boarding endpoints (RETIRED_CODE and INVALID_CODE are also decided on the phone). */
export type BoardingCode =
  | "NO_RIDE"
  | "BUS_GPS_OFFLINE"
  | "TOO_FAR"
  | "LOW_ACCURACY"
  | "MOCK_LOCATION"
  | "LOCATION_NEEDED"
  | "WAIT"
  | "SUSPENDED"
  | "METHOD_DISABLED"
  | "WRONG_BUS"
  | "WRONG_CAMPUS"
  | "EXPIRED"
  | "INVALID_CODE"
  | "RETIRED_CODE"
  | "ESP32_OFF"
  | "REPLAY";

export interface Boarded {
  ok: true;
  busNumber: string | null;
  seatNumber: string | null;
  shiftName: string | null;
  alreadyBoarded: boolean;
  distanceM: number | null;
  method: string | null;
}

export interface BoardingRefused {
  ok: false;
  code: string | null;
  /** The server's own message (used only where the app cannot build the exact text). */
  message: string | null;
  distanceM: number | null;
  busNumber: string | null;
  /** LOCATION_NEEDED decided on the phone: false when only the phone's settings can allow location now. */
  canAskAgain?: boolean;
}

export type BoardingOutcome = Boarded | BoardingRefused;

export const refused = (code: BoardingCode, extra: Partial<BoardingRefused> = {}): BoardingRefused => ({
  ok: false,
  code,
  message: null,
  distanceM: null,
  busNumber: null,
  ...extra,
});

/** "You're on Bus 37 · Seat 14" (no seat yet: "You're on Bus 37. Your seat will show here soon."). */
export function boardedTitle(r: Pick<Boarded, "busNumber" | "seatNumber" | "alreadyBoarded">): string {
  const bus = r.busNumber ? `Bus ${r.busNumber}` : "your bus";
  if (r.alreadyBoarded) return r.seatNumber ? `You're already on ${bus} · Seat ${r.seatNumber}` : `You're already on ${bus}.`;
  return r.seatNumber ? `You're on ${bus} · Seat ${r.seatNumber}` : `You're on ${bus}. Your seat will show here soon.`;
}

const FIXED: Partial<Record<BoardingCode, string>> = {
  NO_RIDE: "No bus booked for you right now.",
  LOW_ACCURACY: "Your location is not accurate enough. Step outside or turn on precise location, then try again.",
  MOCK_LOCATION: "Turn off any fake location app, then try again.",
  LOCATION_NEEDED: "Allow location so we can check you are at your bus.",
  WAIT: "Wait a few seconds before trying again.",
  METHOD_DISABLED: "GPS check-in is switched off on your campus.",
  WRONG_CAMPUS: "This QR is for another campus.",
  EXPIRED: "This code has changed. Scan the live screen again.",
  INVALID_CODE: "This is not a CampusFleet check-in QR.",
  RETIRED_CODE: "Door posters and seat stickers are retired. Scan the conductor's live QR.",
  ESP32_OFF: "The bus door screen is switched off on your campus. Scan the conductor's QR.",
  REPLAY: "You already used this code. Wait for the next one.",
};

/**
 * The message for a refusal. `myBus` is the student's bus from boarding-options (used when the response does not
 * name the bus).
 */
export function refusalText(r: Pick<BoardingRefused, "code" | "message" | "distanceM" | "busNumber">, myBus?: string | null): string {
  const fixed = r.code ? FIXED[r.code as BoardingCode] : undefined;
  if (fixed) return fixed;
  const server = r.message?.trim() || null;
  const bus = r.busNumber || myBus || null;
  switch (r.code) {
    case "BUS_GPS_OFFLINE":
      return bus ? `Bus ${bus}'s GPS is not live right now. Scan the conductor's QR instead.` : (server ?? "Your bus's GPS is not live right now. Scan the conductor's QR instead.");
    case "TOO_FAR": {
      const m = r.distanceM != null && Number.isFinite(r.distanceM) ? Math.round(r.distanceM) : null;
      if (bus && m != null) return `You're ${m} m from Bus ${bus}. Go to your bus and try again.`;
      return server ?? (m != null ? `You're ${m} m from your bus. Go to your bus and try again.` : "You're too far from your bus. Go to your bus and try again.");
    }
    case "WRONG_BUS":
      return server ?? (myBus ? `This QR is for another bus. You're booked on Bus ${myBus}.` : "This QR is for another bus.");
    case "SUSPENDED":
      return server ?? "Your transport access is suspended. Contact the transport office.";
    default:
      return server ?? "Could not check you in. Try again.";
  }
}

/** Bus pass card line: "Bus 37 · Seat 14" (no seat: "Bus 37 · Seat not given yet"); null when no bus is booked. */
export function passBusLine(bus: { busNumber: number | string | null; seatNumber?: string | null } | null | undefined): string | null {
  if (!bus || bus.busNumber == null || String(bus.busNumber).trim() === "") return null;
  return bus.seatNumber ? `Bus ${bus.busNumber} · Seat ${bus.seatNumber}` : `Bus ${bus.busNumber} · Seat not given yet`;
}

export interface GpsCheckInBody {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  mocked?: boolean;
  source: "app";
}

/**
 * Request body from an expo-location fix (SDK 58 `LocationObject`). `accuracyM` is `coords.accuracy` (metres).
 * `mocked` is the top-level `LocationObject.mocked`: Android sets it for a mock location provider, iOS for a
 * software-simulated location; it is sent whenever the phone reports it.
 */
export function gpsCheckInBody(fix: { coords: { latitude: number; longitude: number; accuracy: number | null }; mocked?: boolean }): GpsCheckInBody {
  const accuracy = fix.coords.accuracy;
  return {
    latitude: fix.coords.latitude,
    longitude: fix.coords.longitude,
    accuracyM: typeof accuracy === "number" && Number.isFinite(accuracy) ? accuracy : null,
    ...(typeof fix.mocked === "boolean" ? { mocked: fix.mocked } : {}),
    source: "app",
  };
}

/**
 * Must Face ID be set up before onboarding can be saved? Only when boarding-options says so
 * (`faceIdRequiredAtOnboarding`: Face ID on every bus). Still loading or the request failed → required, so a
 * network error never lets a student skip a required step (the server decides again on the next load).
 */
export function faceIdRequiredFrom(options: { data?: { faceIdRequiredAtOnboarding: boolean } | undefined; isError?: boolean }): boolean {
  if (!options.data) return true;
  return options.data.faceIdRequiredAtOnboarding;
}
