/// <reference types="jest" />
/// <reference types="node" />
/**
 * Phase 5: the transport engineer and developer portals open every web URL they own (plus the app-only detail
 * screens), keep ≤ 5 tabs whose folders exist, and stay inside their own portal.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { renderRouter, screen, testRouter } from "expo-router/testing-library";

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

const routes: Record<string, any> = Object.fromEntries(
  routeFiles(APP)
    .map((p) => [relative(APP, p).replace(/\.tsx$/, ""), p] as const)
    .filter(([r]) => r !== "+html")
    .map(([r, p]) => [r, r.endsWith("_layout") || r === "index" ? require(p) : () => null])
);

describe("engineer and developer tabs", () => {
  it.each([
    ["transport_engineer", "engineer"],
    ["developer", "developer"],
  ] as const)("%s has at most 5 tabs and every tab folder exists", (role, folder) => {
    expect(PORTAL_TABS[role].length).toBeLessThanOrEqual(5);
    for (const t of PORTAL_TABS[role]) expect(existsSync(join(APP, folder, t.group))).toBe(true);
  });
});

describe("web URLs open in the app", () => {
  it.each([
    "/engineer",
    "/engineer/cameras",
    "/engineer/cameras/12",
    "/engineer/cameras/12/seats",
    "/engineer/data-sources",
    "/engineer/esp32",
    "/engineer/bus-displays",
    "/engineer/rfid",
    "/engineer/rfid-readers",
    "/engineer/transit",
    "/engineer/settings",
    "/engineer/help",
  ])("transport engineer opens %s", async (url) => {
    mockUser = { id: "u1", role: "transport_engineer" };
    await renderRouter(routes, { initialUrl: url });
    expect(screen).toHavePathname(url);
  });

  it.each([
    "/developer",
    "/developer/errors/server-1a2b3c4d",
    "/developer/devices",
    "/developer/bus-display-setup",
    "/developer/display-check",
    "/developer/settings",
    "/developer/help",
  ])("developer opens %s", async (url) => {
    mockUser = { id: "u1", role: "developer" };
    await renderRouter(routes, { initialUrl: url });
    expect(screen).toHavePathname(url);
  });

  it("door display setup moved from the engineer to the developer", () => {
    expect(routes["engineer/(devices)/bus-display-setup"]).toBeUndefined();
    expect(routes["developer/(devices)/bus-display-setup"]).toBeDefined();
    expect(PORTAL_TABS.developer.map((t) => t.group)).toEqual(["(home)", "(devices)", "(account)"]);
  });

  it("an engineer cannot open the developer inbox", async () => {
    mockUser = { id: "u1", role: "transport_engineer" };
    await renderRouter(routes, { initialUrl: "/engineer" });
    await expect(testRouter.push("/developer")).rejects.toThrow();
    expect(screen).toHavePathname("/engineer");
  });
});
