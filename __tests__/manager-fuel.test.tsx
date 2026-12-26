/// <reference types="jest" />
/**
 * Transport manager fuel bills (platform docs/FUEL_BILLS.md): /transport-manager/fuel lists the campus bills read only
 * from GET /api/transport-manager/fuel/bills (no Reviewed badge, photo via the manager photo route), `?bill=<id>`
 * puts that bill first with its photo open, /transport-manager/fuel-bill has the campus bus picker, the hub has a
 * "Fuel bills" tile, the guide has the tasks and the push link /transport-manager/fuel?bill=<id> stays in the portal.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { apiFetch } from "@/lib/auth";
import { appHref } from "@/navigation/hrefs";
import { pushTargetUrl } from "@/lib/push-targets";
import { GUIDE_TASKS } from "@/features/transport-manager/guide";

jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, name) => (name === "__esModule" ? true : () => null) }));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});
jest.mock("@/lib/auth", () => ({
  ...jest.requireActual("@/lib/auth"),
  apiFetch: jest.fn(),
  loadStoredSession: jest.fn(() => Promise.resolve({ accessToken: "tok" })),
}));
jest.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", role: "transport_manager" } }) }));
const mockParams = { current: {} as Record<string, string> };
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...a: unknown[]) => mockPush(...a) }, useLocalSearchParams: () => mockParams.current, useIsFocused: () => true }));
jest.mock("expo-location", () => ({ Accuracy: { Balanced: 3, High: 4 }, requestForegroundPermissionsAsync: jest.fn(), getCurrentPositionAsync: jest.fn() }));
jest.mock("expo-camera", () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn()] }));

const fetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;
const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: () => Promise.resolve(body) }) as unknown as Response;

const bill = (id: string, busNumber: number, extra: Record<string, unknown> = {}) => ({
  id,
  busNumber,
  at: "2027-01-20T05:00:00.000Z",
  placeName: "Haldwani Road",
  pumpName: null,
  latitude: 29.39,
  longitude: 79.45,
  litres: 96,
  amountRupees: 9120,
  pricePerL: 95,
  flags: [],
  reviewed: false,
  capturedBy: { name: "Ravi", role: "driver" },
  ...extra,
});
const bills = { items: [bill("b1", 37, { reviewed: true }), bill("b2", 41, { flags: ["AWAY_FROM_PUMP"] })] };
const context = { success: true, bus: { id: 7, busNumber: 37, fuelType: "DIESEL", tankCapacityL: 200 }, odometerKm: 48210, listPricePerL: null, pumps: [] };
const directory = {
  migrationReady: true,
  buses: [
    { id: 9, busNumber: 41, registrationNo: "UK04 AB 41", status: "ACTIVE", mdvr: { configured: false } },
    { id: 7, busNumber: 37, registrationNo: "UK04 AB 37", status: "ACTIVE", mdvr: { configured: false } },
    { id: 3, busNumber: 3, registrationNo: "old", status: "RETIRED", mdvr: { configured: false } },
  ],
};

function serve() {
  fetchMock.mockImplementation((path: string) => {
    const p = String(path);
    if (p.startsWith("/api/transport-manager/fuel/bills")) return Promise.resolve(json(bills));
    if (p.startsWith("/api/transport-manager/buses")) return Promise.resolve(json(directory));
    if (p.startsWith("/api/fuel/bill-context")) return Promise.resolve(json(context));
    return Promise.resolve(json({ success: false, error: "not mocked" }, 404));
  });
}

const wrap = (ui: React.ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
};

beforeEach(() => {
  jest.clearAllMocks();
  mockParams.current = {};
  serve();
});

describe("/transport-manager/fuel", () => {
  const { ManagerFuelScreen, ManagerFuelBillScreen } = require("@/features/transport-manager/screens/FuelScreens") as typeof import("@/features/transport-manager/screens/FuelScreens");

  it("lists the campus bills read only from the manager endpoint, with photos on request", async () => {
    await wrap(<ManagerFuelScreen />);
    expect(await screen.findByText("Bus 37")).toBeTruthy();
    expect(screen.getByText("Bus 41")).toBeTruthy();
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/transport-manager/fuel/bills");
    expect(fetchMock.mock.calls.some((c) => String(c[0]).startsWith("/api/transport-admin/"))).toBe(false);
    // No review for managers.
    expect(screen.queryByText("Reviewed")).toBeNull();
    expect(screen.queryByText("To review")).toBeNull();
    expect(screen.getByText("Away from approved pumps")).toBeTruthy();
    expect(screen.queryByLabelText("Fuel bill photo")).toBeNull();
    await fireEvent.press(screen.getAllByText("Show bill photo")[0]);
    const img = await screen.findByLabelText("Fuel bill photo");
    expect(img.props.source.uri).toMatch(/\/api\/transport-manager\/fuel\/bills\/b1\/photo$/);
    expect(img.props.source.headers).toEqual({ Authorization: "Bearer tok" });
    await fireEvent.press(screen.getByText("Add fuel bill"));
    expect(mockPush).toHaveBeenCalledWith("/transport-manager/fuel-bill");
  });

  it("?bill=<id> puts that bill first, highlighted, with its photo open", async () => {
    mockParams.current = { bill: "b2" };
    await wrap(<ManagerFuelScreen />);
    await screen.findByText("From the alert");
    const buses = screen.getAllByText(/^Bus \d+$/).map((n) => n.props.children);
    expect(buses).toEqual(["Bus 41", "Bus 37"]);
    const img = await screen.findByLabelText("Fuel bill photo");
    expect(img.props.source.uri).toMatch(/\/bills\/b2\/photo$/);
    expect(screen.getByText("Hide bill photo")).toBeTruthy();
  });

  it("says so when the bill from the alert is not in the list", async () => {
    mockParams.current = { bill: "gone" };
    await wrap(<ManagerFuelScreen />);
    expect(await screen.findByText(/That fuel bill is not in this list/)).toBeTruthy();
  });

  it("fuel-bill: picks a campus bus (retired hidden), then opens the capture", async () => {
    await wrap(<ManagerFuelBillScreen />);
    expect(await screen.findByText("Choose a bus")).toBeTruthy();
    expect(screen.queryByText("Take a photo of the fuel bill")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Bus: Choose a bus"));
    expect(screen.queryByText("Bus 3")).toBeNull();
    await fireEvent.press(await screen.findByText("Bus 37"));
    await waitFor(() => expect(screen.getByText("Take a photo of the fuel bill")).toBeTruthy());
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toContain("/api/fuel/bill-context?busId=7");
  });
});

describe("manager hub, guide and push link", () => {
  it("has the Fuel bills tile", async () => {
    const { HubScreen } = require("@/features/transport-manager/screens/HubScreen") as typeof import("@/features/transport-manager/screens/HubScreen");
    await wrap(<HubScreen />);
    expect(screen.getByText("See refuels with photo and place, and add a bill for any bus.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Fuel bills"));
    expect(mockPush).toHaveBeenCalledWith("/transport-manager/fuel");
  });

  it("has guide tasks pointing at the fuel screens", () => {
    expect(GUIDE_TASKS.find((t) => t.id === "fuel-add-bill")?.screen).toBe("fuel-bill");
    expect(GUIDE_TASKS.find((t) => t.id === "fuel-refuels")?.screen).toBe("fuel");
  });

  it("opens /transport-manager/fuel?bill=<id> from a push", () => {
    const url = pushTargetUrl({ url: "/transport-manager/fuel?bill=b2" });
    expect(appHref(url, "transport_manager")).toBe("/transport-manager/fuel?bill=b2");
    expect(appHref("https://campusfleet.in/transport-manager/fuel?bill=b2", "transport_manager")).toBe("/transport-manager/fuel?bill=b2");
  });
});
