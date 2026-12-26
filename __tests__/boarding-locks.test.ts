/// <reference types="jest" />
/**
 * Boarding-method settings (src/lib/boarding-locks.ts) against the rules in platform docs/BOARDING_LAYERS.md and
 * the web's lib/attendance/locks.ts + policy.tsx `boardingWays`.
 */
import {
  activeMethodCount,
  attendanceModeFor,
  boardingMethodNames,
  boardingWays,
  clampGpsRadius,
  cleanBusIds,
  DEFAULT_LOCKS,
  doorDisplayOnForBus,
  faceIdIsPilot,
  faceIdOnForBus,
  faceIdRequiredAtOnboarding,
  joinWays,
  NO_LOCKS,
  normalizeLocks,
  validationLocksSchema,
} from "@/lib/boarding-locks";
import { describeBoardingMethods } from "@/lib/format";
import { boardingWays as sharedGuideWays } from "@/features/shared/guides";
import { boardingCheckNames, boardingWays as adminWays } from "@/features/transport-admin/lib/locks";

const ALL = { gps: true, gpsRadiusM: 100, faceId: true, faceIdBusIds: [], rfid: true, dynamicQr: true, dynamicQrBusIds: [] };

describe("normalizeLocks", () => {
  it("turns GPS check-in on when the stored settings predate it", () => {
    expect(normalizeLocks({ faceId: true, rfid: false, dynamicQr: false })).toEqual({
      gps: true,
      gpsRadiusM: 100,
      faceId: true,
      faceIdBusIds: [],
      rfid: false,
      dynamicQr: false,
      dynamicQrBusIds: [],
    });
    expect(normalizeLocks({ gps: null }).gps).toBe(true);
    expect(normalizeLocks({ gps: false }).gps).toBe(false);
  });
  it("uses the legacy attendance mode when nothing is stored", () => {
    expect(normalizeLocks(null)).toEqual(DEFAULT_LOCKS);
    expect(normalizeLocks(undefined, "RFID")).toEqual({ ...DEFAULT_LOCKS, faceId: false, dynamicQr: false });
    expect(normalizeLocks(null, "DYNAMIC_QR")).toEqual({ ...DEFAULT_LOCKS, faceId: false, rfid: false });
    expect(normalizeLocks(null, "something-else")).toEqual(DEFAULT_LOCKS);
  });
  it("has no static QR: an old staticQr key is ignored and dynamicQr is the ESP32 door display", () => {
    const l = normalizeLocks({ staticQr: true, dynamicQr: false });
    expect(l).not.toHaveProperty("staticQr");
    expect(l.dynamicQr).toBe(false);
  });
  it("clamps the check-in distance to 30–300 m (default 100)", () => {
    expect(clampGpsRadius(10)).toBe(30);
    expect(clampGpsRadius(1000)).toBe(300);
    expect(clampGpsRadius(149.6)).toBe(150);
    expect(clampGpsRadius("80")).toBe(80);
    expect(clampGpsRadius(undefined)).toBe(100);
    expect(clampGpsRadius(-5)).toBe(100);
    expect(clampGpsRadius("abc")).toBe(100);
    expect(normalizeLocks({ gpsRadiusM: 5 }).gpsRadiusM).toBe(30);
  });
  it("cleans pilot bus ids: positive integers, unique, sorted", () => {
    expect(cleanBusIds([5, "2", 5, 0, -1, 2.5, "x", null])).toEqual([2, 5]);
    expect(cleanBusIds("1,2")).toEqual([]);
    expect(normalizeLocks({ faceIdBusIds: [9, 3, 9] }).faceIdBusIds).toEqual([3, 9]);
  });
  it("the response schema normalises and ignores unknown fields", () => {
    expect(validationLocksSchema.parse({ faceId: 1, rfid: 0, extra: "x" })).toEqual({ ...DEFAULT_LOCKS, faceId: true, rfid: false, dynamicQr: false });
  });
});

describe("Face ID pilot", () => {
  it("runs on every bus when the list is empty", () => {
    expect(faceIdOnForBus(ALL, 12)).toBe(true);
    expect(faceIdOnForBus(ALL, null)).toBe(true);
  });
  it("runs only on the listed buses during a pilot", () => {
    const pilot = { ...ALL, faceIdBusIds: [3, 7] };
    expect(faceIdOnForBus(pilot, 7)).toBe(true);
    expect(faceIdOnForBus(pilot, "3")).toBe(true);
    expect(faceIdOnForBus(pilot, 4)).toBe(false);
    expect(faceIdOnForBus(pilot, null)).toBe(false);
    expect(faceIdIsPilot(pilot)).toBe(true);
  });
  it("never runs when Face ID is off", () => {
    expect(faceIdOnForBus({ ...ALL, faceId: false }, 7)).toBe(false);
    expect(faceIdOnForBus({ ...ALL, faceId: false, faceIdBusIds: [7] }, 7)).toBe(false);
  });
  it("is required at onboarding only when it covers every bus", () => {
    expect(faceIdRequiredAtOnboarding(ALL)).toBe(true);
    expect(faceIdRequiredAtOnboarding({ ...ALL, faceIdBusIds: [3] })).toBe(false);
    expect(faceIdRequiredAtOnboarding({ ...ALL, faceId: false })).toBe(false);
  });
});

describe("door display bus list (dynamicQrBusIds, web doorDisplayOnForBus)", () => {
  it("is off when the door display is off", () => {
    expect(doorDisplayOnForBus({ ...ALL, dynamicQr: false }, 3)).toBe(false);
    expect(doorDisplayOnForBus({ ...ALL, dynamicQr: false, dynamicQrBusIds: [3] }, 3)).toBe(false);
  });
  it("covers every bus when the list is empty or missing (settings saved before the list existed)", () => {
    expect(doorDisplayOnForBus(ALL, 3)).toBe(true);
    expect(doorDisplayOnForBus(ALL, null)).toBe(true);
    expect(doorDisplayOnForBus({ dynamicQr: true }, 3)).toBe(true);
    expect(normalizeLocks({ dynamicQr: true }).dynamicQrBusIds).toEqual([]);
  });
  it("covers only the listed buses otherwise", () => {
    const some = { ...ALL, dynamicQrBusIds: [3, 7] };
    expect(doorDisplayOnForBus(some, 7)).toBe(true);
    expect(doorDisplayOnForBus(some, "3")).toBe(true);
    expect(doorDisplayOnForBus(some, 4)).toBe(false);
    expect(doorDisplayOnForBus(some, null)).toBe(false);
  });
  it("is cleaned like the Face ID pilot list", () => {
    expect(normalizeLocks({ dynamicQr: true, dynamicQrBusIds: [9, "3", 3, -1, "x"] }).dynamicQrBusIds).toEqual([3, 9]);
    expect(normalizeLocks(null, "ALL").dynamicQrBusIds).toEqual([]);
    expect(validationLocksSchema.parse({ dynamicQr: true, dynamicQrBusIds: [5, 5, 2] }).dynamicQrBusIds).toEqual([2, 5]);
  });
});

describe("counting and mode", () => {
  it("counts the four switchable methods, GPS included", () => {
    expect(activeMethodCount(ALL)).toBe(4);
    expect(activeMethodCount(NO_LOCKS)).toBe(0);
    expect(activeMethodCount({ ...NO_LOCKS, gps: true })).toBe(1);
    expect(activeMethodCount({ faceId: true })).toBe(2); // gps missing = on
  });
  it("maps exactly one legacy method to its mode, everything else to ALL", () => {
    expect(attendanceModeFor({ ...NO_LOCKS, faceId: true })).toBe("FACE_ID");
    expect(attendanceModeFor({ ...NO_LOCKS, rfid: true })).toBe("RFID");
    expect(attendanceModeFor({ ...NO_LOCKS, dynamicQr: true })).toBe("DYNAMIC_QR");
    expect(attendanceModeFor({ ...NO_LOCKS, gps: true })).toBe("ALL");
    expect(attendanceModeFor({ ...NO_LOCKS, gps: true, rfid: true })).toBe("ALL");
    expect(attendanceModeFor(ALL)).toBe("ALL");
  });
});

describe("wording", () => {
  // The exact phrases of platform src/lib/attendance/policy.tsx `boardingWays`.
  const WEB = {
    gps: "tap “Mark me on the bus” at your bus",
    faceId: "look at the bus camera",
    faceIdPilot: "look at the bus camera (Face ID buses only)",
    dynamicQr: "scan the bus door screen",
    dynamicQrSome: "scan the bus door screen (door display buses only)",
    rfid: "tap your RFID card",
  };
  it("uses the web's phrases in the web's order", () => {
    expect(boardingWays(ALL)).toEqual([WEB.gps, WEB.faceId, WEB.dynamicQr, WEB.rfid]);
    expect(boardingWays({ ...ALL, faceIdBusIds: [2] })).toContain(WEB.faceIdPilot);
    expect(boardingWays({ ...NO_LOCKS, dynamicQr: true, dynamicQrBusIds: [5] })).toEqual([WEB.dynamicQrSome]);
    expect(boardingWays({ ...NO_LOCKS, dynamicQr: true })).toEqual([WEB.dynamicQr]);
    expect(boardingWays(NO_LOCKS)).toEqual([]);
    expect(joinWays(boardingWays({ ...NO_LOCKS, gps: true, rfid: true }))).toBe(`${WEB.gps} or ${WEB.rfid}`);
    expect(joinWays(boardingWays(ALL))).toBe(`${WEB.gps}, ${WEB.faceId}, ${WEB.dynamicQr} or ${WEB.rfid}`);
  });
  it("every portal reads the same phrases", () => {
    expect(sharedGuideWays(ALL)).toEqual(boardingWays(ALL));
    expect(adminWays(ALL)).toEqual(boardingWays(ALL));
    expect(describeBoardingMethods(ALL)).toEqual(boardingWays(ALL).map((w) => w[0].toUpperCase() + w.slice(1)));
    expect(describeBoardingMethods(null)).toEqual([]);
  });
  it("names the methods for staff, with the pilot size", () => {
    expect(boardingMethodNames(ALL)).toEqual(["GPS check-in", "Face ID", "RFID card", "ESP32 door display"]);
    expect(boardingMethodNames({ ...NO_LOCKS, faceId: true, faceIdBusIds: [1, 2] })).toEqual(["Face ID (2 buses)"]);
    expect(boardingMethodNames({ ...NO_LOCKS, dynamicQr: true, dynamicQrBusIds: [4] })).toEqual(["ESP32 door display (1 bus)"]);
    expect(boardingCheckNames(null)).toEqual([]);
    expect(boardingCheckNames({ ...NO_LOCKS, dynamicQr: true })).toEqual(["ESP32 door display"]);
  });
});
