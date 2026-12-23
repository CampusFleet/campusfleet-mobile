/// <reference types="jest" />
/// <reference types="node" />
/**
 * Phase 1 routes: every student and teacher web page opens at the same path in the app, inside the right portal,
 * and the guides' "Try it" links point at real route files. Screens are stubbed (navigation only).
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { renderRouter, screen } from "expo-router/testing-library";
import { studentGuide, teacherGuide } from "@/features/shared/guides";
import { PORTAL_TABS } from "@/navigation/portals";

let mockUser: { id: string; role: string } | null = null;

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { get expoConfig() { return { extra: { appVariant: "student" } }; } },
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

/** Web path → is there an app route file for it (groups stripped)? */
function hasRoute(path: string): boolean {
  const clean = path.split("?")[0].replace(/\/$/, "");
  return Object.keys(routes).some((r) => {
    const url = "/" + r.split("/").filter((seg) => !/^\(.*\)$/.test(seg)).join("/");
    const norm = url.replace(/\/index$/, "") || "/";
    return norm === clean || norm.replace(/\[[^/]+\]/g, "x") === clean;
  });
}

describe("phase 1 web pages open at the same path", () => {
  it.each([
    "/portal",
    "/portal/onboarding",
    "/portal/plan",
    "/portal/payments",
    "/portal/wallet",
    "/portal/qr",
    "/portal/qr/show",
    "/portal/qr/scan",
    "/portal/radar",
    "/portal/tracker",
    "/portal/leave-early",
    "/portal/settings",
    "/portal/help",
    "/portal/notifications",
    "/portal/chat",
    "/portal/chat/bus-37",
  ])("student: %s", async (url: string) => {
    mockUser = { id: "u1", role: "student" };
    await renderRouter(routes, { initialUrl: url });
    expect(screen).toHavePathname(url);
  });

  it.each([
    "/teacher",
    "/teacher/attendance",
    "/teacher/commute",
    "/teacher/gate-passes",
    "/teacher/schedule",
    "/teacher/settings",
    "/teacher/help",
    "/teacher/notifications",
    "/teacher/chat",
    "/teacher/chat/class-cse-a",
  ])("teacher: %s", async (url: string) => {
    mockUser = { id: "u2", role: "teacher" };
    await renderRouter(routes, { initialUrl: url });
    expect(screen).toHavePathname(url);
  });
});

describe("phase 1 tabs and guides", () => {
  it("keeps 5 tabs or fewer and every tab folder exists", () => {
    for (const role of ["student", "teacher"] as const) {
      const portal = role === "student" ? "portal" : "teacher";
      expect(PORTAL_TABS[role].length).toBeLessThanOrEqual(5);
      for (const t of PORTAL_TABS[role]) expect(existsSync(join(APP, portal, t.group))).toBe(true);
    }
  });

  it("links every guide step to a real app screen", () => {
    const hrefs = [...studentGuide.tasks, ...teacherGuide.tasks].map((t) => t.tryHref).filter(Boolean) as string[];
    const welcome = [...studentGuide.welcome, ...teacherGuide.welcome].map((w) => w.href).filter(Boolean) as string[];
    for (const h of [...hrefs, ...welcome]) expect([h, hasRoute(h)]).toEqual([h, true]);
  });
});
