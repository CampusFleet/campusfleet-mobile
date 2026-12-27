/// <reference types="jest" />
/// <reference types="node" />
/**
 * Transport admin portal routes: every web page URL opens its app screen (real route tree and guards, screens
 * stubbed), the tabs stay within 5 and their folders exist.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { renderRouter, screen } from "expo-router/testing-library";
import { PORTAL_TABS } from "@/navigation/portals";

const mockUser = { id: "u1", role: "transport_admin" };

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { get expoConfig() { return { extra: { appVariant: "staff" } }; } },
}));
jest.mock("@/lib/auth-context", () => ({
  AuthProvider: ({ children }: any) => children,
  useAuth: () => ({ user: mockUser, loading: false }),
}));
jest.mock("@/api/query-client", () => ({ QueryProvider: ({ children }: any) => children }));
jest.mock("@/lib/update-context", () => ({ UpdateProvider: ({ children }: any) => children }));
jest.mock("@/components/UpdateBanner", () => ({ UpdateBanner: () => null }));
jest.mock("@/components/RingingModal", () => ({ RingingModal: () => null }));
jest.mock("@/lib/notification-links", () => ({ useNotificationLinks: () => {} }));
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { AppThemeProvider: ({ children }: any) => children, useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});

const APP = join(__dirname, "..", "src", "app");
function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f: string) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? routeFiles(p) : /\.tsx$/.test(f) ? [p] : [];
  });
}
const routes: Record<string, any> = Object.fromEntries(
  routeFiles(APP)
    .map((p) => [relative(APP, p).replace(/\.tsx$/, ""), p] as const)
    .filter(([r]) => r !== "+html")
    .map(([r, p]) => [r, r.endsWith("_layout") || r === "index" ? require(p) : () => null])
);

describe("transport admin tabs", () => {
  it("has at most 5 tabs, each with its folder", () => {
    const tabs = PORTAL_TABS.transport_admin;
    expect(tabs.length).toBeLessThanOrEqual(5);
    expect(tabs.map((t) => t.group)).toContain("(setup)");
    for (const t of tabs) expect(existsSync(join(APP, "transport-admin", t.group, "_layout.tsx"))).toBe(true);
  });
});

describe("transport admin web URLs open in the app", () => {
  it.each([
    "/transport-admin",
    "/transport-admin/live",
    "/transport-admin/shifts",
    "/transport-admin/trips",
    "/transport-admin/buses",
    "/transport-admin/bus-routes",
    "/transport-admin/routes",
    "/transport-admin/routes/corridors/rt_123",
    "/transport-admin/routes/corridors/create",
    "/transport-admin/routes/locations",
    "/transport-admin/crew",
    "/transport-admin/teachers",
    "/transport-admin/classes",
    "/transport-admin/academics/students",
    "/transport-admin/academics/reservations",
    "/transport-admin/billing",
    "/transport-admin/fuel",
    "/transport-admin/fuel-bill",
    "/transport-admin/student-trust",
    "/transport-admin/trust-settings",
    "/transport-admin/salary",
    "/transport-admin/demand",
    "/transport-admin/maintenance",
    "/transport-admin/esp32",
    "/transport-admin/rfid",
    "/transport-admin/audit",
    "/transport-admin/system/reports",
    "/transport-admin/system/users",
    "/transport-admin/settings",
    "/transport-admin/help",
    "/transport-admin/setup",
    "/transport-admin/trips/2026-12-15",
    "/transport-admin/trips/run/trip_1",
    "/transport-admin/live-run/trip_1",
  ])("%s", async (url: string) => {
    await renderRouter(routes, { initialUrl: url });
    expect(screen).toHavePathname(url);
  });
});
describe("STUDENT_TRUST_LOW push link", () => {
  it("opens the student's trust detail", async () => {
    await renderRouter(routes, { initialUrl: "/transport-admin/student-trust?student=s1" });
    expect(screen).toHavePathname("/transport-admin/student-trust");
    expect(screen).toHaveSearchParams({ student: "s1" });
  });
});
describe("fuel-drop push link", () => {
  it("opens the Fuel screen with the event", async () => {
    await renderRouter(routes, { initialUrl: "/transport-admin/fuel?tab=events&event=ev_1" });
    expect(screen).toHavePathname("/transport-admin/fuel");
    expect(screen).toHaveSearchParams({ tab: "events", event: "ev_1" });
  });
});
describe("retired seat QR page", () => {
  it("/transport-admin/buses/<id>/seat-qrs redirects to the bus list", async () => {
    const seatQrs = "transport-admin/(home)/buses/[busId]/seat-qrs";
    await renderRouter({ ...routes, [seatQrs]: require(join(APP, `${seatQrs}.tsx`)) }, { initialUrl: "/transport-admin/buses/7/seat-qrs" });
    expect(screen).toHavePathname("/transport-admin/buses");
  });
  it("has no seat QR screen in the feature folder", () => {
    expect(existsSync(join(__dirname, "..", "src", "features", "transport-admin", "screens", "SeatQrsScreen.tsx"))).toBe(false);
  });
});
