/// <reference types="jest" />
import { auditMethodOf, countRiders, ridersOf, searchRiders, stopSummaries, tripPhase, tripSubtitle } from "@/features/crew/derive";
import { CrewDutySchema, RollCallTallySchema } from "@/features/crew/schemas";
import { matchOffline, scanTarget } from "@/features/conductor/scan";
import { seatModel } from "@/features/conductor/seats";
import type { PendingAttendanceEvent } from "@/lib/types";

const raw = {
  success: true,
  me: { name: "Ravi", role: "conductor", staffId: "st1" },
  trips: [],
  trip: {
    id: "t1",
    status: "SCHEDULED",
    startedAt: null,
    completedAt: null,
    currentStopIndex: 0,
    manifestLocked: false,
    bus: { id: 7, busNumber: 12, registrationNo: "KA01", capacity: 6, seatLayout: "2x2", totalRows: null, teacherSeatsCount: 1, seatMap: null },
    route: { id: "r1", name: "North", routeKind: "COMMUTER", direction: "HOME_TO_CAMPUS", stops: [{ stopId: "s1", order: 1, name: "Gate", latitude: 12.9, longitude: 77.6, arrivalOffsetMinutes: 0 }] },
    shift: { id: "sh1", name: "Morning", direction: "HOME_TO_CAMPUS", startTime: "07:30:00", endTime: "08:45:00", cutoffMinutes: 30 },
    driverName: "Dev",
    conductorName: "Ravi",
  },
  manifest: [
    { reservationId: "b1", studentId: "u1", fullName: "Asha Rao", studentIdCode: "22CS1", photoUrl: "", phone: null, className: "CS-A", boardingStopId: "s1", boardingStopName: "Gate", seat: "1B", status: "ASSIGNED", assignedBy: "AUTO", boardedAt: null, unlockedBy: null, roamingStatus: null, needsConfirmation: false, kind: "STUDENT" },
    { reservationId: "b2", studentId: "u2", fullName: "Bala K", studentIdCode: "22CS2", photoUrl: "", phone: "999", className: "CS-A", boardingStopId: "s1", boardingStopName: "Gate", seat: null, status: "BOARDED", assignedBy: "AUTO", boardedAt: "2026-12-01T02:00:00Z", unlockedBy: "QR", roamingStatus: null, needsConfirmation: false, kind: "STUDENT" },
    { reservationId: "b3", studentId: "u3", fullName: "Chitra", studentIdCode: "22CS3", photoUrl: "", phone: null, className: "", boardingStopId: "s1", boardingStopName: "Gate", seat: null, status: "ABSENT", assignedBy: "AUTO", boardedAt: null, unlockedBy: null, roamingStatus: null, needsConfirmation: false, kind: "STUDENT" },
  ],
  attendance: [{ id: "a1", studentId: "u2", method: "QR_SCAN", status: "BOARDED", verifiedBy: "Ravi", timestamp: "2026-12-01T02:00:00Z" }],
  departureAlert: null,
  pendingHaltRequests: 0,
  haltRequests: [],
  busLocation: null,
  pastStopAlerts: [],
};

describe("crew duty", () => {
  const duty = CrewDutySchema.parse(raw);

  it("parses the duty payload", () => {
    expect(duty.trip?.bus.busNumber).toBe(12);
    expect(duty.manifest).toHaveLength(3);
    expect(tripSubtitle(duty.trip)).toBe("Morning · 07:30–08:45 · North");
    expect(tripPhase(duty.trip)).toBe("NOT_STARTED");
  });

  it("counts riders like the web hub", () => {
    const c = countRiders(ridersOf(duty));
    expect(c).toMatchObject({ total: 3, onChart: 2, boarded: 1, outside: 1, absent: 1, unseated: 0 });
  });

  it("applies queued offline marks over the chart", () => {
    const q: PendingAttendanceEvent[] = [
      { clientEventId: "mob_1", tripId: "t1", studentId: "u1", studentName: "Asha Rao", status: "BOARDED", method: "MANUAL_SELECT", recordedAt: "2026-12-01T02:05:00Z" },
      { clientEventId: "mob_2", tripId: "other", studentId: "u3", studentName: "Chitra", status: "BOARDED", method: "MANUAL_SELECT", recordedAt: "2026-12-01T02:05:00Z" },
    ];
    const riders = ridersOf(duty, q);
    expect(riders.find((r) => r.studentId === "u1")).toMatchObject({ isBoarded: true, queued: true });
    expect(riders.find((r) => r.studentId === "u3")).toMatchObject({ isBoarded: false, queued: false });
    expect(countRiders(riders).boarded).toBe(2);
  });

  it("searches and groups by stop", () => {
    const riders = ridersOf(duty);
    expect(searchRiders(riders, "22cs2").map((r) => r.studentId)).toEqual(["u2"]);
    expect(stopSummaries(riders)).toEqual([{ id: "s1", name: "Gate", total: 3, boarded: 1 }]);
  });

  it("maps audit methods", () => {
    expect(auditMethodOf("FACE_GATE")).toBe("FACE_ID");
    expect(auditMethodOf("QR_SCAN")).toBe("QR_SCAN");
    expect(auditMethodOf("MANUAL_SELECT")).toBe("MANUAL");
  });

  it("builds the seat map with teacher seats and occupants", () => {
    const m = seatModel(duty.trip!, ridersOf(duty));
    expect(m.seats.slice(0, 2)).toEqual(["1A", "1B"]);
    const first = m.rows[0];
    expect(first.left[0]).toMatchObject({ code: "1A", state: "TEACHER" });
    expect(first.left[1]).toMatchObject({ code: "1B", state: "AWAITING" });
  });

  it("shows no made-up seats when capacity is unknown", () => {
    const t = { ...duty.trip!, bus: { ...duty.trip!.bus, capacity: 0, seatMap: null } };
    expect(seatModel(t, []).rows).toEqual([]);
  });
});

describe("offline scan matching", () => {
  const riders = ridersOf(CrewDutySchema.parse(raw));
  it("reads the student id from a signed pass, URL or plain code", () => {
    expect(scanTarget(JSON.stringify({ type: "DYNAMIC_PASS", studentId: "u1", window: 1, sig: "x" }))).toBe("u1");
    expect(scanTarget("https://campusfleet.vercel.app/verify/student?id=u2")).toBe("u2");
    expect(scanTarget(" 22CS1 ")).toBe("22CS1");
    expect(scanTarget("{not json")).toBe("");
  });
  it("accepts only riders on this run's chart", () => {
    expect(matchOffline(JSON.stringify({ studentId: "u1", window: 1, sig: "x" }), riders)).toMatchObject({ kind: "rider" });
    expect(matchOffline("22cs1", riders)).toMatchObject({ kind: "rider" });
    expect(matchOffline("b2", riders)).toMatchObject({ kind: "boarded" });
    expect(matchOffline(JSON.stringify({ studentId: "stranger", window: 1, sig: "x" }), riders)).toEqual({ kind: "unknown" });
  });
});

describe("roll call tally", () => {
  it("parses with defaults", () => {
    const t = RollCallTallySchema.parse({
      rollCall: { id: "rc1", status: "ACTIVE", round: 1, maxRounds: 2, canRemind: true, startedAt: "2026-12-01T02:00:00Z", startedBy: null, closesAt: null },
      counts: { IN_BUS: 1, COMING: 0, NOT_COMING: 0, NO_REPLY: 2, total: 3 },
      buckets: { IN_BUS: [{ studentId: "u2", name: "Bala", phone: null, answer: "IN_BUS", answeredAt: null, etaAt: null, locationOk: true, distanceM: 10, source: null, checkedIn: true }] },
      farAway: [],
      notCheckedIn: [],
      headcountWarning: null,
    });
    expect(t.buckets.NO_REPLY).toEqual([]);
    expect(t.buckets.IN_BUS[0].name).toBe("Bala");
  });
});
