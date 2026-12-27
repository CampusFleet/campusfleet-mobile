/// <reference types="jest" />
/// <reference types="node" />
/**
 * Student trust (platform docs/STUDENT_TRUST.md): conductor "Card already used on this trip" card, the staff trust
 * list and detail ("Contacted" review), the transport admin settings form, schemas and the push link mapping.
 * API hooks are mocked: the platform builds the same contract in parallel.
 */
import { Alert as RNAlert, Linking } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, name) => (name === "__esModule" ? true : () => null) }));
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => mockParams,
  useIsFocused: () => true,
  Stack: { Screen: () => null },
}));
let mockRole = "transport_manager";
jest.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", role: mockRole }, loading: false }) }));
jest.mock("@/features/crew/components/Toast", () => ({ toast: jest.fn() }));

function q<T>(data: T | undefined, error: unknown = null) {
  return { data, error, isError: Boolean(error), isPending: data === undefined && !error, fetchStatus: "idle", isStale: false, dataUpdatedAt: 0, refetch: jest.fn() };
}

// ── Conductor warnings hooks ──
let mockWarnings: ReturnType<typeof q> = q(undefined);
const mockAnswer = jest.fn();
jest.mock("@/features/conductor/rfidWarnings", () => ({
  ...jest.requireActual("@/features/conductor/rfidWarnings"),
  useRfidWarnings: () => mockWarnings,
  useAnswerRfidWarning: () => ({ mutate: mockAnswer, isPending: false }),
}));

// ── Trust hooks ──
let mockList: ReturnType<typeof q> = q(undefined);
let mockDetail: ReturnType<typeof q> = q(undefined);
let mockSettings: ReturnType<typeof q> = q(undefined);
const mockReview = jest.fn();
const mockSave = jest.fn();
const mockListCalls: string[] = [];
jest.mock("@/features/trust/api", () => ({
  useTrustStudents: (band: string) => {
    mockListCalls.push(band);
    return mockList;
  },
  useTrustStudent: () => mockDetail,
  useReviewFlag: () => ({ mutate: mockReview, isPending: false, error: null }),
  useTrustSettings: () => mockSettings,
  useSaveTrustSettings: () => ({ mutate: mockSave, isPending: false, error: null }),
}));

import { RfidWarnings } from "@/features/conductor/components/RfidWarnings";
import { RfidWarningsSchema, tapLine } from "@/features/conductor/rfidWarnings";
import { StudentTrustScreen } from "@/features/trust/StudentTrustScreen";
import { TrustSettingsEditor, TrustSettingsScreen } from "@/features/trust/TrustSettingsScreen";
import { bandsLine, canViewTrust, defaultForm, flagDetailLine, reviewNoteError, sortStudents, validateTrustForm } from "@/features/trust/logic";
import { DEFAULT_TRUST_SETTINGS, TrustSettingsResponseSchema, TrustStudentDetailSchema, TrustStudentsResponseSchema } from "@/features/trust/schemas";
import { tapClock } from "@/lib/format";
import { appHref } from "@/navigation/hrefs";
import { pushTargetUrl } from "@/lib/push-targets";

// 7:42 and 7:44 IST
const FIRST = "2027-02-04T02:12:00.000Z";
const AGAIN = "2027-02-04T02:14:00.000Z";
const warning = (extra: object = {}) => ({
  flagId: "f1",
  studentId: "s1",
  fullName: "Asha Rao",
  studentIdCode: "BT22CSE014",
  photoUrl: null,
  seatNumber: "14",
  firstTapAt: FIRST,
  tapAt: AGAIN,
  count: 2,
  ...extra,
});

beforeEach(() => {
  mockWarnings = q(undefined);
  mockList = q(undefined);
  mockDetail = q(undefined);
  mockSettings = q(undefined);
  mockParams = {};
  mockRole = "transport_manager";
  mockListCalls.length = 0;
  jest.clearAllMocks();
});

describe("Conductor · RFID repeat-tap warnings", () => {
  it("formats the tap times in IST", () => {
    expect(tapClock(FIRST)).toBe("7:42");
    expect(tapClock("2027-02-04T09:44:00Z")).toBe("15:14");
    expect(tapLine({ firstTapAt: FIRST, tapAt: AGAIN })).toBe("First tap 7:42 · Again 7:44");
    expect(tapLine({ firstTapAt: null, tapAt: AGAIN })).toBe("Again 7:44");
  });

  it("parses the contract and tolerates null name, seat as a number", () => {
    const r = RfidWarningsSchema.parse({ warnings: [warning({ fullName: null, seatNumber: 14 })] });
    expect(r.warnings[0].fullName).toBeNull();
    expect(r.warnings[0].seatNumber).toBe("14");
    expect(RfidWarningsSchema.safeParse({ warnings: [{ flagId: "x" }] }).success).toBe(false);
  });

  it("shows nothing while loading, on error, or with no warnings", async () => {
    await render(<RfidWarnings busId={7} />);
    expect(screen.queryByTestId("rfid-warnings")).toBeNull();
    mockWarnings = q([]);
    await render(<RfidWarnings busId={7} />);
    expect(screen.queryByTestId("rfid-warnings")).toBeNull();
    mockWarnings = q(undefined, new Error("403"));
    await render(<RfidWarnings busId={7} />);
    expect(screen.queryByTestId("rfid-warnings")).toBeNull();
  });

  it("shows the student, Check ID without a photo, seat and taps", async () => {
    mockWarnings = q([warning()]);
    await render(<RfidWarnings busId={7} />);
    expect(screen.getByText("Card already used on this trip")).toBeTruthy();
    expect(screen.getByText("Asha Rao")).toBeTruthy();
    expect(screen.getByText("BT22CSE014 · Seat 14")).toBeTruthy();
    expect(screen.getByText("First tap 7:42 · Again 7:44")).toBeTruthy();
    expect(screen.getByText("Check ID")).toBeTruthy();
    expect(screen.queryByText(/score/i)).toBeNull();
  });

  it("ID card matches answers at once", async () => {
    mockWarnings = q([warning()]);
    await render(<RfidWarnings busId={7} />);
    await fireEvent.press(screen.getByRole("button", { name: "ID card matches" }));
    expect(mockAnswer).toHaveBeenCalledWith({ flagId: "f1", result: "match" }, expect.any(Object));
  });

  it("Doesn't match asks first, then answers mismatch", async () => {
    const alert = jest.spyOn(RNAlert, "alert").mockImplementation(() => {});
    mockWarnings = q([warning()]);
    await render(<RfidWarnings busId={7} />);
    await fireEvent.press(screen.getByRole("button", { name: "Doesn't match" }));
    expect(mockAnswer).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith("ID card does not match?", expect.any(String), expect.any(Array));
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    await act(async () => buttons.find((b) => b.text === "Doesn't match")!.onPress!());
    expect(mockAnswer).toHaveBeenCalledWith({ flagId: "f1", result: "mismatch" }, expect.any(Object));
    alert.mockRestore();
  });
});

const settings = DEFAULT_TRUST_SETTINGS;
const row = (extra: object = {}) => ({
  studentId: "s1",
  fullName: "Asha Rao",
  studentIdCode: "BT22CSE014",
  phone: "+91 98450 12345",
  photoUrl: null,
  busNumber: "37",
  score: 45,
  band: "contact",
  openCount: 2,
  lastIncidentAt: AGAIN,
  ...extra,
});

describe("Student trust list", () => {
  it("lists lowest score first with band badges and score bars", async () => {
    mockList = q(TrustStudentsResponseSchema.parse({ settings, students: [row({ studentId: "s2", fullName: "Ravi K", score: 90, band: "good", openCount: 0 }), row()] }));
    await render(<StudentTrustScreen />);
    const names = screen.getAllByText(/^(Asha Rao|Ravi K)$/).map((n) => n.props.children);
    expect(names).toEqual(["Asha Rao", "Ravi K"]);
    expect(screen.getAllByText("Contact").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Good").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Score 45 of 100")).toBeTruthy();
    expect(screen.getByText("BT22CSE014 · Bus 37 · 2 not reviewed")).toBeTruthy();
    expect(screen.getByText(bandsLine(settings))).toBeTruthy();
    // Manager: no settings button.
    expect(screen.queryByRole("button", { name: "Score settings" })).toBeNull();
  });

  it("Call opens the phone dialer", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    mockList = q({ settings, students: [row()] });
    await render(<StudentTrustScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Call Asha Rao" }));
    expect(open).toHaveBeenCalledWith("tel:+919845012345");
    open.mockRestore();
  });

  it("opens the detail with ?student=<id>", async () => {
    mockList = q({ settings, students: [row()] });
    await render(<StudentTrustScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Open Asha Rao" }));
    expect(mockPush).toHaveBeenCalledWith("/transport-manager/student-trust?student=s1");
  });

  it("filters by band and shows the empty state", async () => {
    mockList = q({ settings, students: [] });
    await render(<StudentTrustScreen />);
    expect(screen.getByText("No student has an incident in this period.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "Watch" }));
    expect(mockListCalls).toContain("watch");
    expect(screen.getByText("Nobody matches this filter.")).toBeTruthy();
  });

  it("transport admin gets the settings button", async () => {
    mockRole = "transport_admin";
    mockList = q({ settings, students: [row()] });
    await render(<StudentTrustScreen />);
    await fireEvent.press(screen.getByRole("button", { name: "Score settings" }));
    expect(mockPush).toHaveBeenCalledWith("/transport-admin/trust-settings");
  });

  it.each(["student", "teacher", "conductor", "driver"])("%s sees no trust data", async (role) => {
    mockRole = role;
    mockList = q({ settings, students: [row()] });
    await render(<StudentTrustScreen />);
    expect(screen.queryByText("Asha Rao")).toBeNull();
    expect(mockListCalls).toHaveLength(0);
    expect(canViewTrust(role)).toBe(false);
  });
});

const flag = (extra: object = {}) => ({
  id: "fl1",
  kind: "RFID_REPEAT_TAP",
  points: 5,
  createdAt: AGAIN,
  busNumber: 37,
  details: { firstTapAt: FIRST, tapAt: AGAIN, seatNumber: "14" },
  reviewStatus: "CHECKED",
  reviewedBy: null,
  reviewedAt: null,
  note: null,
  ...extra,
});

describe("Student trust detail", () => {
  beforeEach(() => {
    mockParams = { student: "s1" };
  });

  it("shows the score and incident history", async () => {
    mockDetail = q(
      TrustStudentDetailSchema.parse({
        student: row(),
        flags: [flag(), flag({ id: "fl2", kind: "FAKE_GPS", points: 15, reviewStatus: "EXCUSED", note: "Phone was in dev mode", reviewedAt: AGAIN, details: { distanceM: 812.4 } })],
      })
    );
    await render(<StudentTrustScreen />);
    expect(screen.getByText("Score 45 of 100")).toBeTruthy();
    expect(screen.getByText("Card tapped twice on a trip")).toBeTruthy();
    expect(screen.getByText("−5")).toBeTruthy();
    expect(screen.getByText(/Bus 37 · Seat 14 · First tap 7:42 · Again 7:44/)).toBeTruthy();
    expect(screen.getByText("Fake GPS location")).toBeTruthy();
    expect(screen.getByText("15 given back")).toBeTruthy();
    expect(screen.getByText("“Phone was in dev mode”")).toBeTruthy();
    // Only the reviewable incident has "Contacted".
    expect(screen.getAllByRole("button", { name: /^Contacted/ })).toHaveLength(1);
  });

  it("Contacted needs a note, then sends Excused + note", async () => {
    mockDetail = q({ student: row(), flags: [flag()] });
    await render(<StudentTrustScreen />);
    await fireEvent.press(screen.getByRole("button", { name: /^Contacted/ }));
    await fireEvent.press(screen.getByRole("tab", { name: "Excused" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(mockReview).not.toHaveBeenCalled();
    expect(screen.getByText("Write what the student said.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Note"), "  Lent the card to a friend once  ");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(mockReview).toHaveBeenCalledWith({ flagId: "fl1", status: "EXCUSED", note: "  Lent the card to a friend once  " }, expect.any(Object));
  });

  it("super admin reads without Contacted", async () => {
    mockRole = "super_admin";
    mockDetail = q({ student: row(), flags: [flag()] });
    await render(<StudentTrustScreen />);
    expect(screen.getByText("Card tapped twice on a trip")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Contacted/ })).toBeNull();
  });

  it("note rules: 1–500 characters", () => {
    expect(reviewNoteError("   ")).not.toBeNull();
    expect(reviewNoteError("ok")).toBeNull();
    expect(reviewNoteError("x".repeat(501))).not.toBeNull();
  });
});

describe("Trust score settings", () => {
  it("validates with the server limits", () => {
    expect(validateTrustForm(defaultForm())).toEqual({ ok: true, value: DEFAULT_TRUST_SETTINGS });
    const bad = validateTrustForm({ ...defaultForm(), windowDays: "3", watchBelow: "50", contactBelow: "60", points: { ...defaultForm().points, FAKE_GPS: "101", WRONG_BUS: "x" } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(Object.keys(bad.errors).sort()).toEqual(["FAKE_GPS", "WRONG_BUS", "contactBelow", "windowDays"]);
      expect(bad.errors.contactBelow).toBe("Contact must be lower than Watch.");
    }
    expect(validateTrustForm({ ...defaultForm(), watchBelow: "101" }).ok).toBe(false);
    expect(validateTrustForm({ ...defaultForm(), contactBelow: "0" }).ok).toBe(false);
    expect(validateTrustForm({ ...defaultForm(), windowDays: "365" }).ok).toBe(true);
  });

  it("accepts the settings bare or wrapped", () => {
    expect(TrustSettingsResponseSchema.parse(settings)).toEqual(settings);
    expect(TrustSettingsResponseSchema.parse({ settings })).toEqual(settings);
  });

  it("admin: shows errors instead of saving, Reset to defaults refills the form", async () => {
    await render(<TrustSettingsEditor initial={{ ...settings, windowDays: 30 }} readOnly={false} />);
    expect(screen.getByText("Student trust score")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Contact below"), "90");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(mockSave).not.toHaveBeenCalled();
    expect(screen.getByText("Contact must be lower than Watch.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Reset to defaults" }));
    expect(screen.getByLabelText("Period (days)").props.value).toBe("90");
    expect(screen.getByLabelText("Contact below").props.value).toBe("50");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(mockSave).toHaveBeenCalledWith(DEFAULT_TRUST_SETTINGS, expect.any(Object));
  });

  it("manager: read only", async () => {
    mockSettings = q(settings);
    await render(<TrustSettingsScreen />);
    expect(screen.getByText("Only the transport admin can change these.")).toBeTruthy();
    expect(screen.getByLabelText("Period (days)").props.editable).toBe(false);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset to defaults" })).toBeNull();
  });

  it("students get no settings", async () => {
    mockRole = "student";
    mockSettings = q(settings);
    await render(<TrustSettingsScreen />);
    expect(screen.queryByText("Student trust score")).toBeNull();
  });
});

describe("helpers", () => {
  it("sorts lowest score first", () => {
    expect(sortStudents([{ score: 80, lastIncidentAt: null }, { score: 20, lastIncidentAt: null }]).map((r) => r.score)).toEqual([20, 80]);
  });
  it("detail line skips missing parts", () => {
    expect(flagDetailLine({ busNumber: null, details: {} })).toBe("");
    expect(flagDetailLine({ busNumber: "12", details: { distanceM: 240 } })).toBe("Bus 12 · 240 m from the bus");
  });
});

describe("STUDENT_TRUST_LOW push link", () => {
  it("opens the detail in the user's own portal", () => {
    const m = pushTargetUrl({ url: "/transport-manager/student-trust?student=s1" });
    expect(appHref(m, "transport_manager")).toBe("/transport-manager/student-trust?student=s1");
    expect(appHref("/transport-admin/student-trust?student=s1", "transport_admin")).toBe("/transport-admin/student-trust?student=s1");
    expect(appHref("/transport-admin/student-trust?student=s1", "transport_manager")).toBe("/transport-manager/student-trust?student=s1");
    expect(appHref("/transport-manager/student-trust?student=s1", "transport_admin")).toBe("/transport-admin/student-trust?student=s1");
  });
  it("never opens it for students or crew", () => {
    expect(appHref("/transport-manager/student-trust?student=s1", "student")).toBe("/portal");
    expect(appHref("/transport-admin/student-trust", "conductor")).toBe("/conductor");
  });
});
