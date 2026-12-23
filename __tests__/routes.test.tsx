/// <reference types="jest" />
/// <reference types="node" />
/**
 * The real route tree (src/app) with its real layouts, guards and tab stacks. Screens are stubbed so the test
 * checks navigation only: who lands where, and that no role can open another role's portal.
 */
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { renderRouter, screen, testRouter } from "expo-router/testing-library";

let mockUser: { id: string; role: string } | null = null;
let mockVariant: "student" | "staff" = "student";
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { get expoConfig() { return { extra: { appVariant: mockVariant } }; } },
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
/** Real layouts and root index; every other screen is a stub. `+html` is web-only and left out. */
const routes: Record<string, any> = Object.fromEntries(
  routeFiles(APP)
    .map((p) => [relative(APP, p).replace(/\.tsx$/, ""), p] as const)
    .filter(([r]) => r !== "+html")
    .map(([r, p]) => [r, r.endsWith("_layout") || r === "index" ? require(p) : () => null])
);

async function open(url: string) {
  await renderRouter(routes, { initialUrl: url });
}

describe("session guards", () => {
  it("sends a signed-out user to login", async () => {
    mockUser = null;
    await open("/portal");
    expect(screen).toHavePathname("/login");
  });

  it.each([
    ["student", "student", "/portal"],
    ["student", "teacher", "/teacher"],
    ["staff", "conductor", "/conductor"],
    ["staff", "driver", "/driver"],
    ["staff", "transport_manager", "/transport-manager"],
    ["staff", "transport_admin", "/transport-admin"],
    ["staff", "admin", "/admin"],
    ["staff", "super_admin", "/super-admin"],
    ["staff", "transport_engineer", "/engineer"],
    ["staff", "developer", "/developer"],
  ])("%s app opens the %s portal at %s", async (variant: string, role: string, home: string) => {
    mockVariant = variant as "student" | "staff";
    mockUser = { id: "u1", role };
    await open("/");
    expect(screen).toHavePathname(home);
  });

  it.each([
    ["student", "conductor", "/conductor"],
    ["student", "admin", "/admin/users"],
    ["staff", "student", "/portal"],
    ["staff", "teacher", "/teacher/schedule"],
  ])("%s app sends a %s to the wrong-app screen, even from %s", async (variant: string, role: string, url: string) => {
    mockVariant = variant as "student" | "staff";
    mockUser = { id: "u1", role };
    await open(url);
    expect(screen).toHavePathname("/wrong-app");
  });

  it("opens a deep link inside the user's own portal", async () => {
    mockVariant = "student";
    mockUser = { id: "u1", role: "student" };
    await open("/portal/wallet");
    expect(screen).toHavePathname("/portal/wallet");
  });

  it("does not open another role's portal", async () => {
    mockVariant = "student";
    mockUser = { id: "u1", role: "student" };
    await open("/portal");
    // testRouter.push asserts it arrived; the guard stops it, so it rejects and the user stays home.
    await expect(testRouter.push("/admin/users")).rejects.toThrow();
    expect(screen).toHavePathname("/portal");
  });
});
