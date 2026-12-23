/// <reference types="jest" />
/// <reference types="node" />
jest.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: null }) }));
import { appHref, portalHref } from "@/navigation/hrefs";

describe("portalHref", () => {
  it("builds paths inside the role's portal, like the website", () => {
    expect(portalHref("student", "wallet")).toBe("/portal/wallet");
    expect(portalHref("transport_admin", "live")).toBe("/transport-admin/live");
    expect(portalHref("transport_engineer")).toBe("/engineer");
    expect(portalHref(undefined, "qr")).toBe("/portal/qr");
  });
  it("uses the super admin's accounts page for users", () => {
    expect(portalHref("super_admin", "users")).toBe("/super-admin/accounts");
    expect(portalHref("admin", "users")).toBe("/admin/users");
  });
  it("adds params as a query string", () => {
    expect(portalHref("conductor", "map", { tripId: "t 1" })).toBe("/conductor/map?tripId=t+1");
  });
});

describe("appHref (links from push, email, web)", () => {
  it("opens paths in the user's own portal", () => {
    expect(appHref("/portal/qr", "student")).toBe("/portal/qr");
    expect(appHref("/conductor/seat-map?x=1", "conductor")).toBe("/conductor/seat-map?x=1");
  });
  it("never opens another role's portal", () => {
    expect(appHref("/admin/users", "student")).toBe("/portal");
    expect(appHref("/portal", "driver")).toBe("/driver");
  });
  it("accepts absolute website and app-scheme links", () => {
    expect(appHref("https://campusfleet.vercel.app/teacher/schedule", "teacher")).toBe("/teacher/schedule");
    expect(appHref("campusfleet://portal/wallet", "student")).toBe("/portal/wallet");
    expect(appHref("campusfleet:///portal/wallet", "student")).toBe("/portal/wallet");
  });
  it("falls back to home for empty, root, protocol-relative or unknown input", () => {
    expect(appHref(null, "student")).toBe("/portal");
    expect(appHref("/", "teacher")).toBe("/teacher");
    expect(appHref("//evil.example/x", "student")).toBe("/portal");
    expect(appHref("javascript:alert(1)", "student")).toBe("/portal");
  });
  it("maps the shared chat page into the portal", () => {
    expect(appHref("/chat", "teacher")).toBe("/teacher/chat");
  });
});

import { roleFitsThisApp, variantForRole } from "@/lib/app-variant";
describe("app variants", () => {
  it("puts students and teachers in CampusFleet and every other role in CampusFleet Staff", () => {
    expect(variantForRole("student")).toBe("student");
    expect(variantForRole("teacher")).toBe("student");
    expect(variantForRole(undefined)).toBe("student");
    for (const r of ["driver", "conductor", "transport_manager", "transport_admin", "admin", "super_admin", "transport_engineer", "developer"]) {
      expect(variantForRole(r)).toBe("staff");
    }
    expect(roleFitsThisApp("conductor", "student")).toBe(false);
    expect(roleFitsThisApp("conductor", "staff")).toBe(true);
  });
});
