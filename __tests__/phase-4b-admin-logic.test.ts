/// <reference types="jest" />
/**
 * Phase 4b: pure logic behind the admin and super admin screens (role rules, CSV export, corridor payload,
 * trip dates, help links). Screens are not rendered here; routes.test.tsx covers navigation.
 */
import { roleChoices } from "@/core/roles";
import { firstRefusal, isAllCampusRole } from "@/features/admin/accounts/roles";
import { maintenanceCsv } from "@/features/admin/maintenance/csv";
import { payoutDestination, payRoleLabel } from "@/features/admin/payroll/format";
import { screenOf } from "@/features/admin/help/links";
import { adminGuide } from "@/features/admin/help/guide";
import { superAdminGuide } from "@/features/super-admin/help/guide";
import { inr, isDay, isHm, todayIst } from "@/features/admin/shared/format";
import { buildRoutePayload, isCampusTerminalStop, resolveCampusTerminalStop } from "@/features/super-admin/routes/corridor";
import { addDaysToDate, defaultKeepBusBetweenDays, diffDays } from "@/features/super-admin/trips/dates";
import { entityLabel, relativeTime } from "@/features/admin/audit/format";
import type { Campus, MaintenanceRequest, Stop } from "@/features/admin/schemas";

describe("accounts role rules", () => {
  const admin = { userId: "a1", role: "admin" };
  it("lets an administrator give only roles below administrator", () => {
    expect(roleChoices("admin", "student")).not.toContain("admin");
    expect(roleChoices("admin", "student")).toContain("transport_admin");
  });
  it("explains why a role cannot be changed, in the server's words", () => {
    expect(firstRefusal(admin, { userId: "a1", currentRole: "student" }, ["teacher"])).toBe("You cannot change your own role. Ask someone above you.");
    expect(firstRefusal(admin, { userId: "x", currentRole: "admin" }, ["teacher"])).toBe("You cannot change the role of this person.");
  });
  it("gives super admins the top roles plus Student to take a top role away", () => {
    expect(roleChoices("super_admin", "admin")).toEqual(["super_admin", "admin", "developer", "student"]);
  });
  it("treats super admins and developers as all-campus", () => {
    expect(isAllCampusRole("developer")).toBe(true);
    expect(isAllCampusRole("admin")).toBe(false);
  });
});

describe("maintenance CSV", () => {
  it("quotes commas, quotes and new lines", () => {
    const row = { id: "1", serialNo: 7, item: 'Brake, "front"', status: "OPEN", vehicleNo: "UK07", defectDescription: "line1\nline2" } as MaintenanceRequest;
    const csv = maintenanceCsv([row]).split("\n");
    expect(csv[0]).toContain("S.No,Date,Vehicle No.");
    expect(csv.slice(1).join("\n")).toContain('"Brake, ""front"""');
    expect(csv.slice(1).join("\n")).toContain('"line1\nline2"');
  });
});

describe("payroll labels", () => {
  it("names roles and masked payout destinations, never inventing values", () => {
    expect(payRoleLabel("transport_manager")).toBe("Transport manager");
    expect(payRoleLabel("workshop_staff")).toBe("Workshop staff");
    expect(payoutDestination({ payoutMethod: "UPI", upiIdMasked: null, bankAccountMasked: null, bankName: null, bankIfsc: null })).toBe("UPI ID not set");
    expect(payoutDestination({ payoutMethod: "BANK_ACCOUNT", upiIdMasked: null, bankAccountMasked: "••••1234", bankName: "SBI", bankIfsc: "SBIN0000726" }, true)).toBe("SBI (IFSC SBIN0000726): ••••1234");
    expect(inr(null)).toBe("Not set");
    expect(inr(12000)).toBe("₹12,000");
  });
});

describe("inter-campus corridor payload", () => {
  const a: Campus = { id: "c-a", name: "Dehradun", code: "DDN", latitude: 30.27, longitude: 78.0, address: null, landmark: "Gate 1" };
  const b: Campus = { id: "c-b", name: "Bhimtal", code: "BTL", latitude: 29.34, longitude: 79.55, address: null, landmark: null };
  const terminalA: Stop = { id: "s-a", name: "DDN gate", code: "DDN", latitude: 30.2701, longitude: 78.0001, campusId: "c-a" };

  it("finds a campus terminal by code or distance, else drafts one", () => {
    expect(isCampusTerminalStop(terminalA, a)).toBe(true);
    expect(resolveCampusTerminalStop(a, [terminalA])).toEqual({ stop: terminalA, isDraft: false });
    const draft = resolveCampusTerminalStop(b, [terminalA]);
    expect(draft.isDraft).toBe(true);
    expect(draft.stop.id).toBe("campus-stop-c-b");
  });

  it("orders origin → stops → destination and creates missing stops", () => {
    const body = buildRoutePayload({
      name: "DDN ⇄ BTL",
      code: "IC-1",
      origin: a,
      destination: b,
      catalogStops: [terminalA],
      intermediate: [{ id: "studio-stop-x", name: "Haldwani", code: "HLD", latitude: 29.4, longitude: 79.5, isNew: true }],
      distanceKm: 280.4,
      durationMins: 360.6,
    });
    expect(body.stops.map((s) => s.stopId)).toEqual(["s-a", "studio-stop-x", "campus-stop-c-b"]);
    expect(body.stops[2].arrivalOffsetMinutes).toBe(361);
    expect(body.estimatedDurationMins).toBe(361);
    expect(body.newStops?.map((s) => s.tempId)).toEqual(["campus-stop-c-b", "studio-stop-x"]);
    // The new stop is nearer Bhimtal, so it belongs to that campus.
    expect(body.newStops?.[1].campusId).toBe("c-b");
    expect(body).not.toHaveProperty("id");
  });
});

describe("trip dates", () => {
  it("adds and diffs calendar days", () => {
    expect(addDaysToDate("2026-12-30", 3)).toBe("2027-01-02");
    expect(diffDays("2026-12-30", "2027-01-02")).toBe(3);
  });
  it("keeps the bus for same-day and overnight trips only", () => {
    expect(defaultKeepBusBetweenDays("2026-12-01", "2026-12-02")).toBe(true);
    expect(defaultKeepBusBetweenDays("2026-12-01", "2026-12-04")).toBe(false);
  });
  it("validates typed dates and times", () => {
    expect(isDay("2026-02-30")).toBe(true); // Date.parse rolls over; the server rejects impossible days
    expect(isDay("26-1-1")).toBe(false);
    expect(isHm("09:30")).toBe(true);
    expect(isHm("24:00")).toBe(false);
    expect(todayIst(Date.UTC(2026, 11, 31, 20, 0))).toBe("2027-01-01");
  });
});

describe("audit formatting", () => {
  it("labels entities and times", () => {
    expect(entityLabel("student_reservations")).toBe("Student reservations");
    const now = Date.UTC(2026, 0, 10, 12, 0);
    expect(relativeTime(new Date(now - 10_000).toISOString(), now)).toBe("just now");
    expect(relativeTime(new Date(now - 5 * 60_000).toISOString(), now)).toBe("5 min ago");
    expect(relativeTime(null, now)).toBe("Time not recorded");
  });
});

describe("help guides", () => {
  it("map web paths to screens in the same portal", () => {
    expect(screenOf("/admin/users")).toBe("users");
    expect(screenOf("/super-admin")).toBe("");
  });
  it("only link to screens the app has", () => {
    const admin = ["users", "zones", "salary", "maintenance", "audit", "help"];
    const superAdmin = ["accounts", "campuses", "trips", "routes", "audit", "help"];
    for (const t of [...adminGuide.tasks, ...adminGuide.welcome.map((w) => ({ tryHref: w.href }))]) {
      if (t.tryHref) expect(admin).toContain(screenOf(t.tryHref));
    }
    for (const t of [...superAdminGuide.tasks, ...superAdminGuide.welcome.map((w) => ({ tryHref: w.href }))]) {
      if (t.tryHref) expect(superAdmin).toContain(screenOf(t.tryHref));
    }
  });
});
