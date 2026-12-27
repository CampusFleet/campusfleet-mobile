/// <reference types="jest" />
/**
 * Student boarding (platform docs/BOARDING_LAYERS.md): check-in QR parser, GPS check-in flow (expo-location →
 * POST /api/students/gps-check-in, every refusal code → its spec message), self-service QR body, "How to board"
 * method visibility from GET /api/students/boarding-options, the bus pass seat line and optional Face ID at
 * onboarding during a pilot. The API is mocked (`apiFetch`); the screens' hooks are mocked for render tests.
 */
import { render, screen, fireEvent } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Location from "expo-location";
import * as Haptics from "expo-haptics";
import { apiFetch } from "@/lib/auth";
import { parseBusQr } from "@/features/student/pass";
import { BOARDING_COPY, boardedTitle, faceIdRequiredFrom, gpsCheckInBody, passBusLine, refusalText } from "@/features/student/boarding";
import { BoardingOptionsResponse, PassTokenResponse } from "@/features/student/schemas";
// lucide-react-native ships ESM only (not transformed by jest-expo): stub every icon.
jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, name) => (name === "__esModule" ? true : () => null) }));
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});
jest.mock("@/lib/auth", () => ({ ...jest.requireActual("@/lib/auth"), apiFetch: jest.fn() }));
jest.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", fullName: "Asha Rao", role: "student" } }) }));
jest.mock("expo-location", () => ({
  Accuracy: { Balanced: 3, High: 4 },
  requestForegroundPermissionsAsync: jest.fn(),
  getForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
}));
jest.mock("expo-haptics", () => ({ notificationAsync: jest.fn(() => Promise.resolve()), NotificationFeedbackType: { Success: "success", Error: "error" } }));
jest.mock("expo-camera", () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn()] }));
jest.mock("react-native-qrcode-svg", () => () => null);
jest.mock("expo-router", () => ({ router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn() } }));
jest.mock("@/navigation/hrefs", () => ({ usePortalHref: () => (p: string) => `/portal/${p}` }));
jest.mock("@/features/shared/InterCampusInvites", () => ({ InterCampusInvites: () => null }));

const loc = Location as jest.Mocked<typeof Location>;
const fetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;
const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: () => Promise.resolve(body) }) as unknown as Response;
const fix = (over: Record<string, unknown> = {}) =>
  ({ coords: { latitude: 12.97, longitude: 77.59, accuracy: 8, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: 1, ...over }) as Location.LocationObject;

describe("check-in QR parser", () => {
  it("reads the three live code kinds and keeps the code exactly as scanned", () => {
    expect(parseBusQr("cf://b/42?t=123&k=tok")).toEqual({ ok: true, code: "cf://b/42?t=123&k=tok", kind: "door" });
    expect(parseBusQr(" cf://b/42?t=123&k=tok&s=c ")).toEqual({ ok: true, code: "cf://b/42?t=123&k=tok&s=c", kind: "crew" });
    expect(parseBusQr("cf://c/camp-1?t=9&k=abc")).toEqual({ ok: true, code: "cf://c/camp-1?t=9&k=abc", kind: "campus" });
  });
  it("refuses broken live codes, other cf:// links and the student's own pass", () => {
    for (const raw of ["cf://b/42?t=x&k=tok", "cf://b/42?t=1", "cf://x/1?t=1&k=a", "", '{"type":"DYNAMIC_PASS","studentId":"s"}', "{oops"]) {
      expect(parseBusQr(raw)).toEqual({ ok: false, reason: "INVALID_CODE" });
    }
  });
  it("marks static door posters, seat stickers, busId links and plain numbers as retired", () => {
    for (const raw of ['{"type":"BUS_QR","busId":7}', '{"type":"SEAT_QR","seatId":"A3"}', '{"busId":7}', "https://campusfleet.app/board?busId=7", "42", "bus-42"]) {
      expect(parseBusQr(raw)).toEqual({ ok: false, reason: "RETIRED_CODE" });
    }
  });
});

describe("GPS check-in flow", () => {
  // Imported after the mocks so api.ts picks up the mocked modules.
  const { gpsCheckIn, boardWithQr } = require("@/features/student/api") as typeof import("@/features/student/api");
  beforeEach(() => {
    jest.clearAllMocks();
    loc.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true, status: "granted" } as never);
    loc.getForegroundPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true, status: "granted" } as never);
    loc.getCurrentPositionAsync.mockResolvedValue(fix({ mocked: false }));
    loc.getLastKnownPositionAsync.mockResolvedValue(null);
  });

  it("asks for foreground permission, takes a High-accuracy fix and posts the contract body", async () => {
    fetchMock.mockResolvedValue(json({ success: true, busNumber: 37, seatNumber: "14", shiftName: "Morning", alreadyBoarded: false, distanceM: 42 }));
    const r = await gpsCheckIn();
    expect(loc.requestForegroundPermissionsAsync).toHaveBeenCalled();
    expect(loc.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: Location.Accuracy.High });
    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe("/api/students/gps-check-in");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ latitude: 12.97, longitude: 77.59, accuracyM: 8, mocked: false, source: "app" });
    expect(r).toEqual({ ok: true, busNumber: "37", seatNumber: "14", shiftName: "Morning", alreadyBoarded: false, distanceM: 42, method: null });
    if (r.ok) expect(boardedTitle(r)).toBe("You're on Bus 37 · Seat 14");
  });

  it("passes Android's mocked flag to the server", async () => {
    loc.getCurrentPositionAsync.mockResolvedValue(fix({ mocked: true }));
    fetchMock.mockResolvedValue(json({ success: false, code: "MOCK_LOCATION", message: "Mock" }, 403));
    const r = await gpsCheckIn();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).mocked).toBe(true);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(refusalText(r)).toBe("Turn off any fake location app, then try again.");
    // No flag from the phone → the field is left out.
    expect(gpsCheckInBody(fix())).toEqual({ latitude: 12.97, longitude: 77.59, accuracyM: 8, source: "app" });
  });

  it("refuses with LOCATION_NEEDED without calling the server when permission is denied", async () => {
    loc.requestForegroundPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false, status: "denied" } as never);
    const r = await gpsCheckIn();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ok: false, code: "LOCATION_NEEDED", canAskAgain: false });
    if (!r.ok) expect(refusalText(r)).toBe("Allow location so we can check you are at your bus.");
  });

  it("treats a phone with location switched off (no fix) as LOCATION_NEEDED", async () => {
    loc.getCurrentPositionAsync.mockRejectedValue(new Error("Location services are disabled"));
    const r = await gpsCheckIn();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ok: false, code: "LOCATION_NEEDED" });
  });

  it.each([
    ["NO_RIDE", {}, "No bus booked for you right now."],
    ["BUS_GPS_OFFLINE", { busNumber: 37 }, "Bus 37's GPS is not live right now. Scan the conductor's QR instead."],
    ["TOO_FAR", { busNumber: 37, distanceM: 419.6 }, "You're 420 m from Bus 37. Go to your bus and try again."],
    ["LOW_ACCURACY", {}, "Your location is not accurate enough. Step outside or turn on precise location, then try again."],
    ["MOCK_LOCATION", {}, "Turn off any fake location app, then try again."],
    ["LOCATION_NEEDED", {}, "Allow location so we can check you are at your bus."],
    ["WAIT", {}, "Wait a few seconds before trying again."],
    ["METHOD_DISABLED", {}, "GPS check-in is switched off on your campus."],
    ["SUSPENDED", { message: "Your transport access is suspended." }, "Your transport access is suspended."],
  ])("%s → spec message", async (code, extra, text) => {
    fetchMock.mockResolvedValue(json({ success: false, code, message: "server words", ...extra, ...(code === "SUSPENDED" ? extra : {}) }, 400));
    const r = await gpsCheckIn();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(refusalText(r)).toBe(text);
  });

  it("names the bus from boarding-options when the refusal does not", () => {
    expect(refusalText({ code: "TOO_FAR", message: null, distanceM: 120, busNumber: null }, "37")).toBe("You're 120 m from Bus 37. Go to your bus and try again.");
    expect(refusalText({ code: "BUS_GPS_OFFLINE", message: null, distanceM: null, busNumber: null }, "37")).toBe("Bus 37's GPS is not live right now. Scan the conductor's QR instead.");
  });

  it("success without a seat and an earlier check-in use the spec lines", () => {
    expect(boardedTitle({ busNumber: "37", seatNumber: null, alreadyBoarded: false })).toBe("You're on Bus 37. Your seat will show here soon.");
    expect(boardedTitle({ busNumber: "37", seatNumber: "14", alreadyBoarded: true })).toBe("You're already on Bus 37 · Seat 14");
  });

  it("offline → throws a plain error", async () => {
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));
    await expect(gpsCheckIn()).rejects.toThrow(/offline/);
  });

  it("scanned live code → board-self-service { code, latitude, longitude, accuracyM }; retired codes never reach the server", async () => {
    loc.getLastKnownPositionAsync.mockResolvedValue(fix());
    fetchMock.mockResolvedValue(json({ success: true, busNumber: "37", seatNumber: "14", shiftName: "Morning", alreadyBoarded: false, method: "CREW_ROLLING_QR" }));
    const r = await boardWithQr("cf://b/9?t=5&k=abc&s=c");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/students/board-self-service");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ code: "cf://b/9?t=5&k=abc&s=c", latitude: 12.97, longitude: 77.59, accuracyM: 8 });
    expect(r).toMatchObject({ ok: true, method: "CREW_ROLLING_QR", seatNumber: "14" });

    fetchMock.mockClear();
    const retired = await boardWithQr('{"type":"SEAT_QR","seatId":"A3"}');
    expect(fetchMock).not.toHaveBeenCalled();
    if (!retired.ok) expect(refusalText(retired)).toBe("Door posters and seat stickers are retired. Scan the conductor's live QR.");
  });

  it("scan without location permission sends the code alone", async () => {
    loc.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true, status: "undetermined" } as never);
    fetchMock.mockResolvedValue(json({ success: false, code: "EXPIRED", message: "x" }, 400));
    const r = await boardWithQr("cf://c/camp?t=5&k=abc");
    expect(loc.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ code: "cf://c/camp?t=5&k=abc" });
    if (!r.ok) expect(refusalText(r)).toBe("This code has changed. Scan the live screen again.");
  });

  it.each([
    ["WRONG_CAMPUS", "This QR is for another campus."],
    ["INVALID_CODE", "This is not a CampusFleet check-in QR."],
    ["ESP32_OFF", "The bus door screen is switched off on your campus. Scan the conductor's QR."],
    ["REPLAY", "You already used this code. Wait for the next one."],
  ])("scanner %s → spec message", (code, text) => {
    expect(refusalText({ code, message: "server words", distanceM: null, busNumber: null })).toBe(text);
  });

  it("WRONG_BUS shows the server's message (only the server knows the other bus)", () => {
    expect(refusalText({ code: "WRONG_BUS", message: "This QR is for Bus 44. You're booked on Bus 37.", distanceM: null, busNumber: null }, "37")).toBe(
      "This QR is for Bus 44. You're booked on Bus 37."
    );
  });
});

describe("bus pass seat line", () => {
  it("shows bus and seat, or that the seat is not given yet", () => {
    expect(passBusLine({ busNumber: 37, seatNumber: "14" })).toBe("Bus 37 · Seat 14");
    expect(passBusLine({ busNumber: 37, seatNumber: null })).toBe("Bus 37 · Seat not given yet");
    expect(passBusLine(null)).toBeNull();
  });
  it("reads bus.seatNumber from pass-token", () => {
    const d = PassTokenResponse.parse({
      pass: { type: "DYNAMIC_PASS", studentId: "s1", window: 1, sig: "x", refreshInMs: 60_000 },
      bus: { busNumber: 37, shiftName: "Morning", seatNumber: 14 },
    });
    expect(passBusLine(d.bus)).toBe("Bus 37 · Seat 14");
  });
});

describe("onboarding Face ID", () => {
  it("is required only when boarding-options says so; loading or a failed request keeps it required", () => {
    const pilot = BoardingOptionsResponse.parse({ success: true, bus: null, methods: { gps: true, gpsRadiusM: 100, faceIdOnMyBus: false, rfid: false, esp32: false }, faceIdRequiredAtOnboarding: false });
    expect(faceIdRequiredFrom({ data: pilot })).toBe(false);
    expect(faceIdRequiredFrom({ data: { faceIdRequiredAtOnboarding: true } })).toBe(true);
    expect(faceIdRequiredFrom({ data: undefined })).toBe(true);
    expect(faceIdRequiredFrom({ data: undefined, isError: true })).toBe(true);
    // A response without the field is treated as required.
    expect(BoardingOptionsResponse.parse({ success: true, bus: null, methods: {} }).faceIdRequiredAtOnboarding).toBe(true);
  });
  it("has the pilot hint copy from the spec", () => {
    expect(BOARDING_COPY.faceIdPilotHint).toBe("Face ID is optional at onboarding while it runs on some buses.");
  });
});

// ── Screens ───────────────────────────────────────────────────────────────
const mockState: { options: any; gps: any; token: any } = { options: null, gps: null, token: null };
const query = (data: unknown) => ({ data, isPending: false, isLoading: false, isError: false, isSuccess: true, status: "success", error: null, refetch: jest.fn(), fetchStatus: "idle", isFetching: false, dataUpdatedAt: 0 });
jest.mock("@/features/student/api", () => {
  const actual = jest.requireActual("@/features/student/api");
  return {
    ...actual,
    useBoardingOptions: () => mockState.options,
    useGpsCheckIn: () => mockState.gps,
    useBoardWithQr: () => ({ mutate: jest.fn(), isPending: false, data: undefined, error: null }),
    usePassToken: () => mockState.token,
    useStudentMe: () => query({ fullName: "Asha Rao", studentIdCode: "S-1", photoUrl: null }),
  };
});

function options(methods: Partial<{ gps: boolean; faceIdOnMyBus: boolean; rfid: boolean; esp32: boolean }>) {
  return query(
    BoardingOptionsResponse.parse({
      success: true,
      bus: { busNumber: 37, shiftName: "Morning", seatNumber: "14", departs: "07:30" },
      methods: { gps: false, gpsRadiusM: 100, faceIdOnMyBus: false, rfid: false, esp32: false, ...methods },
      faceIdRequiredAtOnboarding: false,
    })
  );
}
const idleGps = () => ({ mutate: jest.fn(), isPending: false, data: undefined, error: null });
// gcTime Infinity: no garbage-collection timers left running after the tests (Jest would not exit).
const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false }, mutations: { gcTime: Infinity } } });
const wrap = (ui: React.ReactElement) => <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
afterAll(() => client.clear());

describe("How to board", () => {
  const { PassHubScreen, PassShowScreen } = require("@/features/student/PassScreens") as typeof import("@/features/student/PassScreens");
  beforeEach(() => {
    jest.clearAllMocks();
    mockState.gps = idleGps();
  });

  it("shows GPS first with the spec copy, then only the backups when nothing else is on", async () => {
    mockState.options = options({ gps: true });
    await render(wrap(<PassHubScreen />));
    expect(screen.getAllByText("Mark me on the bus")).toHaveLength(2); // title + button
    expect(screen.getByText("Stand at your bus. We check your phone's location against your bus's live GPS.")).toBeTruthy();
    expect(screen.getByText("If that does not work")).toBeTruthy();
    expect(screen.getByText("Scan the conductor's QR")).toBeTruthy();
    expect(screen.getByText("Ask your conductor to show the live QR. It works only for your own bus.")).toBeTruthy();
    expect(screen.getByText("The conductor scans it or checks it against other students' cards.")).toBeTruthy();
    expect(screen.queryByText(BOARDING_COPY.faceIdTitle)).toBeNull();
    expect(screen.queryByText(BOARDING_COPY.rfidTitle)).toBeNull();
    expect(screen.queryByText("Scan the bus door screen")).toBeNull();
    expect(screen.queryByText(/poster|sticker|seat QR/i)).toBeNull();
  });

  it("shows Face ID, RFID and the ESP32 door screen only when boarding-options has them", async () => {
    mockState.options = options({ gps: true, faceIdOnMyBus: true, rfid: true, esp32: true });
    await render(wrap(<PassHubScreen />));
    expect(screen.getByText(BOARDING_COPY.faceIdTitle)).toBeTruthy();
    expect(screen.getByText(BOARDING_COPY.rfidTitle)).toBeTruthy();
    expect(screen.getByText("Scan the bus door screen")).toBeTruthy();
    expect(screen.getByText("Scan the QR on the screen at your bus door.")).toBeTruthy();
  });

  it("hides GPS when it is off on the campus; the backups stay", async () => {
    mockState.options = options({ gps: false, rfid: true });
    await render(wrap(<PassHubScreen />));
    expect(screen.queryByText("Stand at your bus. We check your phone's location against your bus's live GPS.")).toBeNull();
    expect(screen.getByText("Scan the conductor's QR")).toBeTruthy();
    expect(screen.getAllByText("Show my bus pass").length).toBeGreaterThan(0);
  });

  it("checking, success (with haptic) and refusal states", async () => {
    mockState.options = options({ gps: true });
    mockState.gps = { ...idleGps(), isPending: true };
    const view = await render(wrap(<PassHubScreen />));
    expect(screen.getByText("Checking your location…")).toBeTruthy();

    mockState.gps = { ...idleGps(), data: { ok: false, code: "TOO_FAR", message: null, distanceM: 420, busNumber: null } };
    await view.rerender(wrap(<PassHubScreen />));
    expect(screen.getByText("You're 420 m from Bus 37. Go to your bus and try again.")).toBeTruthy();

    const mutate = jest.fn((_v, o) => o.onSuccess({ ok: true }));
    mockState.gps = { ...idleGps(), mutate };
    await view.rerender(wrap(<PassHubScreen />));
    await fireEvent.press(screen.getAllByText("Mark me on the bus")[1]);
    expect(mutate).toHaveBeenCalled();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith("success");

    mockState.gps = { ...idleGps(), data: { ok: true, busNumber: "37", seatNumber: "14", shiftName: "Morning", alreadyBoarded: false, distanceM: 40, method: null } };
    await view.rerender(wrap(<PassHubScreen />));
    expect(screen.getByText("You're on Bus 37 · Seat 14")).toBeTruthy();
    expect(screen.getByText("Morning")).toBeTruthy();
  });

  it("bus pass shows bus and seat and the staff check line", async () => {
    const now = Date.now();
    mockState.token = {
      ...query({
        pass: { type: "DYNAMIC_PASS", studentId: "s1", window: Math.floor(now / 60_000), sig: "x", refreshInMs: 60_000 },
        colours: null,
        bus: { busNumber: 37, shiftName: "Morning", seatNumber: null },
        sentAt: now,
        receivedAt: now,
      }),
    };
    await render(wrap(<PassShowScreen />));
    expect(screen.getByText("Bus 37 · Seat not given yet")).toBeTruthy();
    expect(screen.getByText("Staff check: same colour and clock as other students' cards right now.")).toBeTruthy();
  });
});
