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
const mockData = {
  settings: {
    id: "s1",
    maxWalkDistanceKm: 3,
    attendanceMode: "ALL",
    validationLocks: { gps: true, gpsRadiusM: 100, faceId: true, faceIdBusIds: [], rfid: false, dynamicQr: true },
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
};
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

    await fireEvent.press(screen.getByText("Only these buses"));
    expect(screen.getByText("Face ID is optional at onboarding while it runs on some buses.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Bus 44"));
    await fireEvent.press(screen.getByText("Save settings"));
    expect(mockMutate).toHaveBeenCalledTimes(1);
    const body = mockMutate.mock.calls[0][0];
    expect(body.attendanceMode).toBe("ALL");
    expect(body.validationLocks).toEqual({ gps: true, gpsRadiusM: 100, faceId: true, faceIdBusIds: [4], rfid: false, dynamicQr: true });
    expect(body.campusId).toBe("c1");
  });
});
