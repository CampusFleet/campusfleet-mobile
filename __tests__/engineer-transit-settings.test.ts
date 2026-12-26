/// <reference types="jest" />
/** Engineer Transit settings: boarding checks logic (src/features/engineer/logic.ts). */
import {
  activeLockCount,
  attendanceModeFor,
  DOOR_SCOPE_ERROR,
  doorScopeError,
  doorScopeOf,
  faceIdScopeError,
  faceIdScopeOf,
  KEEP_ONE_ON,
  locksForSave,
  setDoorScope,
  setFaceIdScope,
  toggleDoorBus,
  toggleLock,
  togglePilotBus,
} from "@/features/engineer/logic";
import type { ValidationLocks } from "@/features/engineer/schemas";
const OFF: ValidationLocks = { gps: false, gpsRadiusM: 100, faceId: false, faceIdBusIds: [], rfid: false, dynamicQr: false, dynamicQrBusIds: [] };
const ALL: ValidationLocks = { ...OFF, gps: true, faceId: true, rfid: true, dynamicQr: true };
describe("boarding checks count", () => {
  it("counts GPS check-in with the other three", () => {
    expect(activeLockCount(ALL)).toBe(4);
    expect(activeLockCount({ ...OFF, gps: true })).toBe(1);
    expect(activeLockCount(OFF)).toBe(0);
  });
});
describe("attendance mode", () => {
  it("is the single legacy method when exactly one of Face ID / RFID / ESP32 is on", () => {
    expect(attendanceModeFor({ ...OFF, faceId: true })).toBe("FACE_ID");
    expect(attendanceModeFor({ ...OFF, rfid: true })).toBe("RFID");
    expect(attendanceModeFor({ ...OFF, dynamicQr: true })).toBe("DYNAMIC_QR");
  });
  it("is ALL for GPS-only and every mix", () => {
    expect(attendanceModeFor({ ...OFF, gps: true })).toBe("ALL");
    expect(attendanceModeFor({ ...OFF, gps: true, faceId: true })).toBe("ALL");
    expect(attendanceModeFor({ ...OFF, rfid: true, dynamicQr: true })).toBe("ALL");
  });
});
describe("toggleLock", () => {
  it("switches one check", () => {
    const r = toggleLock(ALL, "gps");
    expect("locks" in r && r.locks).toEqual({ ...ALL, gps: false });
    const on = toggleLock({ ...OFF, rfid: true }, "dynamicQr");
    expect("locks" in on && on.locks.dynamicQr).toBe(true);
  });
  it("refuses to turn off the last check", () => {
    expect(toggleLock({ ...OFF, gps: true }, "gps")).toEqual({ error: KEEP_ONE_ON });
    expect(toggleLock({ ...OFF, faceId: true }, "faceId")).toEqual({ error: KEEP_ONE_ON });
  });
  it("keeps the door display bus list while the switch goes off and on", () => {
    const some = { ...ALL, dynamicQrBusIds: [4] };
    const off = toggleLock(some, "dynamicQr");
    expect("locks" in off && off.locks.dynamicQrBusIds).toEqual([4]);
  });
});
describe("Face ID pilot toggle", () => {
  it("reads the scope from the pilot list", () => {
    expect(faceIdScopeOf(ALL)).toBe("all");
    expect(faceIdScopeOf({ ...ALL, faceIdBusIds: [4] })).toBe("some");
  });
  it("adds and removes pilot buses, sorted and unique", () => {
    let l = togglePilotBus(ALL, 9);
    l = togglePilotBus(l, 3);
    expect(l.faceIdBusIds).toEqual([3, 9]);
    expect(togglePilotBus(l, 9).faceIdBusIds).toEqual([3]);
  });
  it("“All buses” clears the pilot list; “Only these buses” keeps it", () => {
    const pilot = { ...ALL, faceIdBusIds: [3] };
    expect(setFaceIdScope(pilot, "all").faceIdBusIds).toEqual([]);
    expect(setFaceIdScope(pilot, "some").faceIdBusIds).toEqual([3]);
  });
  it("blocks saving “Only these buses” with no bus picked (empty = every bus)", () => {
    expect(faceIdScopeError(ALL, "some")).toMatch(/Pick at least one bus/);
    expect(faceIdScopeError({ ...ALL, faceIdBusIds: [3] }, "some")).toBeNull();
    expect(faceIdScopeError(ALL, "all")).toBeNull();
    expect(faceIdScopeError({ ...ALL, faceId: false }, "some")).toBeNull();
  });
});
describe("door display bus list (same rules as the Face ID pilot)", () => {
  it("reads the scope from the list; a cached copy without the list means every bus", () => {
    expect(doorScopeOf(ALL)).toBe("all");
    expect(doorScopeOf({ ...ALL, dynamicQrBusIds: [4] })).toBe("some");
    expect(doorScopeOf({} as ValidationLocks)).toBe("all");
  });
  it("adds and removes buses, sorted and unique, without touching the Face ID pilot", () => {
    let l = toggleDoorBus({ ...ALL, faceIdBusIds: [2] }, 9);
    l = toggleDoorBus(l, 3);
    expect(l.dynamicQrBusIds).toEqual([3, 9]);
    expect(l.faceIdBusIds).toEqual([2]);
    expect(toggleDoorBus(l, 9).dynamicQrBusIds).toEqual([3]);
  });
  it("“All buses” clears the list; “Only these buses” keeps it", () => {
    const some = { ...ALL, dynamicQrBusIds: [3] };
    expect(setDoorScope(some, "all").dynamicQrBusIds).toEqual([]);
    expect(setDoorScope(some, "some").dynamicQrBusIds).toEqual([3]);
  });
  it("blocks saving “Only these buses” with no bus picked", () => {
    expect(doorScopeError(ALL, "some")).toBe("Pick at least one bus, or choose “All buses”.");
    expect(DOOR_SCOPE_ERROR).toBe("Pick at least one bus, or choose “All buses”.");
    expect(doorScopeError({ ...ALL, dynamicQrBusIds: [3] }, "some")).toBeNull();
    expect(doorScopeError(ALL, "all")).toBeNull();
    expect(doorScopeError({ ...ALL, dynamicQr: false }, "some")).toBeNull();
  });
});
describe("save body", () => {
  it("sends exactly the seven lock fields, normalised, the door display list included", () => {
    const dirty = { ...ALL, gpsRadiusM: 999, faceIdBusIds: [5, 5, 2], dynamicQrBusIds: [8, 1, 8], staticQr: true } as ValidationLocks;
    expect(locksForSave(dirty)).toEqual({ gps: true, gpsRadiusM: 300, faceId: true, faceIdBusIds: [2, 5], rfid: true, dynamicQr: true, dynamicQrBusIds: [1, 8] });
  });
  it("always sends dynamicQrBusIds (the server keeps the saved list only when it is missing)", () => {
    const { dynamicQrBusIds: _omit, ...cached } = ALL;
    expect(locksForSave(cached as ValidationLocks)).toHaveProperty("dynamicQrBusIds", []);
    expect(Object.keys(locksForSave(ALL)).sort()).toEqual(["dynamicQr", "dynamicQrBusIds", "faceId", "faceIdBusIds", "gps", "gpsRadiusM", "rfid"]);
  });
});
