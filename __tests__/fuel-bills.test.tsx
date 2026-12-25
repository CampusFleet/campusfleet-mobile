/// <reference types="jest" />
/// <reference types="node" />
/**
 * Fuel bill capture (platform docs/FUEL_BILLS.md): form checks, ₹/L preview, flag chip words, refusal code →
 * message, the POST body and `code` kept through apiFetch, the live capture (camera + location mocked, JPEG size
 * steps, no gallery), the driver screen without a bus picker, the transport admin bus picker and the saved view.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Location from "expo-location";
import { apiFetch } from "@/lib/auth";
import {
  base64Bytes,
  FLAG_LABELS,
  flagLabel,
  fuelBillBody,
  locationLine,
  MAX_PHOTO_BYTES,
  needsRetake,
  parseAmount,
  photoTooOld,
  pricePreview,
  refusalText,
  rupeesText,
  savedText,
  validateBillForm,
} from "@/features/fuel/logic";
import { captureBill } from "@/features/fuel/capture";
import { BillContextSchema, FuelBillsResponse } from "@/features/fuel/schemas";

jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, name) => (name === "__esModule" ? true : () => null) }));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});
jest.mock("@/lib/auth", () => ({ ...jest.requireActual("@/lib/auth"), apiFetch: jest.fn() }));
jest.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", role: "driver" } }) }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, useLocalSearchParams: () => ({}) }));
jest.mock("expo-location", () => ({
  Accuracy: { Balanced: 3, High: 4 },
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

const mockTake = jest.fn();
jest.mock("expo-camera", () => {
  const React = require("react");
  const { View } = require("react-native");
  const CameraView = React.forwardRef(function CameraView(props: any, ref: any) {
    React.useImperativeHandle(ref, () => ({ takePictureAsync: (o: unknown) => mockTake(o), getAvailablePictureSizesAsync: () => Promise.resolve(["640x480", "1920x1080", "4000x3000"]) }));
    React.useEffect(() => {
      props.onCameraReady?.();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return React.createElement(View, { testID: "camera", accessibilityLabel: `camera ${props.facing}` });
  });
  return { CameraView, useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn()] };
});

const mockDuty = { current: null as any };
jest.mock("@/features/crew/api", () => ({ useDuty: () => mockDuty.current }));
const mockClientState = { current: null as any };
jest.mock("@/features/transport-admin/api", () => ({ useClientState: () => mockClientState.current }));

const loc = Location as jest.Mocked<typeof Location>;
const fetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;
const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: () => Promise.resolve(body) }) as unknown as Response;
const SMALL_JPEG = "A".repeat(4000);
const fix = { coords: { latitude: 29.39, longitude: 79.45, accuracy: 7.6, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: 1, mocked: false };
const context = {
  success: true,
  bus: { id: 7, busNumber: 37, fuelType: "DIESEL", tankCapacityL: 200 },
  odometerKm: 48210,
  listPricePerL: 92.5,
  pumps: [{ id: "p1", name: "Indian Oil, Haldwani Road", latitude: 29.39, longitude: 79.45, radiusM: 150 }],
};
const savedBill = {
  success: true,
  bill: { id: "b1", busNumber: 37, placeName: "Haldwani Road", pumpName: "Indian Oil, Haldwani Road", distanceToBusM: 12, pricePerL: 95, kmSinceLast: 410, kmplSinceLast: 4.3, flags: ["AWAY_FROM_PUMP", "OFF_DUTY_HOURS"] },
};

describe("fuel bill form and words", () => {
  it("validates litres, amount, odometer and note", () => {
    expect(validateBillForm({ litres: "96", amount: "9,120", odometer: "48210", note: " full tank " }, { odometerRequired: false })).toEqual({
      ok: true,
      values: { litres: 96, amountRupees: 9120, odometerKm: 48210, note: "full tank" },
    });
    const bad = validateBillForm({ litres: "0", amount: "", odometer: "", note: "x".repeat(501) }, { odometerRequired: true });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.litres).toBe("Litres must be more than 0.");
      expect(bad.errors.amount).toBe("Enter the amount on the bill.");
      expect(bad.errors.odometer).toBe("Enter the odometer reading from the dashboard.");
      expect(bad.errors.note).toMatch(/under 500/);
    }
    // Odometer optional when the recorder knows it; a typed one must still be a number.
    expect(validateBillForm({ litres: "50.5", amount: "4700", odometer: "", note: "" }, { odometerRequired: false })).toMatchObject({ ok: true, values: { odometerKm: null, note: null } });
    expect(validateBillForm({ litres: "abc", amount: "1.234", odometer: "12x", note: "" }, { odometerRequired: false })).toMatchObject({ ok: false });
    expect(parseAmount("₹ 9,120.50")).toBe(9120.5);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("-5")).toBeUndefined();
  });

  it("shows the live ₹/L preview and the saved line", () => {
    expect(pricePreview("9120", "96")).toBe("₹95.00/L");
    expect(pricePreview("9120", "")).toBeNull();
    expect(pricePreview("9120", "0")).toBeNull();
    expect(savedText({ amountRupees: 9120, litres: 96, pricePerL: 95 })).toBe("Bill saved · ₹9,120 for 96 L (₹95.00/L)");
    expect(savedText({ amountRupees: 4700.5, litres: 50.5 })).toBe("Bill saved · ₹4,700.50 for 50.5 L (₹93.08/L)");
    expect(rupeesText(100000)).toBe("₹1,00,000");
  });

  it("uses the spec's words for every flag", () => {
    expect(FLAG_LABELS).toEqual({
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
    });
    expect(flagLabel("NEW_RULE")).toBe("New rule");
  });

  it("maps every refusal code to a message and marks photo refusals for a retake", () => {
    for (const c of ["NOT_YOUR_BUS", "STALE_PHOTO", "FAR_FROM_BUS", "LOW_ACCURACY", "MOCK_LOCATION", "LOCATION_NEEDED", "BAD_IMAGE", "WAIT"]) {
      expect(refusalText(c)).toBeTruthy();
      expect(refusalText(c)).not.toBe("Could not save the bill. Try again.");
    }
    expect(refusalText("FAR_FROM_BUS", "You're 1.2 km from Bus 37. Take the bill photo next to the bus.")).toBe("You're 1.2 km from Bus 37. Take the bill photo next to the bus.");
    expect(refusalText("STALE_PHOTO", "server words")).toBe("The photo is too old. Take the photo again and save within 2 minutes.");
    expect(refusalText("SOMETHING_NEW", "Server says no")).toBe("Server says no");
    expect(refusalText(null, null)).toBe("Could not save the bill. Try again.");
    expect(needsRetake("STALE_PHOTO")).toBe(true);
    expect(needsRetake("FAR_FROM_BUS")).toBe(true);
    expect(needsRetake("WAIT")).toBe(false);
    expect(needsRetake("NOT_YOUR_BUS")).toBe(false);
  });

  it("builds the location line and the POST body", () => {
    expect(locationLine({ busNumber: 37, pumpName: "Indian Oil, Haldwani Road", placeName: "Haldwani", distanceToBusM: 20 })).toBe("Next to Bus 37 · Indian Oil, Haldwani Road");
    expect(locationLine({ busNumber: 37, pumpName: null, placeName: "Kathgodam", distanceToBusM: null })).toBe("Bus 37 · Kathgodam");
    const photo = { base64: "abc", uri: "file:///x.jpg", capturedAt: "2027-01-20T05:00:00.000Z", fix: { latitude: 1, longitude: 2, accuracyM: 8, mocked: false } };
    expect(fuelBillBody(7, photo, { litres: 96, amountRupees: 9120, odometerKm: null, note: null })).toEqual({
      busId: 7, image: "abc", capturedAt: "2027-01-20T05:00:00.000Z", latitude: 1, longitude: 2, accuracyM: 8, mocked: false, source: "app", litres: 96, amountRupees: 9120,
    });
    expect(photoTooOld("2027-01-20T05:00:00.000Z", Date.parse("2027-01-20T05:01:59.000Z"))).toBe(false);
    expect(photoTooOld("2027-01-20T05:00:00.000Z", Date.parse("2027-01-20T05:02:01.000Z"))).toBe(true);
  });

  it("parses the API replies", () => {
    expect(BillContextSchema.parse({ ...context, pumps: undefined, odometerKm: null })).toMatchObject({ odometerKm: null, pumps: [] });
    const list = FuelBillsResponse.parse({ items: [{ id: "b1", busNumber: 37, at: "2027-01-20T05:00:00.000Z", litres: 96, amountRupees: 9120, flags: null }] });
    expect(list.items[0]).toMatchObject({ flags: [], pumpName: null, reviewed: false, capturedBy: null });
  });
});

describe("live capture", () => {
  const okFix = () => Promise.resolve({ ok: true as const, fix: { latitude: 1, longitude: 2, accuracyM: 8, mocked: false } });
  const now = () => new Date("2027-01-20T05:00:00.000Z");

  it("takes the capture time at the shutter and steps the JPEG quality down until ≤ 2 MB", async () => {
    const big = "A".repeat(Math.ceil(((MAX_PHOTO_BYTES + 10) * 4) / 3));
    const take = jest.fn().mockResolvedValueOnce({ uri: "u1", base64: big }).mockResolvedValueOnce({ uri: "u2", base64: SMALL_JPEG });
    const r = await captureBill(take, okFix, now);
    expect(take.mock.calls.map((c) => c[0])).toEqual([0.6, 0.4]);
    expect(r).toEqual({ ok: true, photo: { uri: "u2", base64: SMALL_JPEG, capturedAt: "2027-01-20T05:00:00.000Z", fix: { latitude: 1, longitude: 2, accuracyM: 8, mocked: false } } });
    expect(base64Bytes(SMALL_JPEG)).toBe(3000);
  });

  it("refuses a photo that never fits, and a capture without location", async () => {
    const big = "A".repeat(Math.ceil(((MAX_PHOTO_BYTES + 10) * 4) / 3));
    expect(await captureBill(() => Promise.resolve({ uri: "u", base64: big }), okFix, now)).toEqual({ ok: false, reason: "TOO_LARGE" });
    expect(await captureBill(() => Promise.resolve({ uri: "u", base64: SMALL_JPEG }), () => Promise.resolve({ ok: false, canAskAgain: false }), now)).toEqual({
      ok: false,
      reason: "LOCATION_NEEDED",
      canAskAgain: false,
    });
    expect(await captureBill(() => Promise.reject(new Error("camera")), okFix, now)).toEqual({ ok: false, reason: "NO_PHOTO" });
  });

  it("has no gallery or file picker anywhere in the fuel feature", () => {
    const dir = join(__dirname, "..", "src", "features", "fuel");
    for (const f of readdirSync(dir)) {
      const src = readFileSync(join(dir, f), "utf8");
      expect(src).not.toMatch(/expo-image-picker|launchImageLibrary|expo-document-picker/);
    }
  });
});

describe("Add fuel bill screen", () => {
  const { DriverFuelBillScreen, AdminFuelBillScreen } = require("@/features/fuel/FuelBillScreen") as typeof import("@/features/fuel/FuelBillScreen");
  const wrap = (ui: React.ReactElement) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  };
  const dutyWith = (bus: { id: number; busNumber: number } | null) => ({
    data: { me: {}, trip: bus ? { id: "t1", bus } : null, trips: bus ? [{ id: "t1", bus }] : [], manifest: [] },
    isError: false,
    fetchStatus: "idle",
    isStale: false,
    refetch: jest.fn(),
  });
  const respond = (post: () => Response) =>
    fetchMock.mockImplementation((path: string) => Promise.resolve(String(path).startsWith("/api/fuel/bill-context") ? json(context) : post()));

  beforeEach(() => {
    jest.clearAllMocks();
    loc.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true, status: "granted" } as never);
    loc.getCurrentPositionAsync.mockResolvedValue(fix as never);
    mockTake.mockResolvedValue({ uri: "file:///bill.jpg", base64: SMALL_JPEG, width: 1920, height: 1080 });
    mockDuty.current = dutyWith({ id: 7, busNumber: 37 });
  });

  async function captureAndFill() {
    await fireEvent.press(await screen.findByText("Take a photo of the fuel bill"));
    await screen.findByLabelText("camera back");
    await fireEvent.press(screen.getByText("Take photo"));
    await screen.findByText("Save bill");
    await fireEvent.changeText(screen.getByLabelText("Litres"), "96");
    await fireEvent.changeText(screen.getByLabelText("Amount (₹)"), "9120");
  }

  it("driver: today's bus only, no picker; captures live with location and saves", async () => {
    respond(() => json(savedBill));
    await wrap(<DriverFuelBillScreen />);
    expect(await screen.findByText("Bus 37")).toBeTruthy();
    expect(screen.queryByText("Choose a bus")).toBeNull();
    expect(screen.queryByLabelText(/^Bus:/)).toBeNull();
    await captureAndFill();
    expect(mockTake).toHaveBeenCalledWith({ quality: 0.6, base64: true, shutterSound: false });
    expect(loc.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: Location.Accuracy.High });
    expect(screen.getByText("₹95.00/L")).toBeTruthy();
    expect(screen.getByLabelText("Odometer (km)").props.value).toBe("48210");
    await fireEvent.press(screen.getByText("Save bill"));
    expect(await screen.findByText("Bill saved · ₹9,120 for 96 L (₹95.00/L)")).toBeTruthy();
    expect(screen.getByText("Next to Bus 37 · Indian Oil, Haldwani Road")).toBeTruthy();
    expect(screen.getByText("Away from approved pumps")).toBeTruthy();
    expect(screen.getByText("Late-night refuel")).toBeTruthy();
    const post = fetchMock.mock.calls.find((c) => c[0] === "/api/fuel/bills")!;
    expect(post[1]?.method).toBe("POST");
    const body = JSON.parse(String(post[1]?.body));
    expect(body).toMatchObject({ busId: 7, image: SMALL_JPEG, latitude: 29.39, longitude: 79.45, accuracyM: 8, mocked: false, source: "app", litres: 96, amountRupees: 9120, odometerKm: 48210 });
    expect(Number.isFinite(Date.parse(body.capturedAt))).toBe(true);
  });

  it("driver: FAR_FROM_BUS shows the server message and offers a retake", async () => {
    respond(() => json({ success: false, code: "FAR_FROM_BUS", message: "You're 1.2 km from Bus 37. Take the bill photo next to the bus." }, 403));
    await wrap(<DriverFuelBillScreen />);
    await captureAndFill();
    await fireEvent.press(screen.getByText("Save bill"));
    expect(await screen.findByText("You're 1.2 km from Bus 37. Take the bill photo next to the bus.")).toBeTruthy();
    expect(screen.getAllByText("Retake photo").length).toBe(2);
  });

  it("driver without a bus today sees no capture", async () => {
    mockDuty.current = dutyWith(null);
    await wrap(<DriverFuelBillScreen />);
    expect(await screen.findByText("No bus today")).toBeTruthy();
    expect(screen.queryByText("Take a photo of the fuel bill")).toBeNull();
  });

  it("transport admin: picks a campus bus first", async () => {
    respond(() => json(savedBill));
    mockClientState.current = {
      data: { buses: [{ id: 9, busNumber: 41, registrationNo: "UK04 AB 41", status: "ACTIVE" }, { id: 7, busNumber: 37, registrationNo: "UK04 AB 37", status: "ACTIVE" }, { id: 3, busNumber: 3, registrationNo: "old", status: "RETIRED" }] },
      isError: false,
      fetchStatus: "idle",
      isStale: false,
      refetch: jest.fn(),
    };
    await wrap(<AdminFuelBillScreen />);
    expect(screen.getByText("Choose a bus")).toBeTruthy();
    expect(screen.queryByText("Take a photo of the fuel bill")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Bus: Choose a bus"));
    expect(screen.queryByText("Bus 3")).toBeNull();
    await fireEvent.press(await screen.findByText("Bus 37"));
    await waitFor(() => expect(screen.getByText("Take a photo of the fuel bill")).toBeTruthy());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/fuel/bill-context?busId=7");
  });
});
