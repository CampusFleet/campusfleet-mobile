/// <reference types="jest" />
/// <reference types="node" />
/**
 * Boarding layers in the Staff app (platform docs/BOARDING_LAYERS.md): conductor live QR only (no poster or seat
 * sheet, 403 "not crew" message), conductor bus card check, transport manager campus QR (code, list, empty), no QR
 * button on transport admin bus cards, the retired seat QR route, and no retired door / seat QR strings in src.
 * API hooks are mocked: the platform builds the same contract in parallel.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { render, screen } from "@testing-library/react-native";
// lucide-react-native ships ESM only (not transformed by jest-expo): stub every icon.
jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, name) => (name === "__esModule" ? true : () => null) }));
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("react-native-qrcode-svg", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: (p: { value: string }) => <View testID="qr-code" accessibilityHint={p.value} /> };
});
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, useRouter: () => ({ push: jest.fn() }), Stack: { Screen: () => null } }));
/** A settled react-query result, enough for QueryState. */
function q<T>(data: T | undefined, error: unknown = null) {
  return { data, error, isError: Boolean(error), isPending: data === undefined && !error, fetchStatus: "idle", isStale: false, dataUpdatedAt: 0, refetch: jest.fn() };
}
let mockToken: ReturnType<typeof q> = q(undefined);
let mockCampusToken: ReturnType<typeof q> = q(undefined);
let mockCheckIns: ReturnType<typeof q> = q(undefined);
const trip = { id: "t1", status: "SCHEDULED", bus: { id: 7, busNumber: 37, registrationNo: "KA01", capacity: 40 }, route: null, shift: null };
jest.mock("@/features/conductor/useConductor", () => ({
  useConductor: () => ({ duty: { data: { trip, trips: [] }, error: null, isError: false, fetchStatus: "idle", isStale: false, dataUpdatedAt: 0, refetch: jest.fn() } }),
}));
jest.mock("@/features/crew/api", () => ({ useRollingToken: () => mockToken }));
jest.mock("@/features/crew/components/CrewCards", () => ({ NoTrip: () => null }));
jest.mock("@/features/transport-manager/api", () => ({ useCampusToken: () => mockCampusToken, useCampusCheckIns: () => mockCheckIns }));
const mockBuses = { buses: [{ id: 7, busNumber: 37, registrationNo: "KA01", model: "Tata", capacity: 40, status: "ACTIVE" }], routes: [] };
jest.mock("@/features/transport-admin/api", () => ({
  taKeys: { fleetPlan: ["fp"], demand: ["d"] },
  useClientState: () => ({ data: mockBuses, error: null, isError: false, fetchStatus: "idle", isStale: false, dataUpdatedAt: 0, refetch: jest.fn() }),
  useAction: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock("@/features/transport-admin/components/BusCamerasSheet", () => ({ BusCamerasSheet: () => null }));
jest.mock("@/features/transport-admin/components/BusForm", () => ({ BusForm: () => null }));
import { ApiError } from "@/api/client";
import { BusQrScreen } from "@/features/conductor/BusQrScreen";
import { BUS_CARD_CHECK_BODY, BUS_CARD_CHECK_TITLE, conductorGuide, selfBoardingWays } from "@/features/conductor/guide";
import { CampusQrScreen } from "@/features/transport-manager/screens/CampusQrScreen";
import { campusCheckInRow, checkInClock } from "@/features/transport-manager/logic";
import { GUIDE_TASKS } from "@/features/transport-manager/guide";
import { BusesScreen } from "@/features/transport-admin/screens/BusesScreen";
import { NO_LOCKS } from "@/lib/boarding-locks";
const token = (payload: string, extra: object = {}) => ({ payload: { qrPayloadString: payload, token: "abc123", stepSeconds: 2, timeBlock: 1 }, remainingInStepSec: 1, ...extra });
beforeEach(() => {
  mockToken = q(undefined);
  mockCampusToken = q(undefined);
  mockCheckIns = q(undefined);
});
describe("Conductor · Live check-in QR", () => {
  it("shows only the live code with the spec copy", async () => {
    mockToken = q(token("cf://b/7?t=1&k=abc123&s=c"));
    await render(<BusQrScreen />);
    expect(screen.getByText("Live check-in QR")).toBeTruthy();
    expect(screen.getByText("Students of Bus 37 scan this if GPS or Face ID does not work. New code every 2 s.")).toBeTruthy();
    expect(screen.getByText("Only students booked on Bus 37 today can use it.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Full screen" })).toBeTruthy();
    expect(screen.getByTestId("qr-code").props.accessibilityHint).toBe("cf://b/7?t=1&k=abc123&s=c");
    expect(screen.queryByText(/poster|seat QR|Share|print|Live screen/i)).toBeNull();
  });
  it("explains a 403: not crew of this bus today, and shows no code", async () => {
    mockToken = q(undefined, new ApiError("You are not crew of this bus today.", 403));
    await render(<BusQrScreen />);
    expect(screen.getByText("Not your bus today")).toBeTruthy();
    expect(screen.getByText(/You are not crew of Bus 37 today/)).toBeTruthy();
    expect(screen.queryByTestId("qr-code")).toBeNull();
    expect(screen.queryByRole("button", { name: "Full screen" })).toBeNull();
  });
  it("guide: live QR and bus card check are always there; no door QR wording", () => {
    const ids = conductorGuide.tasks.filter((t) => !t.when || t.when({ locks: NO_LOCKS })).map((t) => t.id);
    expect(ids).toEqual(expect.arrayContaining(["conductor-live-qr", "conductor-bus-cards"]));
    const text = JSON.stringify(conductorGuide.tasks.map((t) => [t.title, t.summary, t.steps]));
    expect(text).not.toMatch(/poster|seat QR|door QR|Bus QR/i);
    expect(BUS_CARD_CHECK_TITLE).toBe("No phone? Check bus cards");
    expect(BUS_CARD_CHECK_BODY).toBe(
      "Ask two or more students to show their bus pass together. Same colour at the same second, clock running, photo matches the face, and your bus number."
    );
  });
  it("names self-boarding methods with GPS first and the ESP32 display as the bus door screen", () => {
    expect(selfBoardingWays({ ...NO_LOCKS, gps: true, dynamicQr: true })).toBe("“Mark me on the bus” (phone GPS) or the bus door screen");
    expect(selfBoardingWays({ ...NO_LOCKS, dynamicQr: true, dynamicQrBusIds: [4] })).toBe("the bus door screen (door display buses only)");
    expect(selfBoardingWays(NO_LOCKS)).toBe("");
  });
});
describe("Transport manager · Campus check-in QR", () => {
  it("shows the rolling campus code and today's list", async () => {
    mockCampusToken = q(token("cf://c/c1?t=1&k=abc123", { campusName: "North campus" }));
    mockCheckIns = q([
      { name: "Asha Rao", studentIdCode: "S123", busNumber: "37", seatNumber: "14", at: "2027-01-28T02:11:00.000Z" },
      { name: "Ravi K", studentIdCode: "S124", busNumber: "44", seatNumber: null, at: "2027-01-28T02:15:00.000Z" },
    ]);
    await render(<CampusQrScreen />);
    expect(screen.getByText("Campus check-in QR")).toBeTruthy();
    expect(screen.getByText("North campus · New code every 2 s")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Full screen" })).toBeTruthy();
    expect(screen.getByTestId("qr-code").props.accessibilityHint).toBe("cf://c/c1?t=1&k=abc123");
    expect(screen.getByText("Checked in with this QR today (2)")).toBeTruthy();
    expect(screen.getByText("Asha Rao · S123 · Bus 37 · Seat 14 · 07:41")).toBeTruthy();
    expect(screen.getByText("Ravi K · S124 · Bus 44 · 07:45")).toBeTruthy();
  });
  it("empty state", async () => {
    mockCampusToken = q(token("cf://c/c1?t=1&k=abc123", { campusName: "North campus" }));
    mockCheckIns = q([]);
    await render(<CampusQrScreen />);
    expect(screen.getByText("Checked in with this QR today (0)")).toBeTruthy();
    expect(screen.getByText("Nobody has checked in with this QR today.")).toBeTruthy();
  });
  it("row and clock helpers; guide task", () => {
    expect(checkInClock("2027-01-28T13:05:00.000Z")).toBe("18:35");
    expect(checkInClock("bad")).toBe("");
    expect(campusCheckInRow({ name: "A", studentIdCode: null, busNumber: null, seatNumber: null, at: "x" })).toBe("A");
    expect(GUIDE_TASKS.find((t) => t.id === "campus-qr")?.screen).toBe("campus-qr");
  });
});
describe("Transport admin · Bus fleet", () => {
  it("bus cards have no QR button", async () => {
    await render(<BusesScreen />);
    expect(screen.getByText("Bus 37")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Route" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "QR" })).toBeNull();
    expect(screen.queryByText(/QR/)).toBeNull();
  });
});
// ── Retired strings (door poster, seat QR stickers, static payloads) ──────────────────────────────────────────
const SRC = join(__dirname, "..", "src");
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}
/** `poster` alone is the guide video's still image (generated data), so only door/bus posters count. */
const RETIRED = [/door poster/i, /bus poster/i, /print posters?/i, /Seat QR/i, /Print bus QR/i, /door QR/i, /\bBUS_QR\b/, /\bSEAT_QR\b/];
/**
 * A line that says the codes are retired is fine (docs, the student FAQ, and the student scanner, which recognises
 * old printed codes to answer RETIRED_CODE). Anything else is a live use of a retired code.
 */
const ALLOWED = [/retired/i, /RETIRED_CODE/];
describe("retired door / seat QR wording", () => {
  it("no file in src mentions the retired codes", () => {
    const hits: string[] = [];
    for (const f of files(SRC)) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (ALLOWED.some((a) => a.test(line))) return;
          if (RETIRED.some((r) => r.test(line))) hits.push(`${relative(SRC, f)}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(hits).toEqual([]);
  });
});
