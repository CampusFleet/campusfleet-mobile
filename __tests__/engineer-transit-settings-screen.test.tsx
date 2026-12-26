/// <reference types="jest" />
/** Engineer Transit settings screen: boarding checks copy (platform docs/BOARDING_LAYERS.md) and the save body. */
import { fireEvent, render, screen } from "@testing-library/react-native";
// lucide-react-native ships ESM only (not transformed by jest-expo): stub every icon.
jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, name) => (name === "__esModule" ? true : () => null) }));
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});
const mockMutate = jest.fn();
const campusData = () => ({
  settings: {
    id: "s1",
    maxWalkDistanceKm: 3,
    attendanceMode: "ALL",
    validationLocks: { gps: true, gpsRadiusM: 100, faceId: true, faceIdBusIds: [], rfid: false, dynamicQr: true, dynamicQrBusIds: [] },
    maxRideTimeMins: 90,
    switchAutoApproveBelowPct: 90,
    rollCallMinutesBefore: 5,
  },
  campusId: "c1",
  source: "campus",
  targets: { campuses: [{ id: "c1", name: "Main", hasOwn: true }], canEditDefault: false },
  buses: [
    { id: 3, busNumber: "37" },
    { id: 4, busNumber: "44" },
  ],
});
let mockData: ReturnType<typeof campusData> = campusData();
jest.mock("@/features/engineer/api", () => {
  // Getter: the factory runs before `mockData` is initialised (jest.mock is hoisted).
  const q = { get data() { return mockData; }, isPending: false, isLoading: false, isError: false, isSuccess: true, status: "success", error: null, refetch: jest.fn(), dataUpdatedAt: 0, isFetching: false };
  return {
    useTransitSettings: () => q,
    useSaveTransitSettings: () => ({ mutate: mockMutate, isPending: false }),
    useResetCampusSettings: () => ({ mutate: jest.fn(), isPending: false }),
  };
});
import { TransitSettingsScreen } from "@/features/engineer/TransitSettingsScreen";
// The first render of the whole screen is slow when every suite runs at once.
const SLOW = 30_000;
beforeEach(() => {
  mockMutate.mockClear();
  mockData = campusData();
});
describe("Transit settings · Boarding checks", () => {
  it("shows the four checks with the spec copy and saves a Face ID pilot", async () => {
    await render(<TransitSettingsScreen />);
    expect(screen.getByText("GPS check-in")).toBeTruthy();
    expect(screen.getByText("Default")).toBeTruthy();
    expect(screen.getByText("Students tap “Mark me on the bus” near their own bus.")).toBeTruthy();
    expect(screen.getByText("Check-in distance (metres)")).toBeTruthy();
    expect(screen.getByText("The bus camera checks the student's face.")).toBeTruthy();
    expect(screen.getByText("RFID smart card")).toBeTruthy();
    expect(screen.getByText("ESP32 door display")).toBeTruthy();
    expect(screen.getByText("Rolling QR on a screen at the bus door.")).toBeTruthy();
    expect(screen.getByText("Always on as backup: conductor's QR, transport manager's QR, bus pass scan, bus card check.")).toBeTruthy();
    expect(screen.getByText("3 of 4 checks on")).toBeTruthy();
    expect(screen.queryByText(/static|poster/i)).toBeNull();
    // Face ID's choice comes first, the door display's second.
    expect(screen.getByText("Face ID runs on")).toBeTruthy();
    expect(screen.getByText("Buses that use the door display")).toBeTruthy();
    await fireEvent.press(screen.getAllByText("Only these buses")[0]);
    expect(screen.getByText("Face ID is optional at onboarding while it runs on some buses.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Bus 44"));
    await fireEvent.press(screen.getByText("Save settings"));
    expect(mockMutate).toHaveBeenCalledTimes(1);
    const body = mockMutate.mock.calls[0][0];
    expect(body.attendanceMode).toBe("ALL");
    expect(body.validationLocks).toEqual({ gps: true, gpsRadiusM: 100, faceId: true, faceIdBusIds: [4], rfid: false, dynamicQr: true, dynamicQrBusIds: [] });
    expect(body.campusId).toBe("c1");
  }, SLOW);

  it("limits the door display to chosen buses; an empty choice blocks saving", async () => {
    await render(<TransitSettingsScreen />);
    await fireEvent.press(screen.getAllByText("Only these buses")[1]);
    expect(screen.getByText("Door display buses")).toBeTruthy();
    expect(screen.getByText("Students on other buses use the other checks. A bus also needs a display set up in Bus door displays.")).toBeTruthy();
    expect(screen.getByText("Pick at least one bus, or choose “All buses”.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Save settings"));
    expect(mockMutate).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Bus 37"));
    expect(screen.queryByText("Pick at least one bus, or choose “All buses”.")).toBeNull();
    await fireEvent.press(screen.getByText("Save settings"));
    expect(mockMutate).toHaveBeenCalledTimes(1);
    expect(mockMutate.mock.calls[0][0].validationLocks).toEqual({ gps: true, gpsRadiusM: 100, faceId: true, faceIdBusIds: [], rfid: false, dynamicQr: true, dynamicQrBusIds: [3] });
  }, SLOW);

  it("opens on the saved door display list", async () => {
    mockData.settings.validationLocks = { ...mockData.settings.validationLocks, dynamicQrBusIds: [4] } as never;
    await render(<TransitSettingsScreen />);
    expect(screen.getByText("Door display buses")).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Bus 44" }).props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getAllByText("All buses")[1]);
    await fireEvent.press(screen.getByText("Save settings"));
    expect(mockMutate.mock.calls[0][0].validationLocks.dynamicQrBusIds).toEqual([]);
  }, SLOW);

  it("the shared settings cannot have a door display bus list", async () => {
    mockData = { ...campusData(), campusId: null as never, source: "default", targets: { campuses: [{ id: "c1", name: "Main", hasOwn: false }], canEditDefault: true }, buses: null as never };
    await render(<TransitSettingsScreen />);
    expect(screen.getByText("Pick a campus first. The shared settings cannot have a door display bus list.")).toBeTruthy();
    expect(screen.getByText("The shared settings cannot have a Face ID pilot. Pick a campus to choose its buses.")).toBeTruthy();
    expect(screen.queryByText("Buses that use the door display")).toBeNull();
  }, SLOW);
});
