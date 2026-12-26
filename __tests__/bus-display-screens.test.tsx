/// <reference types="jest" />
/// <reference types="node" />
/**
 * Door display screens: the wiring guide (react-native-svg + reanimated), Bus door displays (rows, badges, remove,
 * check sheet) and the setup wizard, on a phone without USB serial and on Android with a simulated board.
 */
import { Alert as RNAlert, Platform } from "react-native";
import type { ReactElement } from "react";
import { act, fireEvent, render as rtlRender, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { BEFORE_POWER_CHECKS, IN_THE_BUS, PARTS_LIST } from "@/core/bus-display/wiring";
import { displayCodeText } from "@/core/bus-display/protocol";
import type { BusDisplaysResponse } from "@/core/bus-display/api-types";

jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, name) => (name === "__esModule" ? true : () => null) }));
// Reanimated's native part does not run in Jest (its own mock needs a global Jest resolver): the few APIs the wiring
// diagram uses, with animations finishing at once.
const mockAnimatedProps: Record<string, unknown>[] = [];
jest.mock("react-native-reanimated", () => {
  const shared = (init: number) => {
    let v = init;
    return { get: () => v, set: (next: number) => void (v = next) };
  };
  return {
    __esModule: true,
    default: { createAnimatedComponent: (c: unknown) => c },
    Easing: { out: (f: (t: number) => number) => f, cubic: (t: number) => t },
    useSharedValue: shared,
    withTiming: (to: number) => to,
    useAnimatedProps: (fn: () => Record<string, unknown>) => {
      const props = fn();
      mockAnimatedProps.push(props);
      return props;
    },
    useReducedMotion: () => false,
  };
});
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});
jest.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", role: "transport_engineer" } }) }));
const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), back: (...a: unknown[]) => mockBack(...a), replace: jest.fn(), canGoBack: () => true },
  useIsFocused: () => true,
  usePreventRemove: jest.fn(),
  useFocusEffect: jest.fn(),
}));
let mockCameraProps: { onBarcodeScanned?: (r: { data: string }) => void } | null = null;
jest.mock("expo-camera", () => {
  const React = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return {
    useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn()],
    CameraView: (props: { onBarcodeScanned?: (r: { data: string }) => void }) => {
      mockCameraProps = props;
      return React.createElement(View, { testID: "camera" });
    },
  };
});
// The USB module: none (an iPhone) unless a test plugs in the fake one.
let mockNative: unknown = null;
jest.mock("../modules/cf-usb-serial", () => ({
  usbSerial: () => mockNative,
  usbSerialAvailable: () => mockNative !== null,
  onAttached: () => null,
  onDetached: () => null,
}));
let mockData: BusDisplaysResponse;
let mockSetupApi: unknown = null;
const mockRemove = jest.fn();
const mockCheck = jest.fn();
jest.mock("@/features/engineer/api", () => ({
  useBusDisplays: () => ({ data: mockData, isError: false, isPending: false, refetch: jest.fn(), dataUpdatedAt: 0, fetchStatus: "idle", isStale: false }),
  useRemoveBusDisplay: () => ({ mutate: mockRemove, isPending: false, variables: undefined }),
  useRefreshBusDisplays: () => jest.fn(),
  useCheckDisplayCode: () => ({ mutate: mockCheck, isPending: false }),
  createSetupApi: () => mockSetupApi,
}));

import { WiringGuide } from "@/features/engineer/bus-display/WiringGuide";
import { BusDisplaysScreen } from "@/features/engineer/BusDisplaysScreen";
import { BusDisplaySetupScreen } from "@/features/engineer/BusDisplaySetupScreen";
import { IPHONE_TEXT, NO_USB_MODULE_TEXT, checkScreenText, readyText, setupDoneTitle } from "@/features/engineer/bus-display/logic";
import { displayToken, fakeSetupServer, sealKeyPair } from "./helpers/bus-display-server";
import { createFakeDisplayBoard } from "./helpers/fake-display-board";
import { ESP_DEVICE, createFakeUsbSerial } from "./helpers/fake-usb-serial";

const SLOW = 30_000;
const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
/** Sheets read the safe area. */
const render = (ui: ReactElement) => rtlRender(<SafeAreaProvider initialMetrics={METRICS}>{ui}</SafeAreaProvider>);
const DAY = 86_400_000;
const info = (over: Record<string, unknown> = {}) => ({
  id: "d44",
  status: "ACTIVE" as const,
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
const listData = (): BusDisplaysResponse => ({
  success: true,
  configured: true,
  buses: [
    { busId: 44, busNumber: 44, registrationNo: "UP 32 AB 1234", display: info() },
    { busId: 37, busNumber: 37, registrationNo: null, display: null },
    { busId: 12, busNumber: 12, registrationNo: "UP 32 CD 9", display: info({ id: "d12", status: "PENDING" }) },
    { busId: 9, busNumber: 9, registrationNo: "UP 32 EF 7", display: info({ id: "d9", lastCheckedAt: new Date(Date.now() - 40 * DAY).toISOString() }) },
  ],
  firmware: null,
  video: null,
  checkAfterDays: 30,
});

// link.ts close() races its read loop against a 1.5 s timer that it does not clear: let the last one run out.
afterAll(() => new Promise((r) => setTimeout(r, 1600)));

beforeEach(() => {
  mockPush.mockClear();
  mockBack.mockClear();
  mockRemove.mockClear();
  mockCheck.mockClear();
  mockNative = null;
  mockCameraProps = null;
  mockData = listData();
});

describe("wiring guide", () => {
  it("lists the parts, draws one wire at a time and lists every wire as text", async () => {
    await render(<WiringGuide />);
    expect(screen.getByText("Unplug the USB cable while you wire.")).toBeTruthy();
    for (const p of PARTS_LIST) expect(screen.getByText(p)).toBeTruthy();
    expect(screen.getByLabelText("Clock module wiring: 4 wires to the ESP32 board. Each wire is listed below.")).toBeTruthy();
    expect(screen.getByLabelText("Screen wiring: 8 wires to the ESP32 board. Each wire is listed below.")).toBeTruthy();
    expect(screen.getByText("Wire 1 of 4")).toBeTruthy();
    expect(screen.getByText("Wire 1 of 8")).toBeTruthy();
    // The current wire starts hidden behind its dash offset and is drawn from the module pin.
    expect(mockAnimatedProps.some((p) => typeof p.strokeDashoffset === "number" && (p.strokeDashoffset as number) > 0)).toBe(true);
    // "SDA → GPIO 21": in the list of all wires from the start, and as the current wire after two steps.
    expect(screen.getAllByText("SDA → GPIO 21")).toHaveLength(1);
    await fireEvent.press(screen.getByLabelText("Next wire, Clock module"));
    await fireEvent.press(screen.getByLabelText("Next wire, Clock module"));
    expect(screen.getByText("Wire 3 of 4")).toBeTruthy();
    expect(screen.getAllByText("SDA → GPIO 21")).toHaveLength(2);
    await fireEvent.press(screen.getByLabelText("Previous wire, Clock module"));
    expect(screen.getByText("Wire 2 of 4")).toBeTruthy();
    expect(screen.getByText("Leave empty: SQW, 32K")).toBeTruthy();
    for (const c of BEFORE_POWER_CHECKS) expect(screen.getByText(c)).toBeTruthy();
    for (const t of IN_THE_BUS) expect(screen.getByText(t)).toBeTruthy();
    expect(screen.queryByText("Watch the wiring video")).toBeNull();
  }, SLOW);

  it("offers the wiring video when the server has one", async () => {
    await render(<WiringGuide video={{ url: "https://example.com/wiring.mp4", posterUrl: null, durationSec: 95 }} />);
    expect(screen.getByText("Watch the wiring video")).toBeTruthy();
  }, SLOW);
});

describe("Bus door displays", () => {
  it("shows each bus with its badge, meta lines and actions", async () => {
    await render(<BusDisplaysScreen />);
    expect(screen.getByText("The display firmware is not published yet. Boards that already run it can still be set up.")).toBeTruthy();
    expect(screen.getByText("Bus 44")).toBeTruthy();
    expect(screen.getByText("UP 32 AB 1234")).toBeTruthy();
    expect(screen.getByText("Registration not set")).toBeTruthy();
    expect(screen.getByText("Ready")).toBeTruthy();
    expect(screen.getByText("Not set up")).toBeTruthy();
    expect(screen.getByText("Finishing setup")).toBeTruthy();
    expect(screen.getByText("Check the clock")).toBeTruthy();
    expect(screen.getAllByText(/^Set up .* by Ravi Kumar · key v2$/).length).toBe(2);
    expect(screen.getByText("Setup started by Ravi Kumar · key v2")).toBeTruthy();
    expect(screen.getAllByText("Last checked 2 days ago · clock 0.4 s off")).toHaveLength(1);
    expect(screen.getByLabelText("Set up display, Bus 37")).toBeTruthy();
    expect(screen.getByLabelText("Set up again, Bus 44")).toBeTruthy();
    expect(screen.queryByLabelText("Remove, Bus 12")).toBeNull(); // not finished yet
    await fireEvent.press(screen.getByLabelText("Set up display, Bus 37"));
    expect(mockPush).toHaveBeenCalledWith("/engineer/bus-display-setup?busId=37");
  }, SLOW);

  it("says the server is not ready and does not start a setup", async () => {
    mockData = { ...listData(), configured: false };
    await render(<BusDisplaysScreen />);
    expect(screen.getByText("Not ready yet")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Set up display, Bus 37"));
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getAllByText("Door displays are not ready on the server yet. Ask the developer to finish the server setup.").length).toBeGreaterThan(0);
  }, SLOW);

  it("asks before removing, with the spec words", async () => {
    const alert = jest.spyOn(RNAlert, "alert").mockImplementation(() => {});
    await render(<BusDisplaysScreen />);
    await fireEvent.press(screen.getByLabelText("Remove, Bus 44"));
    const [title, body, buttons] = alert.mock.calls[0] as [string, string, { text: string; style?: string; onPress?: () => void }[]];
    expect(title).toBe("Remove Bus 44's door display?");
    expect(body).toBe("Its codes stop working at once. Students use the other boarding checks until you set up a display again.");
    const confirm = buttons.find((b) => b.style === "destructive")!;
    expect(confirm.text).toBe("Remove display");
    expect(mockRemove).not.toHaveBeenCalled();
    await act(async () => confirm.onPress!());
    expect(mockRemove.mock.calls[0][0]).toBe("d44");
    alert.mockRestore();
  }, SLOW);

  it("checks a display with the camera (no USB on this phone)", async () => {
    await render(<BusDisplaysScreen />);
    await fireEvent.press(screen.getByLabelText("Check display, Bus 44"));
    expect(screen.getByText("Check Bus 44's door display")).toBeTruthy();
    expect(screen.getByText("Scan the display's screen with this phone's camera.")).toBeTruthy();
    expect(screen.queryByText("Check over USB")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Scan the screen, Bus 44"));
    expect(screen.getByText("Hold the camera 20–40 cm from the door screen.")).toBeTruthy();
    await act(async () => mockCameraProps!.onBarcodeScanned!({ data: "https://example.com/not-a-door-code" }));
    expect(screen.getByText("This is not a door display code.")).toBeTruthy();
    expect(mockCheck).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Scan the screen, Bus 44"));
    const code = displayCodeText(44, 900_000_001, "0123456789ABCDEF");
    await act(async () => mockCameraProps!.onBarcodeScanned!({ data: code }));
    expect(mockCheck.mock.calls[0][0]).toBe(code);
    await act(async () => mockCheck.mock.calls[0][1].onSuccess({ success: true, busNumber: 44, clockOffsetMs: -380, display: info() }));
    expect(screen.getByText("Display works · clock 0.4 s off")).toBeTruthy();
  }, SLOW);
});

describe("setup wizard", () => {
  it("says why a phone without USB serial cannot set up a board, and still shows the wiring", async () => {
    await render(<BusDisplaySetupScreen busId={44} />);
    expect(screen.getByText(Platform.OS === "ios" ? IPHONE_TEXT : NO_USB_MODULE_TEXT)).toBeTruthy();
    expect(screen.getByText("Unplug the USB cable while you wire.")).toBeTruthy();
    expect(screen.queryByText("Step 1 of 4")).toBeNull();
  }, SLOW);

  it("runs the whole setup on Android against a simulated board", async () => {
    const secret = Buffer.from("jest-screens-bus-display-secret-000000000", "utf8");
    const board = createFakeDisplayBoard({ serverSealPublicKey: sealKeyPair(secret).pk });
    const usb = createFakeUsbSerial({ devices: [{ ...ESP_DEVICE }], onWrite: (b) => board.receive(b) });
    board.connect((b) => usb.toHost(b));
    mockNative = usb.native;
    mockSetupApi = fakeSetupServer(secret);
    mockData = { ...listData(), firmware: { version: "1.0.0", chip: "ESP32", files: [], notesUrl: "" } };

    await render(<BusDisplaySetupScreen busId={44} />);
    expect(screen.getByLabelText("Step 1 of 4: Wire the board")).toBeTruthy();
    await fireEvent.press(screen.getByText("Next"));
    expect(screen.getByLabelText("Step 2 of 4: Connect")).toBeTruthy();
    expect(screen.getByText("Connect the ESP32 to this phone with a USB OTG adapter and a data cable.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByText(setupDoneTitle(44), {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.getByLabelText("Step 3 of 4: Install and send the key")).toBeTruthy();
    expect(board.state.bus).toMatchObject({ busId: 44, keyVersion: 1 });
    expect(usb.openPorts()).toBe(0);

    await fireEvent.press(screen.getByText("Next"));
    expect(screen.getByText(checkScreenText(44))).toBeTruthy();
    expect(screen.getByText(/^Code checked over USB · clock \d+\.\d s off$/)).toBeTruthy();
    expect(screen.getByText(readyText(44))).toBeTruthy();
    await fireEvent.press(screen.getByText("Scan the screen"));
    const block = Math.floor((Date.now() + board.state.clockOffsetMs) / 2000);
    const code = displayCodeText(44, block, displayToken(board.state.bus!.keyHex, 44, block));
    await act(async () => mockCameraProps!.onBarcodeScanned!({ data: code }));
    expect(mockCheck.mock.calls[0][0]).toBe(code);
    await fireEvent.press(screen.getByLabelText("Done, Bus 44"));
    expect(mockBack).toHaveBeenCalled();
  }, SLOW);
});
