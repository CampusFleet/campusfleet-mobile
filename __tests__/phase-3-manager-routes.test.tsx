/// <reference types="jest" />
/// <reference types="node" />
/**
 * Phase 3: every transport manager web URL opens the same screen in the app (real route tree and layouts,
 * screens stubbed), and the portal keeps at most 5 tabs whose folders exist.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { renderRouter, screen } from "expo-router/testing-library";
import { PORTAL_TABS } from "@/navigation/portals";

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { get expoConfig() { return { extra: { appVariant: "staff" } }; } },
}));
jest.mock("@/lib/auth-context", () => ({
  AuthProvider: ({ children }: any) => children,
  useAuth: () => ({ user: { id: "u1", role: "transport_manager" }, loading: false }),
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
const PORTAL = join(APP, "transport-manager");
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

describe("transport manager portal", () => {
  it("has at most 5 tabs and every tab folder exists", () => {
    const tabs = PORTAL_TABS.transport_manager;
    expect(tabs.length).toBeLessThanOrEqual(5);
    for (const t of tabs) expect(existsSync(join(PORTAL, t.group))).toBe(true);
  });

  it.each([
    "/transport-manager",
    "/transport-manager/live",
    "/transport-manager/buses",
    "/transport-manager/buses/12",
    "/transport-manager/trips",
    "/transport-manager/combine-buses",
    "/transport-manager/scan",
    "/transport-manager/campus-qr",
    "/transport-manager/fuel",
    "/transport-manager/fuel-bill",
    "/transport-manager/student-trust",
    "/transport-manager/security",
    "/transport-manager/face-metrics",
    "/transport-manager/help",
    "/transport-manager/payments",
    "/transport-manager/map",
    "/transport-manager/seat-map",
    "/transport-manager/scanner",
    "/transport-manager/late-requests",
  ])("opens %s", async (url: string) => {
    await renderRouter(routes, { initialUrl: url });
    expect(screen).toHavePathname(url);
  });
  it("opens the STUDENT_TRUST_LOW push link /transport-manager/student-trust?student=<id>", async () => {
    await renderRouter(routes, { initialUrl: "/transport-manager/student-trust?student=s1" });
    expect(screen).toHavePathname("/transport-manager/student-trust");
    expect(screen).toHaveSearchParams({ student: "s1" });
  });
  it("opens the fuel bill push link /transport-manager/fuel?bill=<id>", async () => {
    await renderRouter(routes, { initialUrl: "/transport-manager/fuel?bill=b1" });
    expect(screen).toHavePathname("/transport-manager/fuel");
    expect(screen).toHaveSearchParams({ bill: "b1" });
  });
});
