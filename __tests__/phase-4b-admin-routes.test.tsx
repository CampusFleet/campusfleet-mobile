/// <reference types="jest" />
/// <reference types="node" />
/**
 * Phase 4b: the admin and super admin portals open every web URL they own, keep ≤ 5 tabs whose folders exist,
 * and the retired /super-admin/approvals page lands on Inter-campus trips (like the web redirect).
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { renderRouter, screen } from "expo-router/testing-library";

let mockUser: { id: string; role: string } | null = null;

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

import { PORTAL_TABS } from "@/navigation/portals";

const APP = join(__dirname, "..", "src", "app");
function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f: string) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? routeFiles(p) : /\.tsx$/.test(f) ? [p] : [];
  });
}
const KEEP_REAL = new Set(["super-admin/(home)/approvals"]);
const routes: Record<string, any> = Object.fromEntries(
  routeFiles(APP)
    .map((p) => [relative(APP, p).replace(/\.tsx$/, ""), p] as const)
    .filter(([r]) => r !== "+html")
    .map(([r, p]) => [r, r.endsWith("_layout") || r === "index" || KEEP_REAL.has(r) ? require(p) : () => null])
);

describe("admin and super admin tabs", () => {
  it.each(["admin", "super_admin"] as const)("%s has at most 5 tabs and every tab folder exists", (role) => {
    const folder = role === "admin" ? "admin" : "super-admin";
    expect(PORTAL_TABS[role].length).toBeLessThanOrEqual(5);
    for (const t of PORTAL_TABS[role]) expect(existsSync(join(APP, folder, t.group))).toBe(true);
  });
});

describe("web URLs open in the app", () => {
  it.each(["/admin", "/admin/users", "/admin/zones", "/admin/salary", "/admin/maintenance", "/admin/audit", "/admin/settings", "/admin/help"])(
    "admin opens %s",
    async (url) => {
      mockUser = { id: "u1", role: "admin" };
      await renderRouter(routes, { initialUrl: url });
      expect(screen).toHavePathname(url);
    }
  );

  it.each([
    "/super-admin",
    "/super-admin/accounts",
    "/super-admin/campuses",
    "/super-admin/routes",
    "/super-admin/trips",
    "/super-admin/audit",
    "/super-admin/terms",
    "/super-admin/settings",
    "/super-admin/help",
  ])("super admin opens %s", async (url) => {
    mockUser = { id: "u1", role: "super_admin" };
    await renderRouter(routes, { initialUrl: url });
    expect(screen).toHavePathname(url);
  });

  it("sends the retired approvals page to inter-campus trips", async () => {
    mockUser = { id: "u1", role: "super_admin" };
    await renderRouter(routes, { initialUrl: "/super-admin/approvals" });
    expect(screen).toHavePathname("/super-admin/trips");
  });

  it("no longer has crew or manager screens in the admin portal", () => {
    // Alerts (notifications) stays: every role's Account screen links to its inbox.
    for (const s of ["scanner", "seat-map", "live", "map", "payments", "security", "late-requests"]) {
      expect(Object.keys(routes).some((r) => r.startsWith("admin/") && r.endsWith(`/${s}`))).toBe(false);
    }
  });
});
