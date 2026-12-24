/// <reference types="jest" />
/** InfoTip: ⓘ opens a sheet with the text; "Learn more" closes it and opens the portal's help screen. */
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { InfoTip } from "@/components/ui";
import { CardHeader, Toggle } from "@/features/shared/ui";

let mockUser: { id: string; role: string } | null = { id: "u1", role: "student" };
jest.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
// lucide ships ESM only; icons are not under test.
jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, key) => (key === "__esModule" ? false : () => null) }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const TEXT = "Your class teacher gets your request.";

beforeEach(() => {
  mockUser = { id: "u1", role: "student" };
  (router.push as jest.Mock).mockClear();
});

describe("InfoTip", () => {
  it("opens the sheet and Learn more goes to this portal's help screen", async () => {
    await render(<InfoTip label="Leave early" text={TEXT} />);
    expect(screen.queryByText(TEXT)).toBeNull();
    await fireEvent.press(screen.getByLabelText("About Leave early"));
    expect(screen.getByText(TEXT)).toBeTruthy();
    await fireEvent.press(screen.getByText("Learn more"));
    expect(router.push).toHaveBeenCalledWith("/portal/help");
    expect(screen.queryByText(TEXT)).toBeNull();
  });

  it("uses helpHref when given instead of the portal's help screen", async () => {
    mockUser = { id: "u2", role: "transport_admin" };
    await render(<InfoTip label="Fares" text={TEXT} helpHref="/transport-admin/billing" />);
    await fireEvent.press(screen.getByLabelText("About Fares"));
    await fireEvent.press(screen.getByText("Learn more"));
    expect(router.push).toHaveBeenCalledWith("/transport-admin/billing");
  });

  it("hides Learn more when nobody is signed in and no helpHref is given", async () => {
    mockUser = null;
    await render(<InfoTip label="Leave early" text={TEXT} />);
    await fireEvent.press(screen.getByLabelText("About Leave early"));
    expect(screen.queryByText("Learn more")).toBeNull();
  });
});

describe("info prop", () => {
  it("CardHeader shows the ⓘ only when info is given", async () => {
    const { rerender } = await render(<CardHeader title="Trips" />);
    expect(screen.queryByLabelText("About Trips")).toBeNull();
    await rerender(<CardHeader title="Trips" info={{ text: TEXT }} />);
    expect(screen.getByLabelText("About Trips")).toBeTruthy();
  });

  it("Toggle offers an About action to screen readers and keeps activate", async () => {
    const onChange = jest.fn();
    await render(<Toggle label="Arrival call" value={false} onChange={onChange} info={{ text: TEXT }} />);
    const row = screen.getByRole("switch");
    await fireEvent(row, "accessibilityAction", { nativeEvent: { actionName: "info" } });
    expect(screen.getByText(TEXT)).toBeTruthy();
    await fireEvent(row, "accessibilityAction", { nativeEvent: { actionName: "activate" } });
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
