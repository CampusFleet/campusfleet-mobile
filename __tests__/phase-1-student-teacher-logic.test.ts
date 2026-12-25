/// <reference types="jest" />
/**
 * Phase 1 pure logic: bus pass colour and QR, self-scan parser, onboarding checks, teacher timetable,
 * commute polling and texts, radar ETA, response schemas (no trip ids get through), guides.
 */
import { RideSchema, RideLiveSchema } from "@/features/shared/schemas";
import { awayText, rideLiveDelayMs } from "@/features/shared/commute/logic";
import { boardingWays, joinWays, stepsFor, studentGuide, teacherGuide, visible } from "@/features/shared/guides";
import { clockOffsetMs, colourAt, parseBusQr, passQrValue, passStillValid } from "@/features/student/pass";
import { emailStudentId, EMPTY_FORM, formProblems, phoneError, realPhone, realText, sectionsFor } from "@/features/student/onboardingForm";
import { etaToStop } from "@/features/student/radar";
import { applyPreset, buildScheduleMap, daysMissingBus, keyOf, payloadFor, turnDayOn } from "@/features/teacher/schedule";
import { faceSteps, pickPictureSize } from "@/features/student/components/FaceCaptureLogic";

const ALL = { faceId: true, rfid: true, dynamicQr: true };
const NONE = { gps: false, faceId: false, rfid: false, dynamicQr: false };

describe("bus pass", () => {
  it("shows the colour of the current server second and nothing outside the feed", () => {
    const feed = { serverNow: 10_000_000, from: 10_000, colours: ["#a", "#b", "#c"] };
    expect(colourAt(feed, 10_001_500, 0)).toBe("#b");
    expect(colourAt(feed, 10_003_100, 0)).toBeNull();
    expect(colourAt(null, 10_001_500, 0)).toBeNull();
    // Phone clock 2 s ahead of the server: offset makes it pick the server's second.
    const offset = clockOffsetMs(10_000_000, 10_001_900, 10_002_100);
    expect(offset).toBe(2_000);
    expect(colourAt(feed, 10_003_500, offset)).toBe("#b");
  });

  it("puts exactly the signed fields in the QR", () => {
    expect(JSON.parse(passQrValue({ type: "DYNAMIC_PASS", studentId: "s1", window: 5, sig: "abc" }))).toEqual({ type: "DYNAMIC_PASS", studentId: "s1", window: 5, sig: "abc" });
  });

  it("treats a cached pass as valid only within one minute window either side", () => {
    const w = Math.floor(1_000_000_000 / 60_000);
    expect(passStillValid(w, 1_000_000_000)).toBe(true);
    expect(passStillValid(w, 1_000_000_000 + 60_000)).toBe(true);
    expect(passStillValid(w, 1_000_000_000 + 3 * 60_000)).toBe(false);
  });
});

describe("bus QR self-scan parser", () => {
  it("reads the rolling bus screen URI and sends it as scanned", () => {
    expect(parseBusQr("cf://b/42?t=123&k=tok")).toEqual({ ok: true, code: "cf://b/42?t=123&k=tok", kind: "door" });
  });
  it("treats the retired door poster, seat stickers, busId links and plain bus numbers as retired", () => {
    for (const raw of ['{"busId":7,"seat":"A3"}', '{"type":"BUS_QR","b":7}', '{"type":"SEAT_QR","seat":"A3"}', "https://x.app/portal?busId=12", "Bus 37", "37"]) {
      expect(parseBusQr(raw)).toEqual({ ok: false, reason: "RETIRED_CODE" });
    }
  });
  it("refuses other codes as not a check-in QR", () => {
    expect(parseBusQr('{"type":"DYNAMIC_PASS","studentId":"s"}')).toEqual({ ok: false, reason: "INVALID_CODE" });
    expect(parseBusQr("hello")).toEqual({ ok: false, reason: "INVALID_CODE" });
  });
});

describe("onboarding form", () => {
  it("never keeps sample data as real values", () => {
    expect(realText("Campus Desk")).toBe("");
    expect(realPhone("+91 0000000000")).toBe("");
    expect(phoneError("+91 0000000000")).toBe("Enter a real phone number");
    expect(phoneError("+91 98765 43210")).toBeNull();
  });
  it("lists what is still needed", () => {
    const p = formProblems(EMPTY_FORM);
    expect(p.details).toContain("full name");
    expect(p.home).toEqual(["home location", "pickup stop"]);
  });
  it("offers only real sections for the cascade and campus", () => {
    const academic = {
      courses: [],
      branches: [],
      specializations: [],
      classes: [
        { id: "c1", name: "A", campus_id: "k1", course_id: null, branch_id: null, specialization_id: "sp", semester: "3", semester_num: 3, section: "A", section_name: null, is_active: true },
        { id: "c2", name: "B", campus_id: "k2", course_id: null, branch_id: null, specialization_id: "sp", semester: "3", semester_num: 3, section: "B", section_name: null, is_active: true },
        { id: "c3", name: "C", campus_id: "k1", course_id: null, branch_id: null, specialization_id: "sp", semester: "3", semester_num: 3, section: "C", section_name: null, is_active: false },
      ],
    };
    expect(sectionsFor(academic, { specializationId: "sp", semester: "3", campusId: "k1" }).map((c) => c.id)).toEqual(["c1"]);
  });
  it("reads a student id from a college email", () => {
    expect(emailStudentId("2301234567@uni.edu")).toBe("2301234567");
    expect(emailStudentId("asha@uni.edu")).toBe("");
  });
});

describe("face capture", () => {
  it("turns to the challenge side first, then the other side", () => {
    const s = faceSteps("LEFT");
    expect(s).toHaveLength(6);
    expect(s[1]).toMatch(/left/);
    expect(s[2]).toMatch(/right/);
  });
  it("picks a small picture size so frames stay under the server limit", () => {
    expect(pickPictureSize(["4000x3000", "1280x720", "640x480", "320x240"])).toBe("640x480");
    expect(pickPictureSize(["Photo", "High", "Medium", "Low"])).toBe("Medium");
    expect(pickPictureSize([])).toBeUndefined();
  });
});

describe("teacher timetable", () => {
  const data = {
    classes: [
      { id: "c1", name: "CSE A", course: "", semester: "", section: "", isPrimary: true, studentCount: 3, activeCommuters: 2 },
      { id: "c2", name: "CSE B", course: "", semester: "", section: "", isPrimary: false, studentCount: 1, activeCommuters: 1 },
    ],
    shifts: [
      { id: "m", name: "Morning", type: "MORNING", start_time: "07:30", end_time: "09:00", direction: "HOME_TO_CAMPUS" },
      { id: "a", name: "Afternoon", type: "AFTERNOON", start_time: "13:00", end_time: "14:00", direction: "CAMPUS_TO_HOME" },
      { id: "e", name: "Evening", type: "EVENING", start_time: "17:00", end_time: "18:30", direction: "CAMPUS_TO_HOME" },
    ],
    schedules: [{ class_id: "c1", day_of_week: "MONDAY", incoming_shift_id: null, outgoing_shift_id: null, is_today_off: true, notes: "Holiday" }],
  };
  it("keeps saved days and fills a standard week for the rest", () => {
    const m = buildScheduleMap(data);
    expect(m[keyOf("c1", "MONDAY")]).toMatchObject({ off: true, notes: "Holiday" });
    expect(m[keyOf("c1", "TUESDAY")]).toMatchObject({ incoming: "m", outgoing: "e", off: false });
    expect(m[keyOf("c1", "SATURDAY")]).toMatchObject({ outgoing: "a" });
    expect(m[keyOf("c1", "SUNDAY")]).toMatchObject({ off: true });
  });
  it("applies presets to one or all classes", () => {
    const m = applyPreset(buildScheduleMap(data), ["c1", "c2"], "ALL_OFF", data.shifts);
    expect(payloadFor(m, "c2").every((d) => d.is_today_off && !d.incoming_shift_id)).toBe(true);
  });
  it("fills usual shifts when a day is turned on and flags days with no bus", () => {
    const m = buildScheduleMap(data);
    expect(turnDayOn(m, "c1", "MONDAY", data.shifts)).toMatchObject({ off: false, incoming: "m", outgoing: "e" });
    const broken = { ...m, [keyOf("c1", "WEDNESDAY")]: { incoming: null, outgoing: null, off: false, notes: "" } };
    expect(daysMissingBus(broken, "c1")).toEqual(["Wednesday"]);
  });
});

const baseRide = {
  hasRide: true,
  busNumber: 37,
  shiftName: "Morning Pick-Up",
  tripDate: "2026-12-01",
  departureTime: "07:30",
  arrivalTime: "08:30",
  direction: "HOME_TO_CAMPUS",
  routeName: "Ganna Center",
  stops: [
    { id: "s1", name: "Gate", latitude: 12.9, longitude: 77.5, order: 1, plannedTime: "07:30" },
    { id: "s2", name: "Market", latitude: 12.95, longitude: 77.55, order: 2, plannedTime: "07:45" },
  ],
  myStopId: "s2",
  conductor: { name: "Ravi", phone: "+911234567890" },
};

describe("ride data", () => {
  it("drops trip ids and codes even if a server sends them", () => {
    const r = RideSchema.parse({ ...baseRide, tripId: "T-1", tripCode: "AB12", studentId: "x" });
    expect(r).not.toHaveProperty("tripId");
    expect(r).not.toHaveProperty("tripCode");
    expect(r.busNumber).toBe("37");
  });
  it("polls like the web: faster when live, slow once ended", () => {
    const r = () => 0;
    expect(rideLiveDelayMs({ status: "IN_PROGRESS", bus: null }, "commute", r)).toBe(15_000);
    expect(rideLiveDelayMs({ status: "SCHEDULED", bus: null }, "radar", r)).toBe(25_000);
    expect(rideLiveDelayMs({ status: "COMPLETED", bus: null }, "commute", r)).toBe(300_000);
  });
  it("estimates minutes to the student's stop from fresh GPS only", () => {
    const ride = RideSchema.parse(baseRide);
    const live = RideLiveSchema.parse({ status: "IN_PROGRESS", currentStopIndex: 0, delayMinutes: 0, boarded: false, bus: { latitude: 12.9, longitude: 77.5, speedKmh: 30, headingDeg: 0, ageSeconds: 10 } });
    const eta = etaToStop(live, ride)!;
    expect(eta.km).toBeGreaterThan(7);
    expect(eta.mins).toBeGreaterThan(10);
    expect(etaToStop({ ...live, bus: { ...live.bus!, ageSeconds: 999 } }, ride)).toBeNull();
    expect(etaToStop({ ...live, boarded: true }, ride)).toBeNull();
  });
  it("explains a paused regular ride without ids", () => {
    const text = awayText({ title: "Fest", originCampusName: "Main", destinationCampusName: "North", returnDate: null, returnDepartureTime: null, pausedScopes: ["FULL_DAY"] }, false);
    expect(text).toBe("Main → North. Your regular daily bus is paused today. Paused regular rides are never charged.");
  });
});

describe("guides", () => {
  it("builds boarding steps from the campus's methods only", () => {
    expect(joinWays(boardingWays(ALL))).toBe("tap “Mark me on the bus” at your bus, look at the bus camera, scan the bus door screen or tap your RFID card");
    const board = studentGuide.tasks.find((t) => t.id === "board")!;
    const none = stepsFor(board, { locks: NONE });
    expect(none.some((s) => /Face ID|RFID|door screen|Mark me on the bus/.test(s))).toBe(false);
    // The always-on backups are listed whatever the settings.
    expect(none.some((s) => /conductor's QR/.test(s))).toBe(true);
    expect(none.some((s) => /Show my bus pass/.test(s))).toBe(true);
    expect(visible(studentGuide.tasks, { locks: NONE }).some((t) => t.id === "bus-face-scan" || t.id === "gps-check-in")).toBe(false);
    // GPS check-in is the first task when on (missing gps = on).
    expect(visible(studentGuide.tasks, { locks: ALL })[0].id).toBe("gps-check-in");
    expect(stepsFor(board, { locks: ALL })[1]).toMatch(/Mark me on the bus/);
  });
  it("never sends students to the retired door poster or seat stickers", () => {
    const text = JSON.stringify(studentGuide.tasks.map((t) => [t.title, t.summary, stepsFor(t, { locks: ALL })]));
    expect(text).not.toMatch(/door QR|seat QR|QR on the door|door or your seat|sticker|poster/i);
  });
  it("links only to the role's own portal and never mentions trip ids", () => {
    for (const [guide, prefix] of [[studentGuide, "/portal"], [teacherGuide, "/teacher"]] as const) {
      for (const t of guide.tasks) if (t.tryHref) expect(t.tryHref.startsWith(prefix)).toBe(true);
      expect(JSON.stringify(guide)).not.toMatch(/trip ?(id|code)/i);
    }
  });
});
