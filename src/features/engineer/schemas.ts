/**
 * Response shapes of the platform APIs the transport engineer portal reads (validated at the trust boundary).
 * Shapes follow platform/src/app/api/** (fleet/settings, transport-admin/data-sources, transport-admin/buses/:id/cameras,
 * cameras/seats, telematics/rfid/latest-tap, telematics/devices, gate/devices, engineer/bus-displays, engineer/rfid-readers, engineer/devices/switch).
 */
import { z } from "zod";
import type { BusDisplayInfo, BusDisplayRow, FirmwareRelease } from "@/core/bus-display/api-types";
import { validationLocksSchema } from "@/lib/boarding-locks";
import type { ValidationLocks } from "@/lib/types";
export type { ValidationLocks };

const str = z.string();
const nstr = z.string().nullable().optional();

// ─── Transit settings (/api/fleet/settings) ────────────────────────────────

// validationLocks: the shared normalising schema (gps missing → on, gpsRadiusM clamped, Face ID pilot and door display
// bus ids cleaned, a missing dynamicQrBusIds = [] = every bus).

export const transportSettingsSchema = z.object({
  id: z.string().nullable().optional(),
  maxWalkDistanceKm: z.number(),
  autoAssignmentEnabled: z.boolean().optional(),
  seatSelectionMode: z.string().optional(),
  attendanceMode: z.string().optional(),
  validationLocks: validationLocksSchema,
  minFillPercent: z.number().optional(),
  maxRideTimeMins: z.number(),
  capacityBufferPercent: z.number().optional(),
  switchAutoApproveBelowPct: z.number(),
  rollCallMinutesBefore: z.number().optional().default(5),
  updatedAt: nstr,
  updatedBy: nstr,
});
export type TransportSettings = z.infer<typeof transportSettingsSchema>;

export const settingsTargetsSchema = z.object({
  campuses: z.array(z.object({ id: str, name: str, hasOwn: z.boolean() })),
  canEditDefault: z.boolean(),
});
export type SettingsTargets = z.infer<typeof settingsTargetsSchema>;

export const settingsResponseSchema = z.object({
  settings: transportSettingsSchema,
  campusId: z.string().nullable().optional(),
  source: z.enum(["campus", "default"]).catch("default"),
  targets: settingsTargetsSchema.nullable().optional(),
  /** Buses of the chosen campus (Face ID pilot and door display chips); null for the shared settings. */
  buses: z
    .array(z.object({ id: z.number(), busNumber: z.union([str, z.number()]).transform(String) }))
    .nullish()
    .transform((v) => v ?? null),
});
export type SettingsResponse = z.infer<typeof settingsResponseSchema>;

// ─── Bus data sources (/api/transport-admin/data-sources) ──────────────────

export const LOCATION_KINDS = ["recorder", "gps_device", "phone"] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];
export const LOCATION_SETTINGS = ["auto", ...LOCATION_KINDS] as const;
export type LocationSetting = (typeof LOCATION_SETTINGS)[number];

export const dataSourceRowSchema = z.object({
  busId: z.number(),
  busNumber: z.union([z.string(), z.number()]),
  registrationNo: z.string().nullable(),
  locationSource: z.enum(LOCATION_SETTINGS).catch("auto"),
  lastSeen: z.object({ recorder: nstr, gps_device: nstr, phone: nstr }),
  recorder: z
    .object({ deviceId: str, online: z.boolean().nullable(), lastHeartbeat: nstr, channels: z.number() })
    .nullable(),
  gpsDeviceId: nstr,
  rfidDeviceId: nstr,
  doorCameras: z.number(),
});
export type DataSourceRow = z.infer<typeof dataSourceRowSchema>;

export const dataSourcesResponseSchema = z.object({
  rows: z.array(dataSourceRowSchema),
  settingSaved: z.boolean(),
  canEdit: z.boolean().optional().default(false),
});
export type DataSourcesResponse = z.infer<typeof dataSourcesResponseSchema>;

export const recordersResponseSchema = z.object({
  configured: z.boolean(),
  devices: z.array(
    z.object({ deviceId: str, plate: z.string().nullable().optional(), linkedBusId: z.number().nullable(), suggestedBusId: z.number().nullable() })
  ),
});
export type Recorder = z.infer<typeof recordersResponseSchema>["devices"][number];

// ─── Bus cameras (/api/transport-admin/buses/:busId/cameras) ───────────────

export const INTERVAL_CHOICES = [30, 60, 120, 300] as const;

export const cameraFunctionSchema = z.object({
  face: z.boolean(),
  headcount: z.boolean(),
  seats: z.boolean().optional().default(false),
  intervalS: z.number(),
  crewAllowance: z.number(),
});
export type CameraFunction = z.infer<typeof cameraFunctionSchema>;
export type CameraFunctions = Record<string, CameraFunction>;

export const recorderChannelSchema = z.object({
  id: str,
  name: str,
  state: z.enum(["LIVE", "NO_SIGNAL", "UNKNOWN"]).catch("UNKNOWN"),
  recording: z.boolean().nullable().optional(),
});
export type RecorderChannel = z.infer<typeof recorderChannelSchema>;

export const busCamerasSchema = z.object({
  linked: z.boolean(),
  deviceId: z.string().optional(),
  online: z.boolean().nullable().optional(),
  channels: z.array(recorderChannelSchema).optional().default([]),
  functions: z.record(z.string(), cameraFunctionSchema).optional().default({}),
  headcountTolerance: z.number().optional().default(2),
  canEdit: z.boolean().optional().default(false),
});
export type BusCameras = z.infer<typeof busCamerasSchema>;

export const liveUrlSchema = z.object({ hlsUrl: str, flvUrl: z.string().nullable().optional(), channel: z.string().optional() });

export const mdvrCheckSchema = z.object({ online: z.boolean().optional() }).passthrough();

/** Box = [x0, y0, x1, y1] as fractions (0–1) of the picture. */
export const boxSchema = z.tuple([z.number(), z.number(), z.number(), z.number()]);
export type Box = z.infer<typeof boxSchema>;

export const seatsResponseSchema = z.object({
  seatNames: z.array(z.string()),
  calibration: z
    .object({ seats: z.record(z.string(), boxSchema), cabin: boxSchema.nullable(), width: z.number(), height: z.number() })
    .nullable()
    .optional(),
  picture: z.string().nullable().optional(),
  canEdit: z.boolean().optional().default(false),
});
export type SeatsResponse = z.infer<typeof seatsResponseSchema>;

// ─── ESP32 readers and RFID (/api/telematics/rfid/latest-tap) ──────────────

export const hardwareStatusSchema = z.object({
  deviceId: str,
  busId: z.number().nullable().optional(),
  busNumber: z.union([z.number(), z.string()]).nullable().optional(),
  isMapped: z.boolean().optional(),
  lastSeen: z.string().nullable().optional(),
});
export type HardwareStatus = z.infer<typeof hardwareStatusSchema>;

export const deskBusSchema = z.object({
  id: z.number(),
  busNumber: z.union([z.number(), z.string()]),
  registrationNo: z.union([z.string(), z.number()]).nullable().optional(),
  model: z.string().nullable().optional(),
  capacity: z.number().optional(),
  status: z.string().nullable().optional(),
  gpsDeviceId: z.string().nullable().optional(),
  rfidDeviceId: z.string().nullable().optional(),
});
export type DeskBus = z.infer<typeof deskBusSchema>;

export const detectedCardSchema = z.object({
  rfidCardId: str,
  busId: z.number().nullable().optional(),
  busNumber: z.union([z.number(), z.string()]).nullable().optional(),
  deviceId: z.string().nullable().optional(),
  scannedAt: z.string().nullable().optional(),
});
export type DetectedCard = z.infer<typeof detectedCardSchema>;

export const detectedDeviceSchema = z.object({
  deviceId: str,
  detectedAt: z.string().nullable().optional(),
  lastCardUid: z.string().nullable().optional(),
});
export type DetectedDevice = z.infer<typeof detectedDeviceSchema>;

export const latestTapSchema = z.object({
  buses: z.array(deskBusSchema).optional().default([]),
  unmappedList: z.array(detectedCardSchema).optional().default([]),
  unmappedDevices: z.array(detectedDeviceSchema).optional().default([]),
  latestTap: z
    .object({ rfidCardId: z.string().optional(), studentId: z.string().nullable().optional(), scannedAt: z.string().nullable().optional(), busId: z.number().nullable().optional() })
    .passthrough()
    .nullable()
    .optional(),
  mappedStudent: z
    .object({ id: str, full_name: z.string().nullable(), student_id_code: z.string().nullable().optional(), class_name: z.string().nullable().optional() })
    .passthrough()
    .nullable()
    .optional(),
  hardwareStatus: hardwareStatusSchema.nullable().optional(),
});
export type LatestTap = z.infer<typeof latestTapSchema>;

// ─── Door cameras and readers (/api/gate/devices) ──────────────────────────

export const gateDeviceSchema = z.object({
  id: str,
  device_mac: str,
  kind: z.string(),
  bus_id: z.number().nullable(),
  busNumber: z.union([z.number(), z.string()]).nullable(),
  door: z.string(),
  label: z.string().nullable().optional(),
  key_version: z.number(),
  last_seen_at: z.string().nullable(),
  revoked_at: z.string().nullable(),
  firmware_version: z.string().nullable().optional(),
  online: z.boolean(),
  health: z
    .object({
      queueDepth: z.number().optional(),
      cameras: z.record(z.string(), z.boolean()).optional(),
      gps: z.object({ fix: z.boolean().optional() }).optional(),
    })
    .passthrough()
    .nullable()
    .optional(),
});
export type GateDevice = z.infer<typeof gateDeviceSchema>;

export const gateDevicesSchema = z.object({ devices: z.array(gateDeviceSchema) });

export const pairResultSchema = z.object({
  deviceId: str,
  mac: str,
  busNumber: z.union([z.number(), z.string()]),
  door: z.string(),
  keyVersion: z.number(),
  deviceKey: str,
});
export type PairResult = z.infer<typeof pairResultSchema>;

// ─── Bus door displays (/api/engineer/bus-displays, contract src/core/bus-display/api-types.ts) ───
// Typed against the shared contract, so a change there that these schemas miss fails `tsc`. Setup responses
// (provision, confirm, check) are the developer's: src/features/developer/schemas.ts.

export const busDisplayInfoSchema: z.ZodType<BusDisplayInfo> = z.object({
  id: str,
  status: z.enum(["PENDING", "ACTIVE"]),
  keyVersion: z.number(),
  deviceId: str,
  firmwareVersion: str,
  setUpAt: z.string().nullable(),
  setUpBy: z.string().nullable(),
  lastCheckedAt: z.string().nullable(),
  lastScanAt: z.string().nullable(),
  clockOffsetMs: z.number(),
});

export const busDisplayRowSchema: z.ZodType<BusDisplayRow> = z.object({
  busId: z.number(),
  busNumber: z.number(),
  registrationNo: z.string().nullable(),
  display: busDisplayInfoSchema.nullable(),
});

export const firmwareReleaseSchema: z.ZodType<FirmwareRelease> = z.object({
  version: str,
  chip: z.literal("ESP32"),
  files: z.array(z.object({ name: str, offset: z.number(), size: z.number(), sha256: str, url: str })),
  notesUrl: str,
});

/**
 * Engineer list row: the display plus `installed` (an ACTIVE display) and `on` (the engineer's switch, platform
 * docs/DEVICE_SETUP_SPLIT.md). Live = installed && on. Servers from before the switch: installed from the display,
 * on = false.
 */
export type SwitchableDisplayRow = BusDisplayRow & { installed: boolean; on: boolean };

const switchableDisplayRowSchema = z
  .object({
    busId: z.number(),
    busNumber: z.number(),
    registrationNo: z.string().nullable(),
    display: busDisplayInfoSchema.nullable(),
    installed: z.boolean().optional(),
    on: z.boolean().optional(),
  })
  .transform((r): SwitchableDisplayRow => ({
    busId: r.busId,
    busNumber: r.busNumber,
    registrationNo: r.registrationNo,
    display: r.display,
    installed: r.installed ?? r.display?.status === "ACTIVE",
    on: r.on ?? false,
  }));

export const busDisplaysResponseSchema = z.object({
  success: z.literal(true),
  // Missing on servers from before the flag: treat as ready.
  configured: z.boolean().optional().default(true),
  buses: z.array(switchableDisplayRowSchema),
  firmware: firmwareReleaseSchema.nullable().optional().default(null),
  video: z.object({ url: str, posterUrl: z.string().nullable(), durationSec: z.number() }).nullable().optional().default(null),
  checkAfterDays: z.number().optional().default(30),
});
export type EngineerBusDisplays = z.infer<typeof busDisplaysResponseSchema>;

// ─── RFID readers (/api/engineer/rfid-readers, web src/lib/rfid-reader/shared/api-types.ts) ───

export const readerInfoSchema = z.object({
  id: str,
  deviceId: str,
  keyVersion: z.number().optional(),
  firmwareVersion: z.string().nullable().optional(),
  setUpAt: z.string().nullable().optional(),
  setUpBy: z.string().nullable().optional(),
  lastSeenAt: z.string().nullable().optional(),
  online: z.boolean().optional().default(false),
  health: z
    .object({
      rssi: z.number().nullable().optional(),
      queueDepth: z.number().nullable().optional(),
      readerOk: z.boolean().nullable().optional(),
      uptimeS: z.number().nullable().optional(),
      reportedAt: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});
export type ReaderInfo = z.infer<typeof readerInfoSchema>;

const readerRowSchema = z
  .object({
    busId: z.number(),
    busNumber: z.number(),
    registrationNo: z.string().nullable(),
    rfidOn: z.boolean().optional(),
    reader: readerInfoSchema.nullable(),
    installed: z.boolean().optional(),
    on: z.boolean().optional(),
  })
  .transform((r) => ({
    busId: r.busId,
    busNumber: r.busNumber,
    registrationNo: r.registrationNo,
    reader: r.reader,
    installed: r.installed ?? r.reader !== null,
    on: r.on ?? r.rfidOn ?? false,
  }));
export type ReaderRow = z.infer<typeof readerRowSchema>;

export const readersResponseSchema = z.object({
  success: z.literal(true).optional(),
  rfid: z.object({ on: z.boolean(), allBuses: z.boolean() }).optional(),
  buses: z.array(readerRowSchema),
  ready: z.boolean().optional().default(true),
});
export type ReadersResponse = z.infer<typeof readersResponseSchema>;

/** PATCH /api/engineer/devices/switch */
export const deviceSwitchResponseSchema = z.object({
  rfid: z.object({ on: z.boolean(), busIds: z.array(z.number()) }),
  door: z.object({ on: z.boolean(), busIds: z.array(z.number()) }),
});
export type DeviceSwitchKind = "rfid" | "door";
export type DeviceSwitchBody = { kind: DeviceSwitchKind; on: boolean } & ({ busId: number; all?: never } | { all: true; busId?: never });

// ─── RFID student list (needs a server endpoint, see docs/phases notes) ────

export const rfidStudentSchema = z.object({
  id: str,
  fullName: str,
  studentIdCode: z.string().nullable().optional(),
  className: z.string().nullable().optional(),
  department: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  rfidCardId: z.string().nullable().optional(),
  transportAccessSuspended: z.boolean().optional(),
  /** Set when the student linked this card themselves on the bus reader (platform docs/DEVICE_SETUP_SPLIT.md). */
  selfLinkedAt: z.string().nullable().optional(),
});
export type RfidStudent = z.infer<typeof rfidStudentSchema>;

export const rfidStudentsSchema = z.object({ students: z.array(rfidStudentSchema) });
