/**
 * Response shapes of the crew APIs (platform src/lib/crew/duty.ts, src/lib/boarding/roll-call.ts, ...).
 * Checked at the trust boundary so a server change fails loudly ("update the app") instead of half-rendering.
 * Optional fields default to safe empty values; nothing here invents data.
 */
import { z } from "zod";
import { validationLocksSchema } from "@/lib/boarding-locks";

const str = z.string();
const nstr = z.string().nullable().optional();
const num = z.number();

export const SeatMapSchema = z.object({
  v: z.literal(1),
  layout: str,
  rows: num,
  backBench: z.boolean(),
  removed: z.array(str),
});

export const DutyStopSchema = z.object({
  stopId: str,
  order: num,
  name: str,
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  arrivalOffsetMinutes: z.number().nullable().optional(),
  riders: z.number().nullable().optional(),
  skipped: z.boolean().optional(),
});

export const DutyTripSchema = z.object({
  id: str,
  status: str,
  startedAt: nstr,
  completedAt: nstr,
  currentStopIndex: z.number().nullable().optional().transform((v) => v ?? 0),
  manifestLocked: z.boolean().optional().default(false),
  bus: z.object({
    id: num,
    busNumber: z.union([num, str]),
    registrationNo: z.string().nullable().optional().transform((v) => v ?? ""),
    capacity: z.number().nullable().optional().transform((v) => v ?? 0),
    seatLayout: nstr,
    totalRows: z.number().nullable().optional(),
    teacherSeatsCount: z.number().nullable().optional(),
    seatMap: SeatMapSchema.nullable().optional().catch(null),
  }),
  route: z
    .object({
      id: str,
      name: str,
      routeKind: z.string().optional(),
      direction: z.string().nullable().optional(),
      stops: z.array(DutyStopSchema).default([]),
    })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  shift: z
    .object({
      id: str,
      name: str,
      direction: z.string().nullable().optional(),
      startTime: z.string().nullable().optional(),
      endTime: z.string().nullable().optional(),
      cutoffMinutes: z.number().nullable().optional(),
    })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  driverName: nstr,
  conductorName: nstr,
});

export const DutyPassengerSchema = z.object({
  reservationId: str,
  studentId: str,
  fullName: z.string().default(""),
  studentIdCode: z.string().nullable().optional().transform((v) => v ?? ""),
  photoUrl: z.string().nullable().optional().transform((v) => v ?? ""),
  phone: z.string().nullable().optional().transform((v) => v ?? null),
  className: z.string().nullable().optional().transform((v) => v ?? ""),
  boardingStopId: z.string().nullable().optional().transform((v) => v ?? ""),
  boardingStopName: z.string().nullable().optional().transform((v) => v ?? ""),
  seat: z.string().nullable().optional().transform((v) => v ?? null),
  status: str,
  boardedAt: z.string().nullable().optional().transform((v) => v ?? null),
  unlockedBy: z.string().nullable().optional().transform((v) => v ?? null),
  roamingStatus: z.string().nullable().optional().transform((v) => v ?? null),
  kind: z.enum(["STUDENT", "TEACHER"]).catch("STUDENT"),
});

export const DutyAttendanceSchema = z.object({
  id: str,
  studentId: str,
  method: z.string().nullable().optional().transform((v) => v ?? ""),
  status: z.string().nullable().optional().transform((v) => v ?? "BOARDED"),
  verifiedBy: z.string().nullable().optional().transform((v) => v ?? ""),
  timestamp: str,
});

export const DutyHaltSchema = z.object({
  studentId: str,
  studentName: z.string().nullable().optional().transform((v) => v ?? "Student"),
  studentPhoto: z.string().nullable().optional().transform((v) => v ?? null),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  status: str,
  createdAt: str,
  updatedAt: z.string().nullable().optional(),
});

export const CrewDutySchema = z.object({
  me: z.object({ name: z.string().nullable().optional(), role: z.string().nullable().optional(), staffId: z.string().nullable().optional() }),
  trips: z.array(DutyTripSchema).default([]),
  trip: DutyTripSchema.nullable().optional().transform((v) => v ?? null),
  manifest: z.array(DutyPassengerSchema).default([]),
  attendance: z.array(DutyAttendanceSchema).default([]),
  departureAlert: z
    .object({ id: str, message: z.string().nullable().optional(), triggeredAt: str })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  pendingHaltRequests: z.number().nullable().optional().transform((v) => v ?? 0),
  haltRequests: z.array(DutyHaltSchema).default([]),
  busLocation: z
    .object({ latitude: num, longitude: num, ageSeconds: z.number().nullable().optional() })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  pastStopAlerts: z
    .array(z.object({ studentId: str, fullName: str, expectedStopName: str, currentStopName: str }))
    .default([]),
});

export type CrewDuty = z.infer<typeof CrewDutySchema>;
export type DutyTrip = z.infer<typeof DutyTripSchema>;
export type DutyPassenger = z.infer<typeof DutyPassengerSchema>;
export type DutyAttendance = z.infer<typeof DutyAttendanceSchema>;
export type DutyHalt = z.infer<typeof DutyHaltSchema>;
export type DutyStop = z.infer<typeof DutyStopSchema>;

// ── Roll call (GET/POST /api/conductor/roll-call) ──
export const RollCallAnswerSchema = z.enum(["IN_BUS", "COMING", "NOT_COMING", "NO_REPLY"]);
export type RollCallAnswer = z.infer<typeof RollCallAnswerSchema>;

const RollCallRowSchema = z.object({
  studentId: str,
  name: z.string().default("Student"),
  phone: z.string().nullable().optional().transform((v) => v ?? null),
  answer: RollCallAnswerSchema.catch("NO_REPLY"),
  answeredAt: z.string().nullable().optional().transform((v) => v ?? null),
  etaAt: z.string().nullable().optional().transform((v) => v ?? null),
  locationOk: z.boolean().nullable().optional().transform((v) => v ?? null),
  distanceM: z.number().nullable().optional().transform((v) => v ?? null),
  source: z.string().nullable().optional().transform((v) => v ?? null),
  checkedIn: z.boolean().optional().default(false),
});
export type RollCallRow = z.infer<typeof RollCallRowSchema>;

export const RollCallTallySchema = z.object({
  rollCall: z.object({
    id: str,
    status: z.enum(["ACTIVE", "CLOSED"]).catch("CLOSED"),
    round: z.number().default(1),
    maxRounds: z.number().default(2),
    canRemind: z.boolean().default(false),
    startedAt: str,
    startedBy: z.string().nullable().optional().transform((v) => v ?? null),
    closesAt: z.string().nullable().optional().transform((v) => v ?? null),
  }),
  counts: z.object({
    IN_BUS: z.number().default(0),
    COMING: z.number().default(0),
    NOT_COMING: z.number().default(0),
    NO_REPLY: z.number().default(0),
    total: z.number().default(0),
  }),
  buckets: z.object({
    IN_BUS: z.array(RollCallRowSchema).default([]),
    COMING: z.array(RollCallRowSchema).default([]),
    NOT_COMING: z.array(RollCallRowSchema).default([]),
    NO_REPLY: z.array(RollCallRowSchema).default([]),
  }),
  farAway: z.array(RollCallRowSchema).default([]),
  notCheckedIn: z.array(RollCallRowSchema).default([]),
  headcountWarning: z
    .object({ people: num, inBus: num, countedAt: str })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
});
export type RollCallTally = z.infer<typeof RollCallTallySchema>;

export const RollCallResponseSchema = z.object({
  tally: RollCallTallySchema.nullable().optional().transform((v) => v ?? null),
  message: z.string().optional(),
});

// ── Transit settings (GET /api/fleet/settings: the caller's campus) ──
/** Normalised like the web: gps missing → on, gpsRadiusM clamped, faceIdBusIds cleaned (lib/boarding-locks.ts). */
export const LocksSchema = validationLocksSchema;
export type Locks = z.infer<typeof LocksSchema>;
export const FleetSettingsSchema = z.object({
  settings: z.object({ attendanceMode: z.string().nullable().optional(), validationLocks: LocksSchema }),
});

// ── Pass colours (GET /api/boarding/pass-colours) ──
export const PassColourFeedSchema = z.object({ serverNow: num, from: num, colours: z.array(str) });
export type PassColourFeed = z.infer<typeof PassColourFeedSchema>;

// ── Door camera counts (GET /api/gate/occupancy?busId=) ──
export const OccupancySchema = z.object({
  onboard: z.number().default(0),
  roaming: z.number().default(0),
  alighted: z.number().default(0),
  unregisteredOnboard: z.number().default(0),
  updatedAt: z.string().nullable().optional(),
});
export type Occupancy = z.infer<typeof OccupancySchema>;

// ── Boarding scan (POST /api/boarding/scan, PREVIEW_VERIFY / CONFIRM_BOARDING) ──
export const ScanResponseSchema = z.object({
  status: z.string().optional(),
  message: z.string().optional(),
  student: z
    .object({
      id: str,
      fullName: z.string().default("Student"),
      studentIdCode: z.string().nullable().optional(),
      photoUrl: z.string().nullable().optional(),
      department: z.string().nullable().optional(),
      semester: z.union([z.string(), z.number()]).nullable().optional(),
      className: z.string().nullable().optional(),
    })
    .optional(),
  booking: z
    .object({
      bookingCode: z.string().nullable().optional(),
      passengerType: z.string().nullable().optional(),
      seatNumber: z.string().nullable().optional(),
    })
    .optional(),
  bus: z.object({ busNumber: z.union([str, num]).nullable().optional() }).nullable().optional(),
});
export type ScanResponse = z.infer<typeof ScanResponseSchema>;

// ── Conductor live check-in QR (GET /api/boarding/rolling-token?busId=) ──
export const RollingTokenSchema = z.object({
  payload: z.object({
    qrPayloadString: str,
    token: str,
    stepSeconds: num,
    timeBlock: z.number().optional(),
    timestampSec: z.number().optional(),
    busNumber: z.union([z.string(), z.number()]).nullish(),
  }),
  remainingInStepSec: z.number().optional(),
});
export type RollingToken = z.infer<typeof RollingTokenSchema>;
