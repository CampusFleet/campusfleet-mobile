/// <reference types="jest" />
/** Pure helpers of the transport admin portal (src/features/transport-admin/lib). */
import { buildCorridorSave, draftStopsOf, isCampusTerminalStop, moveStop, newStopCode, type DraftStop } from "@/features/transport-admin/lib/corridor";
import { affectedRoutes, assignmentsOf, busesNeeded, diffAssignments, moveBus, replacementsOf, routeHealth } from "@/features/transport-admin/lib/fleet-board";
import { dayLabel, formatTime, isDate, isTime, toCsv } from "@/features/transport-admin/lib/format";
import { transportAdminGuide } from "@/features/transport-admin/lib/guide";
import { patchSeatMap, seatsFromMap, templateSeatMap } from "@/features/transport-admin/lib/seat-map";
import { dayState, groupByRoute, groupByShift, sortByBus } from "@/features/transport-admin/lib/trip-drill";
import type { Campus, FleetRun, Route, Stop, ValidationLocks } from "@/features/transport-admin/types";

const campus: Campus = { id: "c1", name: "Bhimtal", code: "BHM", latitude: 29.22, longitude: 79.51, geofenceRadiusMeters: 100 };
const stop = (id: string, lat: number, lng: number, extra: Partial<Stop> = {}): Stop => ({ id, name: `Stop ${id}`, code: id.toUpperCase(), latitude: lat, longitude: lng, landmark: "", geofenceRadiusMeters: 80, campusId: "c1", ...extra });

describe("corridor save (phone Route Studio)", () => {
  const terminal = stop("t", 29.2201, 79.5101, { code: "BHM", name: "Bhimtal Terminal" });
  const a = stop("a", 29.3, 79.6);
  const b = stop("b", 29.28, 79.58);
  const route: Route = {
    id: "rt_1",
    code: "R1",
    name: "Route 1",
    description: "A, B",
    routeKind: "COMMUTER",
    color: "#ff0000",
    isActive: true,
    totalDistanceKm: 12,
    estimatedDurationMins: 30,
    campusId: "c1",
    stops: [
      { stopId: "t", stopOrder: 3, arrivalOffsetMinutes: 30, bufferTimeMinutes: 2, stop: terminal },
      { stopId: "a", stopOrder: 1, arrivalOffsetMinutes: 0, bufferTimeMinutes: 2, stop: a },
      { stopId: "b", stopOrder: 2, arrivalOffsetMinutes: 10, bufferTimeMinutes: 3, stop: b },
    ],
  };

  it("finds the campus terminal by code or distance", () => {
    expect(isCampusTerminalStop(terminal, campus)).toBe(true);
    expect(isCampusTerminalStop(a, campus)).toBe(false);
  });

  it("edits a route's stops in order without the campus terminal", () => {
    const d = draftStopsOf(route, campus);
    expect(d.map((s) => s.id)).toEqual(["a", "b"]);
    expect(d[1].dwellMinutes).toBe(3);
  });

  it("appends the existing campus terminal and sends only changed stops", () => {
    const d = draftStopsOf(route, campus);
    d[1] = { ...d[1], name: "Renamed B" };
    const body = buildCorridorSave({ routeId: "rt_1", name: "Route 1", code: "R1", campus, restZoneId: "rz1", stops: d, catalog: [terminal, a, b], distanceKm: 14.2, durationMins: 40, color: route.color, description: route.description });
    const stops = body.stops as { stopId: string; stopOrder: number }[];
    expect(stops.map((s) => s.stopId)).toEqual(["a", "b", "t"]);
    expect(stops.map((s) => s.stopOrder)).toEqual([1, 2, 3]);
    expect(body.newStops).toBeUndefined();
    expect((body.stopUpdates as { id: string; name: string }[]).map((u) => [u.id, u.name])).toEqual([["b", "Renamed B"]]);
    expect(body).toMatchObject({ id: "rt_1", routeKind: "COMMUTER", campusId: "c1", restZoneId: "rz1", totalDistanceKm: 14.2, estimatedDurationMins: 40, color: "#ff0000", description: "A, B" });
  });

  it("creates a draft terminal and new stops with temp ids for a campus without one", () => {
    const draft: DraftStop = { id: "studio-stop-1", name: "New", code: newStopCode(1), latitude: 29.31, longitude: 79.61, landmark: "", isBusMergeStop: false };
    const body = buildCorridorSave({ routeId: null, name: "New route", code: "R9", campus, restZoneId: null, stops: [draft], catalog: [a], distanceKm: null, durationMins: null });
    expect(body.id).toBeUndefined();
    const ns = body.newStops as { tempId: string }[];
    expect(ns.map((s) => s.tempId)).toEqual(["campus-stop-c1", "studio-stop-1"]);
    expect((body.stops as { stopId: string }[]).map((s) => s.stopId)).toEqual(["studio-stop-1", "campus-stop-c1"]);
    expect(body.totalDistanceKm).toBeUndefined();
    expect(newStopCode(1)).toBe("ST-101");
  });

  it("moves a stop up and down within bounds", () => {
    expect(moveStop([1, 2, 3], 1, -1)).toEqual([2, 1, 3]);
    expect(moveStop([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });
});

describe("bus routes board", () => {
  const buses = [
    { id: 1, routeId: "r1", capacity: 40, status: "ACTIVE" },
    { id: 2, routeId: null, capacity: 50, status: "ACTIVE" },
  ];
  it("swaps a picked bus into another bus's place and pairs the replacement", () => {
    const saved = assignmentsOf(buses);
    const draft = moveBus(saved, 2, "r1", 1);
    expect(draft).toEqual({ 1: null, 2: "r1" });
    const changes = diffAssignments(saved, draft);
    expect(changes).toEqual([
      { busId: 1, from: "r1", to: null },
      { busId: 2, from: null, to: "r1" },
    ]);
    expect(affectedRoutes(changes)).toEqual(["r1"]);
    expect(replacementsOf(changes)).toEqual([{ out: 1, in: 2, route: "r1" }]);
  });
  it("needs riders × 1.1 ÷ average seats buses", () => {
    expect(busesNeeded(0, 40)).toBe(0);
    expect(busesNeeded(80, 40)).toBe(3);
    expect(busesNeeded(10, null)).toBeNull();
    expect(routeHealth(80, 3, 1).text).toBe("Needs 2 more buses");
  });
});

describe("seat map", () => {
  it("builds the old grid as a template and drops removed seats that no longer exist", () => {
    const map = templateSeatMap({ capacity: 41, seatLayout: "2x2", totalRows: 10 });
    expect(seatsFromMap(map)).toHaveLength(41);
    const narrowed = patchSeatMap({ ...map, removed: ["10M", "1A"] }, { backBench: false });
    expect(narrowed.removed).toEqual(["1A"]);
  });
});

describe("trips drill-down", () => {
  const run = (tripId: string, shiftId: string, start: string, routeId: string, bus: number): FleetRun => ({
    tripId,
    status: "SCHEDULED",
    bus: { id: bus, number: bus, registrationNo: null, capacity: 40 },
    routeName: `Route ${routeId}`,
    routeId,
    shiftId,
    shift: { name: `Shift ${shiftId}`, start, end: null, direction: "HOME_TO_CAMPUS" },
    driverName: null,
    conductorName: null,
    riders: { assigned: 10, boarded: 2, absent: 1 },
  });
  const runs = [run("t1", "s2", "16:00", "r1", 5), run("t2", "s1", "07:30", "r2", 3), run("t3", "s1", "07:30", "r1", 1)];
  it("groups shifts by start time, routes by name and buses by number", () => {
    expect(groupByShift(runs).map((g) => g.key)).toEqual(["s1", "s2"]);
    expect(groupByShift(runs)[0].riders).toBe(20);
    expect(groupByRoute(groupByShift(runs)[0].runs).map((g) => g.key)).toEqual(["r1", "r2"]);
    expect(sortByBus(runs).map((r) => r.tripId)).toEqual(["t3", "t2", "t1"]);
  });
  it("labels dates", () => {
    expect(dayLabel("2026-12-15", "2026-12-15")).toBe("Today");
    expect(dayLabel("2026-12-16", "2026-12-15")).toBe("Tomorrow");
    expect(dayState({ date: "2026-12-14", runs: 3, completed: 3, inProgress: 0 }, "2026-12-15").label).toBe("All done");
  });
});

describe("formatting", () => {
  it("formats times without ever showing Invalid Date", () => {
    expect(formatTime("07:05:00")).toBe("7:05 AM");
    expect(formatTime("13:30")).toBe("1:30 PM");
    expect(formatTime(null)).toBe("Not set");
    expect(formatTime("nonsense")).toBe("Not set");
  });
  it("validates typed times and dates", () => {
    expect(isTime("07:30")).toBe(true);
    expect(isTime("7:30")).toBe(false);
    expect(isDate("2026-02-30")).toBe(false);
    expect(isDate("2026-12-31")).toBe(true);
  });
  it("escapes CSV cells", () => {
    expect(toCsv(["a", "b"], [["x,y", 'say "hi"']])).toBe('a,b\n"x,y","say ""hi"""');
  });
});

describe("help guide", () => {
  const locks: ValidationLocks = { gps: false, gpsRadiusM: 100, faceId: true, faceIdBusIds: [], rfid: false, dynamicQr: false, dynamicQrBusIds: [] };
  it("builds boarding steps from the live locks", () => {
    const g = transportAdminGuide(locks);
    expect(g.tasks.find((t) => t.id === "suspend-student")!.steps.join(" ")).toContain("Face ID stops working");
    const all = transportAdminGuide({ ...locks, gps: true, dynamicQr: true });
    expect(all.tasks.find((t) => t.id === "suspend-student")!.steps.join(" ")).toContain("GPS check-in, Face ID or ESP32 door display stop working");
    expect(all.welcome.find((w) => w.title === "Boarding checks")!.body).toBe(
      "Right now students tap “Mark me on the bus” at their bus, look at the bus camera or scan the bus door screen. Your transport engineer sets this."
    );
  });
  it("never shows retired door posters or seat QR stickers", () => {
    const text = JSON.stringify(transportAdminGuide({ ...locks, dynamicQr: true }));
    expect(text).not.toMatch(/poster|seat QR|sticker|bus door QR/i);
  });
  it("words the bus board steps for the phone (tap, not drag and drop)", () => {
    const text = JSON.stringify(transportAdminGuide(locks).tasks.filter((t) => t.tryScreen === "bus-routes"));
    expect(text).not.toMatch(/drag|press and hold/i);
  });
});
