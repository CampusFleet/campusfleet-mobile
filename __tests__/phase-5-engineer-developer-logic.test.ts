/// <reference types="jest" />
/**
 * Phase 5: pure helpers of the engineer and developer screens, and the response schemas against the shapes
 * the platform APIs send.
 */
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});
jest.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", role: "transport_engineer" } }) }));
jest.mock("@/lib/auth", () => ({ apiFetch: jest.fn() }));

import { attendanceModeFor, formatHoursMins, functionLabel, isReaderActive, seatOrder, timeAgo, toBox } from "@/features/engineer/logic";
import { busCamerasSchema, dataSourcesResponseSchema, latestTapSchema, settingsResponseSchema } from "@/features/engineer/schemas";
import { reportText } from "@/features/developer/logic";
import { detailSchema, devicesResponseSchema, FINGERPRINT_RE, inboxSchema } from "@/features/developer/schemas";
import { engineerGuide } from "@/features/engineer/guide/content";
import { developerGuide } from "@/features/developer/guide";

describe("seat marking", () => {
  it("sorts seats by row number, then letter", () => {
    expect(["10A", "2C", "2A", "1B"].sort(seatOrder)).toEqual(["1B", "2A", "2C", "10A"]);
  });
  it("normalises a drag into a box in either direction and clamps it to the picture", () => {
    expect(toBox(0.5, 0.6, 0.2, 0.1)).toEqual([0.2, 0.1, 0.5, 0.6]);
    expect(toBox(-0.2, 0.5, 1.4, 0.9)).toEqual([0, 0.5, 1, 0.9]);
  });
  it("ignores a tap (box smaller than 1% of the picture)", () => {
    expect(toBox(0.3, 0.3, 0.305, 0.5)).toBeNull();
  });
});

describe("engineer helpers", () => {
  it("formats ride time like the web", () => {
    expect(formatHoursMins(45)).toBe("45 min");
    expect(formatHoursMins(60)).toBe("1 hour");
    expect(formatHoursMins(90)).toBe("1 h 30 min");
    expect(formatHoursMins(120)).toBe("2 hours");
  });
  it("labels camera functions", () => {
    expect(functionLabel({ face: false, headcount: false, seats: false, intervalS: 60, crewAllowance: 0 })).toBe("Off");
    expect(functionLabel({ face: true, headcount: true, seats: false, intervalS: 60, crewAllowance: 0 })).toBe("Face attendance + head count");
  });
  it("counts a reader as online for 45 s after its last packet", () => {
    const now = Date.parse("2026-12-23T10:00:00Z");
    expect(isReaderActive({ deviceId: "A", lastSeen: "2026-12-23T09:59:30Z" }, now)).toBe(true);
    expect(isReaderActive({ deviceId: "A", lastSeen: "2026-12-23T09:59:00Z" }, now)).toBe(false);
    expect(isReaderActive(null, now)).toBe(false);
  });
  it("derives the attendance mode from the boarding checks like the server", () => {
    const off = { gps: false, gpsRadiusM: 100, faceId: false, faceIdBusIds: [], rfid: false, dynamicQr: false };
    expect(attendanceModeFor({ ...off, faceId: true, rfid: true })).toBe("ALL");
    expect(attendanceModeFor({ ...off, rfid: true })).toBe("RFID");
    expect(attendanceModeFor({ ...off, dynamicQr: true })).toBe("DYNAMIC_QR");
  });
  it("writes relative times", () => {
    const now = Date.parse("2026-12-23T10:00:00Z");
    expect(timeAgo("2026-12-23T09:59:55Z", now)).toBe("just now");
    expect(timeAgo("2026-12-23T09:55:00Z", now)).toBe("5 min ago");
    expect(timeAgo(null, now)).toBe("");
  });
});

describe("engineer schemas accept the platform's responses", () => {
  it("transit settings with targets", () => {
    const r = settingsResponseSchema.parse({
      success: true,
      settings: {
        id: "s1",
        maxWalkDistanceKm: 3,
        autoAssignmentEnabled: true,
        seatSelectionMode: "AT_ATTENDANCE",
        attendanceMode: "ALL",
        validationLocks: { gps: true, gpsRadiusM: 500, faceId: true, faceIdBusIds: [7, "3", 7], rfid: true, dynamicQr: false },
        minFillPercent: 60,
        maxRideTimeMins: 90,
        capacityBufferPercent: 10,
        switchAutoApproveBelowPct: 90,
        rollCallMinutesBefore: 5,
        updatedAt: null,
        updatedBy: null,
      },
      campusId: "c1",
      source: "campus",
      targets: { campuses: [{ id: "c1", name: "Main", hasOwn: true }], canEditDefault: false },
    });
    expect(r.targets?.campuses[0].name).toBe("Main");
    expect(r.settings.validationLocks).toEqual({ gps: true, gpsRadiusM: 300, faceId: true, faceIdBusIds: [3, 7], rfid: true, dynamicQr: false, dynamicQrBusIds: [] });
    expect(r.buses).toBeNull();
  });
  it("bus data sources", () => {
    const r = dataSourcesResponseSchema.parse({
      success: true,
      settingSaved: true,
      canEdit: true,
      rows: [
        {
          busId: 4,
          busNumber: 12,
          registrationNo: null,
          locationSource: "recorder",
          lastSeen: { recorder: "2026-12-23T09:00:00Z", gps_device: null, phone: null },
          recorder: { deviceId: "MDVR1", online: true, lastHeartbeat: null, channels: 4 },
          gpsDeviceId: null,
          rfidDeviceId: "AA:BB",
          doorCameras: 1,
        },
      ],
    });
    expect(r.rows[0].locationSource).toBe("recorder");
  });
  it("bus cameras (not linked and linked)", () => {
    expect(busCamerasSchema.parse({ success: true, linked: false }).channels).toEqual([]);
    const r = busCamerasSchema.parse({
      success: true,
      linked: true,
      deviceId: "MDVR1",
      online: false,
      channels: [{ id: "CH1", name: "Door", state: "LIVE", recording: true }],
      functions: { CH1: { face: true, headcount: false, seats: false, intervalS: 60, crewAllowance: 1 } },
      headcountTolerance: 2,
      canEdit: true,
    });
    expect(r.functions.CH1.face).toBe(true);
  });
  it("latest tap with detected readers and cards", () => {
    const r = latestTapSchema.parse({
      success: true,
      buses: [{ id: 1, busNumber: 7, registrationNo: "KA01", model: "", capacity: 40, status: "ACTIVE", gpsDeviceId: "", rfidDeviceId: "AA" }],
      unmappedList: [{ rfidCardId: "23BDEB2C", busId: 1, scannedAt: "2026-12-23T09:00:00Z" }],
      unmappedTap: null,
      unmappedDevices: [{ deviceId: "BB", detectedAt: "2026-12-23T09:00:00Z", lastCardUid: null }],
      latestTap: null,
      mappedStudent: null,
      hardwareStatus: { deviceId: "AA", busId: 1, busNumber: 7, isMapped: true, lastSeen: "2026-12-23T09:00:00Z" },
      timestamp: "2026-12-23T09:00:01Z",
    });
    expect(r.unmappedDevices[0].deviceId).toBe("BB");
  });
});

describe("developer inbox", () => {
  const group = {
    fingerprint: "server-1a2b3c4d",
    kind: "server",
    message: "Boom",
    path: "/api/x",
    firstSeen: "2026-12-20T00:00:00Z",
    lastSeen: "2026-12-23T00:00:00Z",
    count: 12,
    status: "open",
    lastDeployment: null,
  };
  const event = {
    id: "e1",
    createdAt: "2026-12-23T00:00:00Z",
    message: "Boom",
    stack: "Error: Boom\n  at x",
    method: "POST",
    path: "/api/x",
    query: "a=1",
    status: 500,
    requestId: "r1",
    region: "bom1",
    deployment: "dpl_1",
    userId: null,
    userName: null,
    role: null,
    campusId: null,
    userAgent: "UA",
    logs: ["line 1"],
    extra: { body: { a: "[removed]" } },
  };
  it("checks fingerprints like the server", () => {
    expect(FINGERPRINT_RE.test("server-1a2b3c4d")).toBe(true);
    expect(FINGERPRINT_RE.test("../etc")).toBe(false);
  });
  it("parses the list and the detail", () => {
    expect(inboxSchema.parse({ success: true, ready: true, groups: [group], roles: { [group.fingerprint]: ["student"] } }).groups).toHaveLength(1);
    expect(detailSchema.parse({ success: true, group, events: [event], usersHit: 0 }).events[0].logs).toEqual(["line 1"]);
  });
  it("builds the same bug report text as the web's Copy", () => {
    const d = detailSchema.parse({ success: true, group, events: [event], usersHit: 0 });
    const text = reportText(d.group, d.events[0]);
    expect(text.split("\n")[0]).toBe("Boom");
    expect(text).toContain("POST /api/x?a=1  status 500");
    expect(text).toContain("role signed out · request r1 · dpl_1 bom1");
    expect(text).toContain("line 1");
    expect(text).toContain('"a": "[removed]"');
  });
});

describe("help guides", () => {
  it("link only to screens that exist in the portal", () => {
    const engineerScreens = new Set(["", "bus-displays", "cameras", "data-sources", "esp32", "rfid", "rfid-readers", "transit"]);
    for (const t of engineerGuide.tasks) expect(engineerScreens.has(t.tryScreen ?? "")).toBe(true);
    const developerScreens = new Set(["", "devices"]);
    for (const t of developerGuide.tasks) expect(developerScreens.has(t.tryScreen ?? "")).toBe(true);
  });
});

describe("developer devices schema", () => {
  it("accepts GET /api/developer/devices per platform docs/DEVICE_SETUP_SPLIT.md", () => {
    const d = devicesResponseSchema.parse({
      campuses: [{ id: "c1", name: "North" }],
      campusId: "c1",
      buses: [
        { busId: 1, busNumber: 1, registrationNo: null, reader: null, display: null },
        {
          busId: 2,
          busNumber: 2,
          registrationNo: "UP 1",
          reader: { id: "r", deviceId: "AA", keyVersion: 1, firmwareVersion: null, setUpAt: null, setUpBy: null, lastSeenAt: null, online: false, health: { rssi: null, queueDepth: null, readerOk: null, uptimeS: null, reportedAt: null } },
          display: null,
        },
      ],
      readerFirmware: { version: "1.0.0", chip: "ESP32", files: [], notesUrl: "" },
      displayFirmware: null,
      readerVideo: null,
      displayVideo: null,
      ready: { readers: true, displays: false },
    });
    expect(d.buses[1].reader?.deviceId).toBe("AA");
    expect(d.checkAfterDays).toBe(30);
    expect(d.ready.displays).toBe(false);
  });
});
