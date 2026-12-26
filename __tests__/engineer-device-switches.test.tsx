/// <reference types="jest" />
/**
 * Engineer bus devices (platform docs/DEVICE_SETUP_SPLIT.md): Bus door displays and RFID readers are status plus an
 * on/off switch per bus and for all buses (PATCH /api/engineer/devices/switch). A bus without an installed device has
 * its switch disabled. RFID cards show "Linked by student". No setup from the engineer's screens.
 */
import type { ReactElement } from "react";
import { fireEvent, render as rtlRender, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { busDisplaysResponseSchema, readersResponseSchema, rfidStudentsSchema } from "@/features/engineer/schemas";
import { allBusesOn, onCountText, readerBadge, readerLine } from "@/features/engineer/logic";

jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, name) => (name === "__esModule" ? true : () => null) }));
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});
jest.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", role: "transport_engineer" } }) }));
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  useIsFocused: () => true,
  useFocusEffect: jest.fn(),
}));

const ok = <T,>(data: T) => ({ data, isError: false, isPending: false, refetch: jest.fn(), dataUpdatedAt: 0, fetchStatus: "idle", isStale: false });
let mockDisplays: unknown;
let mockReaders: unknown;
let mockStudents: unknown;
let mockSwitch: { mutate: jest.Mock; isPending: boolean; variables?: unknown };
jest.mock("@/features/engineer/api", () => ({
  useBusDisplays: () => ok(mockDisplays),
  useRfidReaders: () => ok(mockReaders),
  useDeviceSwitch: () => mockSwitch,
  useTransitSettings: () => ({ ...ok({ settings: { validationLocks: { rfid: true } } }) }),
  useScreenFocused: () => true,
  useLatestTap: () => ok({ buses: [], unmappedList: [], unmappedDevices: [], latestTap: null, mappedStudent: null, hardwareStatus: null }),
  useRfidStudents: () => ({ ...ok(mockStudents), missing: false }),
  useDismissDetected: () => ({ mutate: jest.fn(), isPending: false }),
  useMapCard: () => ({ mutate: jest.fn(), isPending: false }),
  usePairReader: () => ({ mutate: jest.fn(), isPending: false }),
  useDataSources: () => ok({ rows: [] }),
}));

import { BusDisplaysScreen } from "@/features/engineer/BusDisplaysScreen";
import { RfidReadersScreen } from "@/features/engineer/RfidReadersScreen";
import { RfidScreen } from "@/features/engineer/RfidScreen";

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const render = (ui: ReactElement) => rtlRender(<SafeAreaProvider initialMetrics={METRICS}>{ui}</SafeAreaProvider>);
const DAY = 86_400_000;

const display = (over: Record<string, unknown> = {}) => ({
  id: "d44",
  status: "ACTIVE",
  keyVersion: 2,
  deviceId: "24:6F:28:AA:BB:CC",
  firmwareVersion: "1.0.0",
  setUpAt: new Date(Date.now() - 5 * DAY).toISOString(),
  setUpBy: "Ravi Kumar",
  lastCheckedAt: new Date(Date.now() - 2 * DAY).toISOString(),
  lastScanAt: null,
  clockOffsetMs: 400,
  ...over,
});
const displaysBody = (rows?: unknown[]) => ({
  success: true,
  configured: true,
  buses: rows ?? [
    { busId: 44, busNumber: 44, registrationNo: "UP 32 AB 1234", display: display(), installed: true, on: true },
    { busId: 45, busNumber: 45, registrationNo: null, display: display({ id: "d45" }), installed: true, on: false },
    { busId: 37, busNumber: 37, registrationNo: null, display: null, installed: false, on: false },
  ],
  firmware: null,
  video: null,
  checkAfterDays: 30,
});
const readerInfo = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  deviceId: "AA:BB:CC:DD:EE:01",
  keyVersion: 1,
  firmwareVersion: "1.2.0",
  setUpAt: null,
  setUpBy: null,
  lastSeenAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  online: false,
  health: { rssi: null, queueDepth: null, readerOk: null, uptimeS: null, reportedAt: null },
  ...over,
});
const readersBody = () => ({
  success: true,
  rfid: { on: true, allBuses: false },
  buses: [
    { busId: 44, busNumber: 44, registrationNo: "UP 32 AB 1234", rfidOn: true, reader: readerInfo({ online: true }), installed: true, on: true },
    { busId: 12, busNumber: 12, registrationNo: null, rfidOn: false, reader: null, installed: false, on: false },
  ],
  firmware: null,
  video: null,
  unknownCards: [],
  ready: true,
});

beforeEach(() => {
  mockPush.mockClear();
  mockSwitch = { mutate: jest.fn(), isPending: false };
  mockDisplays = busDisplaysResponseSchema.parse(displaysBody());
  mockReaders = readersResponseSchema.parse(readersBody());
  mockStudents = { students: [] };
});

describe("engineer switch helpers and schemas", () => {
  it("reads installed and on, with fallbacks for older servers", () => {
    const parsed = busDisplaysResponseSchema.parse(displaysBody([{ busId: 1, busNumber: 1, registrationNo: null, display: display() }]));
    expect(parsed.buses[0]).toMatchObject({ installed: true, on: false });
    const readers = readersResponseSchema.parse({ ...readersBody(), buses: [{ busId: 2, busNumber: 2, registrationNo: null, rfidOn: true, reader: readerInfo() }] });
    expect(readers.buses[0]).toMatchObject({ installed: true, on: true });
  });

  it("'All buses' is on only when every installed bus is on", () => {
    expect(allBusesOn([{ installed: true, on: true }, { installed: false, on: false }])).toBe(true);
    expect(allBusesOn([{ installed: true, on: true }, { installed: true, on: false }])).toBe(false);
    expect(allBusesOn([{ installed: false, on: false }])).toBe(false);
    expect(onCountText([{ installed: true, on: true }, { installed: true, on: false }, { installed: false, on: false }])).toBe("1 of 2 buses on");
    expect(onCountText([])).toBe("No bus has one installed yet");
  });

  it("describes a reader", () => {
    expect(readerBadge(null)).toEqual({ label: "Not installed", tone: "neutral" });
    expect(readerBadge({ online: true }).label).toBe("Online");
    expect(readerBadge({ online: false }).label).toBe("Offline");
    expect(readerLine({ deviceId: "X", firmwareVersion: "1.0", online: false, lastSeenAt: null })).toBe("X · firmware 1.0 · not seen yet");
  });

  it("accepts selfLinkedAt on the RFID student list", () => {
    const r = rfidStudentsSchema.parse({ students: [{ id: "s1", fullName: "Asha", rfidCardId: "AB12", selfLinkedAt: "2026-05-01T10:00:00Z" }] });
    expect(r.students[0].selfLinkedAt).toBe("2026-05-01T10:00:00Z");
  });
});

describe("Bus door displays (engineer)", () => {
  it("shows status and one switch per bus, disabled where nothing is installed, and no setup", async () => {
    await render(<BusDisplaysScreen />);
    expect(screen.getByText("Bus 44")).toBeTruthy();
    expect(screen.getAllByText("Ready").length).toBe(2);
    expect(screen.getByText("Not set up")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Bus 44 door display" }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole("switch", { name: "Bus 45 door display" }).props.accessibilityState).toMatchObject({ checked: false });
    const none = screen.getByRole("switch", { name: "Bus 37 door display" });
    expect(none.props.accessibilityState).toMatchObject({ checked: false, disabled: true });
    expect(screen.getByText("No display installed. The developer sets it up.")).toBeTruthy();
    expect(screen.getByText("1 of 2 buses on")).toBeTruthy();
    expect(screen.queryByText(/^Set up (display|again)$/)).toBeNull();
    expect(screen.queryByText("Check display")).toBeNull();
    expect(screen.queryByText("Remove")).toBeNull();

    await fireEvent.press(screen.getByRole("switch", { name: "Bus 45 door display" }));
    expect(mockSwitch.mutate.mock.calls[0][0]).toEqual({ kind: "door", busId: 45, on: true });
    await fireEvent.press(screen.getByRole("switch", { name: "Bus 44 door display" }));
    expect(mockSwitch.mutate.mock.calls[1][0]).toEqual({ kind: "door", busId: 44, on: false });
    await fireEvent.press(none);
    expect(mockSwitch.mutate).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByRole("switch", { name: "All buses" }));
    expect(mockSwitch.mutate.mock.calls[2][0]).toEqual({ kind: "door", all: true, on: true });
  });

  it("shows the server's refusal", async () => {
    mockSwitch.mutate.mockImplementation((_b, o) => o.onError(new Error("Bus 37 has no installed device.")));
    await render(<BusDisplaysScreen />);
    await fireEvent.press(screen.getByRole("switch", { name: "Bus 45 door display" }));
    expect(screen.getByText("Bus 37 has no installed device.")).toBeTruthy();
  });

  it("'All buses' is off and disabled when no bus has a display", async () => {
    mockDisplays = busDisplaysResponseSchema.parse(displaysBody([{ busId: 37, busNumber: 37, registrationNo: null, display: null, installed: false, on: false }]));
    await render(<BusDisplaysScreen />);
    expect(screen.getByRole("switch", { name: "All buses" }).props.accessibilityState).toMatchObject({ checked: false, disabled: true });
  });
});

describe("RFID readers (engineer)", () => {
  it("shows reader status and switches, turning every bus off at once", async () => {
    await render(<RfidReadersScreen />);
    expect(screen.getByText("Online")).toBeTruthy();
    expect(screen.getByText("Not installed")).toBeTruthy();
    expect(screen.getByText("AA:BB:CC:DD:EE:01 · firmware 1.2.0 · online now")).toBeTruthy();
    expect(screen.getByText("No reader installed. The developer sets it up.")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Bus 12 RFID reader" }).props.accessibilityState).toMatchObject({ disabled: true });
    const all = screen.getByRole("switch", { name: "All buses" });
    expect(all.props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(all);
    expect(mockSwitch.mutate.mock.calls[0][0]).toEqual({ kind: "rfid", all: true, on: false });
    await fireEvent.press(screen.getByText("RFID cards"));
    expect(mockPush).toHaveBeenCalledWith("/engineer/rfid");
  });
});

describe("RFID cards (engineer)", () => {
  it("marks cards the student linked themselves and keeps card assignment", async () => {
    mockStudents = {
      students: [
        { id: "s1", fullName: "Asha Rao", rfidCardId: "AB12CD34", selfLinkedAt: "2026-05-01T10:00:00Z" },
        { id: "s2", fullName: "Vik Sen", rfidCardId: "11223344", selfLinkedAt: null },
      ],
    };
    await render(<RfidScreen />);
    expect(screen.getByText("Asha Rao")).toBeTruthy();
    expect(screen.getAllByText("Linked by student")).toHaveLength(1);
    expect(screen.getAllByText("Reassign")).toHaveLength(2);
    await fireEvent.press(screen.getByText("Readers on or off"));
    expect(mockPush).toHaveBeenCalledWith("/engineer/rfid-readers");
  });
});
