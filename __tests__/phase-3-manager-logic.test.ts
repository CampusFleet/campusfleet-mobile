/// <reference types="jest" />
/** Phase 3 (transport manager): pure helpers and response schemas. */
import {
  boardingModeLabel,
  busLabel,
  faceCameraOn,
  freshnessLabel,
  gpsFreshness,
  hhmm,
  otherRunsFor,
  resolveLocks,
  runStatusLabel,
  shiftDate,
  todayIst,
} from "@/features/transport-manager/format";
import { busGpsLive, colourAt, filterBuses, fleetMarkers, needsAttention, resultFromFailure, runMatches, stopCounts } from "@/features/transport-manager/logic";
import { BusDirectorySchema, CrewDutySchema, DispatchBoardSchema, FleetLiveSchema, PaymentSubmissionsSchema } from "@/features/transport-manager/schemas";

const run = (over: Record<string, unknown> = {}) =>
  FleetLiveSchema.parse({
    runs: [
      {
        tripId: "t1",
        status: "SCHEDULED",
        currentStopIndex: 0,
        stopCount: 5,
        delayMinutes: 0,
        bus: { id: 7, number: "37", registrationNo: "UK04", capacity: 40 },
        routeName: "Haldwani",
        shift: { name: "Morning", start: "07:15", end: "09:00", direction: "HOME_TO_CAMPUS" },
        routeId: "r1",
        shiftId: "s1",
        driverId: "d1",
        conductorId: "c1",
        driverName: "Ravi",
        conductorName: "Anil",
        riders: { assigned: 30, boarded: 10, absent: 2 },
        gps: { latitude: 29.2, longitude: 79.5, speedKmh: 30, headingDeg: 0, ageSeconds: 30 },
        ...over,
      },
    ],
  }).runs[0];

describe("format", () => {
  it("labels run status like the web", () => {
    expect(runStatusLabel("IN_PROGRESS")).toBe("Running");
    expect(runStatusLabel("NO_SHOW")).toBe("No show");
    expect(runStatusLabel(null)).toBe("Not set");
  });
  it("grades GPS freshness (2 min live, 10 min weak)", () => {
    expect(gpsFreshness(120)).toBe("live");
    expect(gpsFreshness(121)).toBe("weak");
    expect(gpsFreshness(601)).toBe("offline");
    expect(gpsFreshness(null)).toBe("offline");
    expect(freshnessLabel(240)).toBe("Weak GPS · last 4 min ago");
  });
  it("handles dates in IST", () => {
    expect(todayIst(Date.UTC(2027, 0, 1, 20, 0))).toBe("2027-01-02");
    expect(shiftDate("2027-03-01", -1)).toBe("2027-02-28");
    expect(hhmm(7 * 3600 + 5 * 60)).toBe("07:05");
  });
  it("never doubles the word Bus", () => {
    expect(busLabel(12)).toBe("Bus 12");
    expect(busLabel("Bus 12")).toBe("Bus 12");
    expect(busLabel(null)).toBe("No bus");
  });
  it("reads the boarding mode from the fleet settings", () => {
    expect(resolveLocks("FACE_ID", null)).toEqual({ gps: true, gpsRadiusM: 100, faceId: true, faceIdBusIds: [], rfid: false, dynamicQr: false, dynamicQrBusIds: [] });
    expect(resolveLocks("DYNAMIC_QR", null).dynamicQr).toBe(true);
    expect(boardingModeLabel(resolveLocks("ALL", null))).toBe("All boarding checks");
    expect(boardingModeLabel(resolveLocks(null, { rfid: true }))).toBe("GPS check-in + RFID smart card");
    expect(boardingModeLabel(resolveLocks(null, { gps: false, faceId: true, faceIdBusIds: [3] }))).toBe("Face ID pilot");
    expect(boardingModeLabel(resolveLocks(null, { gps: false }))).toBe("Backups only");
    expect(faceCameraOn("RFID")).toBe(false);
    expect(faceCameraOn("ALL")).toBe(true);
  });
  it("warns when a person is on another run that day", () => {
    const runs = [run(), run({ tripId: "t2", shift: { name: "Evening", start: "16:00", end: null, direction: null } }), run({ tripId: "t3", status: "COMPLETED" })];
    expect(otherRunsFor(runs, "d1", "t1")).toEqual(["Bus 37 16:00"]);
    expect(otherRunsFor(runs, "", "t1")).toEqual([]);
  });
});

describe("live fleet", () => {
  it("shows one marker per bus, preferring the running run", () => {
    const m = fleetMarkers([run({ tripId: "a" }), run({ tripId: "b", status: "IN_PROGRESS" }), run({ tripId: "c", bus: null })]);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ id: 7, tripId: "b", label: "Bus 37", freshness: "live" });
  });
  it("counts delayed runs as not started", () => {
    expect(runMatches({ status: "DELAYED" }, "SCHEDULED")).toBe(true);
    expect(runMatches({ status: "DELAYED" }, "IN_PROGRESS")).toBe(false);
  });
  it("keeps a run without GPS and fills defaults", () => {
    const r = run({ gps: null, riders: undefined });
    expect(r.gps).toBeNull();
    expect(r.riders).toEqual({ assigned: 0, boarded: 0, absent: 0 });
  });
});

describe("bus monitor", () => {
  const dir = BusDirectorySchema.parse({
    migrationReady: true,
    buses: [
      { id: 1, busNumber: 12, registrationNo: "UK04 AB", routeName: "Ramnagar", driverName: "Ravi", gps: { latitude: 1, longitude: 1, speedKmh: 0, headingDeg: 0, ageSeconds: 60 }, mdvr: { configured: true, deviceIdNo: "1001" }, alerts: { active: 2, critical: 1 } },
      { id: 2, busNumber: 14, registrationNo: "UK04 CD", gps: null, mdvr: { configured: false } },
    ],
  });
  it("filters and searches like the web", () => {
    expect(filterBuses(dir.buses, "GPS_LIVE", "").map((b) => b.id)).toEqual([1]);
    expect(filterBuses(dir.buses, "MDVR_READY", "").map((b) => b.id)).toEqual([1]);
    expect(filterBuses(dir.buses, "ALERTS", "").map((b) => b.id)).toEqual([1]);
    expect(filterBuses(dir.buses, "ALL", "cd").map((b) => b.id)).toEqual([2]);
    expect(filterBuses(dir.buses, "ALL", "1001").map((b) => b.id)).toEqual([1]);
    expect(busGpsLive(dir.buses[1])).toBe(false);
    expect(dir.buses[1].alerts).toEqual({ active: 0, critical: 0 });
  });
});

describe("dispatch board", () => {
  it("parses the board and rejects a broken one", () => {
    const ok = DispatchBoardSchema.safeParse({
      date: "2027-01-02",
      runs: [],
      buses: [{ id: 1, number: 37, registrationNo: null, capacity: 40, status: "ACTIVE", routeId: null }],
      drivers: [{ id: "d1", name: "Ravi" }],
      conductors: [{ id: "c1", name: "Anil", role: "conductor" }],
      routes: [{ id: "r1", name: "Haldwani" }],
      shifts: [{ id: "s1", name: "Morning", start: "07:15", end: "09:00", direction: "HOME_TO_CAMPUS" }],
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.buses[0].number).toBe("37");
    expect(DispatchBoardSchema.safeParse({ date: "x", runs: [] }).success).toBe(false);
  });
});

describe("a run", () => {
  it("counts riders to board per stop", () => {
    const duty = CrewDutySchema.parse({
      trip: null,
      manifest: [
        { reservationId: "1", studentId: "s1", fullName: "A", boardingStopId: "x", status: "ASSIGNED" },
        { reservationId: "2", studentId: "s2", fullName: "B", boardingStopId: "x", status: "BOARDED" },
        { reservationId: "3", studentId: "s3", fullName: "C", boardingStopId: "y", status: "ABSENT" },
      ],
    });
    const c = stopCounts(duty.manifest);
    expect(c.get("x")).toEqual({ waiting: 1, onBoard: 1 });
    expect(c.get("y")).toEqual({ waiting: 0, onBoard: 0 });
    expect(duty.haltRequests).toEqual([]);
  });
});

describe("fee payments", () => {
  it("flags Razorpay payments that did not activate a pass", () => {
    const list = PaymentSubmissionsSchema.parse({
      submissions: [
        { id: 1, status: "PENDING", transaction_id: "pay_123", amount: "4500" },
        { id: 2, status: "APPROVED", transaction_id: "pay_456" },
        { id: 3, status: null, transaction_id: "UTR999" },
      ],
    }).submissions;
    expect(list.map(needsAttention)).toEqual([true, false, false]);
    expect(list[0].amount).toBe(4500);
    expect(list[2].status).toBe("PENDING");
  });
});

describe("pass scanner", () => {
  it("picks the pass colour for the current second", () => {
    const feed = { serverNow: 0, from: 100, colours: ["#a", "#b", "#c"] };
    expect(colourAt(feed, 101_500, 0)).toBe("#b");
    expect(colourAt(feed, 103_000, 0)).toBeNull();
    expect(colourAt(null, 0, 0)).toBeNull();
  });
  it("maps server refusals to what the crew sees", () => {
    expect(resultFromFailure({ code: "NOT_YOUR_BUS", message: "You can only board students on the bus you crew today." }, "x", "t").status).toBe("WRONG_BUS");
    expect(resultFromFailure({ code: "ALREADY_BOARDED", student: { fullName: "Asha" } }, "x", "t")).toMatchObject({ status: "DUPLICATE", studentName: "Asha" });
    expect(resultFromFailure({}, "Do not board", "t")).toEqual({ status: "REJECTED", message: "Do not board", at: "t" });
  });
});
