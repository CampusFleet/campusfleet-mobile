/**
 * Response shapes of the transport manager APIs (platform src/app/api/transport-manager/**, /api/merges,
 * /api/payments/approvals, /api/crew/duty). Checked at the trust boundary with zod; optional fields are
 * lenient (`nullish`) so a new server field never breaks the app, but a missing core field does.
 */
import { z } from "zod";
import { validationLocksSchema } from "@/lib/boarding-locks";

const num = z.coerce.number();
const str = z.string();
const nstr = z.string().nullish().transform((v) => v ?? null);
const nnum = z.number().nullish().transform((v) => v ?? null);

// ── Live fleet / dispatch (lib/manager/fleet-live.ts FleetRun) ──────────────────
export const GpsFixSchema = z.object({
  latitude: num,
  longitude: num,
  speedKmh: num.catch(0),
  headingDeg: num.catch(0),
  ageSeconds: num,
});

export const FleetRunSchema = z.looseObject({
  tripId: str,
  status: str,
  currentStopIndex: num.catch(0),
  stopCount: num.catch(0),
  delayMinutes: num.catch(0),
  bus: z
    .object({ id: num, number: z.union([str, num]).nullish().transform((v) => (v == null ? null : String(v))), registrationNo: nstr, capacity: nnum })
    .nullish()
    .transform((v) => v ?? null),
  routeName: nstr,
  shift: z
    .object({ name: nstr, start: nstr, end: nstr, direction: nstr })
    .nullish()
    .transform((v) => v ?? null),
  routeId: nstr,
  shiftId: nstr,
  driverId: nstr,
  conductorId: nstr,
  driverName: nstr,
  conductorName: nstr,
  riders: z.object({ assigned: num, boarded: num, absent: num }).catch({ assigned: 0, boarded: 0, absent: 0 }),
  gps: GpsFixSchema.nullish().transform((v) => v ?? null),
});
export type FleetRun = z.infer<typeof FleetRunSchema>;

export const FleetLiveSchema = z.object({ runs: z.array(FleetRunSchema) });

export const DispatchBoardSchema = z.object({
  date: str,
  runs: z.array(FleetRunSchema),
  buses: z.array(z.looseObject({ id: num, number: z.union([str, num]).nullish().transform((v) => (v == null ? "" : String(v))), registrationNo: nstr, capacity: nnum, status: nstr, routeId: nstr })),
  drivers: z.array(z.object({ id: str, name: str })),
  conductors: z.array(z.object({ id: str, name: str, role: nstr })),
  routes: z.array(z.object({ id: str, name: str })),
  shifts: z.array(z.object({ id: str, name: str, start: nstr, end: nstr, direction: nstr })),
});
export type DispatchBoard = z.infer<typeof DispatchBoardSchema>;

// ── Bus monitor (lib/manager/bus-monitor.ts) ────────────────────────────────────
export const RecorderChannelSchema = z.looseObject({
  id: str,
  name: z.string().catch(""),
  state: z.enum(["LIVE", "NO_SIGNAL", "UNKNOWN"]).catch("UNKNOWN"),
  recording: z.boolean().nullish(),
});
export type RecorderChannel = z.infer<typeof RecorderChannelSchema>;

export const BusDirectoryItemSchema = z.looseObject({
  id: num,
  busNumber: z.union([num, str]),
  registrationNo: z.string().catch(""),
  capacity: nnum,
  model: nstr,
  status: nstr,
  routeName: nstr,
  driverName: nstr,
  conductorName: nstr,
  gps: GpsFixSchema.nullish().transform((v) => v ?? null),
  activeTrip: z
    .object({ status: str, shiftName: nstr, startTime: nstr, boarded: num, assigned: num })
    .nullish()
    .transform((v) => v ?? null),
  mdvr: z.looseObject({
    configured: z.boolean(),
    deviceIdNo: nstr,
    channels: z.array(RecorderChannelSchema).nullish().transform((v) => v ?? null),
    voltageV: nnum,
    signalDbm: nnum,
    lastHeartbeat: nstr,
  }),
  alerts: z.object({ active: num, critical: num }).catch({ active: 0, critical: 0 }),
  todayCaptures: z
    .object({ total: num, matched: num, unauthorized: num, lastCapturedAt: nstr })
    .catch({ total: 0, matched: 0, unauthorized: 0, lastCapturedAt: null }),
});
export type BusDirectoryItem = z.infer<typeof BusDirectoryItemSchema>;

export const BusDirectorySchema = z.object({ migrationReady: z.boolean().catch(true), buses: z.array(BusDirectoryItemSchema) });

export const IncidentSchema = z.looseObject({
  id: z.union([str, num]).transform(String),
  busId: num,
  busNumber: z.union([str, num]).nullish().transform((v) => (v == null ? null : String(v))),
  busRegistrationNo: nstr,
  incidentType: z.string().catch("UNKNOWN"),
  severity: z.string().catch("MEDIUM"),
  stopName: nstr,
  latitude: num.catch(0),
  longitude: num.catch(0),
  hasEvidence: z.boolean().nullish(),
  sightingCount: nnum,
  lastSeenAt: nstr,
  sightings: z
    .array(z.object({ id: z.union([str, num]).transform(String), door: nstr, capturedAt: str, hasEvidence: z.boolean().catch(false) }))
    .nullish()
    .transform((v) => v ?? []),
  status: str,
  createdAt: str,
  resolutionNotes: nstr,
  metadata: z.record(z.string(), z.unknown()).nullish(),
});
export type Incident = z.infer<typeof IncidentSchema>;

export const BusMonitorDetailSchema = z.looseObject({
  migrationReady: z.boolean().catch(true),
  bus: z.looseObject({
    id: num,
    busNumber: z.union([num, str]),
    registrationNo: z.string().catch(""),
    capacity: nnum,
    model: nstr,
    status: nstr,
    routeId: nstr,
    routeName: nstr,
  }),
  crew: z.object({ driverName: nstr, driverPhone: nstr, conductorName: nstr, conductorPhone: nstr }),
  gps: z
    .object({ latitude: num, longitude: num, speedKmh: num.catch(0), headingDeg: num.catch(0), ageSeconds: num, timestamp: nstr })
    .nullish()
    .transform((v) => v ?? null),
  mdvr: z
    .looseObject({
      deviceIdNo: z.string().catch(""),
      plateNo: nstr,
      server1Host: nstr,
      server2Host: nstr,
      cmsv6BaseUrl: nstr,
      streamLiveUrl: nstr,
      channels: z.array(RecorderChannelSchema).catch([]),
      channelHealthAt: nstr,
      online: z.boolean().nullish().transform((v) => v ?? null),
      snapshotIntervalS: num.catch(300),
      voltageV: nnum,
      sdUsedGb: nnum,
      sdTotalGb: nnum,
      signalDbm: nnum,
      lastHeartbeat: nstr,
      firmwareApp: nstr,
    })
    .nullish()
    .transform((v) => v ?? null),
  /** Latest fuel / odometer from the recorder (web BusMonitorDetail.fuel); fuelL null = no fuel sensor. */
  fuel: z
    .object({ at: z.string(), fuelL: z.number().nullable().catch(null), odometerKm: z.number().nullable().catch(null) })
    .nullish()
    .catch(null)
    .transform((v) => v ?? null),
  gateDevices: z.array(z.looseObject({ id: z.union([str, num]).transform(String), deviceMac: z.string().catch(""), kind: z.string().catch(""), door: z.string().catch("") })).catch([]),
  todayTrips: z.array(
    z.looseObject({
      tripId: str,
      status: str,
      shiftName: nstr,
      startTime: nstr,
      endTime: nstr,
      direction: nstr,
      routeName: nstr,
      currentStopIndex: num.catch(0),
      stopCount: num.catch(0),
      delayMinutes: num.catch(0),
      boarded: num.catch(0),
      assigned: num.catch(0),
      absent: num.catch(0),
    })
  ),
  mapRoute: z
    .object({
      id: str,
      name: nstr,
      currentStopIndex: nnum,
      stops: z.array(z.object({ id: str, name: str, latitude: num, longitude: num, order: num })),
    })
    .nullish()
    .transform((v) => v ?? null),
  roster: z.array(
    z.looseObject({
      id: z.union([str, num]).transform(String),
      studentId: str,
      studentName: nstr,
      studentCode: nstr,
      shiftName: nstr,
      shiftStart: nstr,
      stopName: nstr,
      chosenSeat: nstr,
      status: str,
      boardedAt: nstr,
      lastSeenAt: nstr,
    })
  ),
  incidents: z.array(IncidentSchema),
  recentCaptures: z
    .array(
      z.looseObject({
        id: z.union([str, num]).transform(String),
        door: z.string().catch(""),
        status: z.string().catch(""),
        outcome: nstr,
        capturedAt: str,
        matchedStudentName: nstr,
        matchDistance: nnum,
      })
    )
    .catch([]),
  captureStats: z
    .object({ total: num, matched: num, unauthorized: num, rejected: num, lastCapturedAt: nstr })
    .catch({ total: 0, matched: 0, unauthorized: 0, rejected: 0, lastCapturedAt: null }),
});
export type BusMonitorDetail = z.infer<typeof BusMonitorDetailSchema>;

export const BusDetailResponseSchema = z.object({ detail: BusMonitorDetailSchema });

export const RecordingSchema = z.object({
  channel: str,
  startS: num,
  endS: num,
  sizeMb: num.catch(0),
  alarm: z.boolean().catch(false),
  playable: z.boolean().optional(),
});
export type Recording = z.infer<typeof RecordingSchema>;

export const SeatCheckSchema = z.looseObject({
  checked_at: str,
  channel: z.string().catch(""),
  camera_moved: z.boolean().catch(false),
  people: nnum,
  not_on_seat: nnum,
  occupied: z.array(str).catch([]),
  unmarked: z.array(str).catch([]),
  hidden: z.array(str).catch([]),
  far: z.array(str).catch([]),
  object_seats: z.array(str).nullish().transform((v) => v ?? []),
});
export type SeatCheck = z.infer<typeof SeatCheckSchema>;

// ── Roll call (lib/boarding/roll-call.ts RollCallTallyView) ─────────────────────
const TallyRowSchema = z.looseObject({
  studentId: str,
  name: z.string().catch("Student"),
  phone: nstr,
  answeredAt: nstr,
  etaAt: nstr,
  locationOk: z.boolean().nullish().transform((v) => v ?? null),
  checkedIn: z.boolean().catch(false),
});
export const RollCallTallySchema = z.looseObject({
  counts: z.object({ IN_BUS: num, COMING: num, NOT_COMING: num, NO_REPLY: num, total: num }),
  buckets: z.object({ IN_BUS: z.array(TallyRowSchema), COMING: z.array(TallyRowSchema), NOT_COMING: z.array(TallyRowSchema), NO_REPLY: z.array(TallyRowSchema) }),
  farAway: z.array(TallyRowSchema).catch([]),
  notCheckedIn: z.array(TallyRowSchema).catch([]),
  headcountWarning: z.object({ people: num, inBus: num, countedAt: str }).nullish().transform((v) => v ?? null),
  rollCall: z.looseObject({ status: str, round: num.catch(1), maxRounds: num.catch(1), startedAt: str, closesAt: nstr }),
});
export type RollCallTally = z.infer<typeof RollCallTallySchema>;

// ── Security (incidents, seat alerts, face scans) ───────────────────────────────
export const SeatAlertSchema = z.looseObject({
  id: z.union([str, num]).transform(String),
  busId: num,
  busNumber: nnum,
  registrationNo: nstr,
  routeName: nstr,
  shiftName: nstr,
  channel: z.string().catch(""),
  alertKind: z.enum(["UNMARKED_RIDER", "NON_HUMAN_OBJECT", "CAMERA_MOVED"]).catch("UNMARKED_RIDER"),
  seats: z.array(str).catch([]),
  objectLabels: z.record(z.string(), z.string()).nullish().transform((v) => v ?? null),
  hasEvidence: z.boolean().catch(false),
  overlayBoxes: z
    .looseObject({
      seats: z.record(z.string(), z.array(num)).nullish(),
      people: z.array(z.array(num)).nullish(),
      bags: z.array(z.looseObject({ box: z.array(num), label: z.string().catch("") })).nullish(),
    })
    .nullish()
    .transform((v) => v ?? null),
  peopleCount: nnum,
  status: z.enum(["OPEN", "ACKNOWLEDGED", "RESOLVED"]).catch("OPEN"),
  resolutionKind: nstr,
  resolutionNotes: nstr,
  resolvedBy: nstr,
  resolvedAt: nstr,
  detectedAt: str,
});
export type SeatAlert = z.infer<typeof SeatAlertSchema>;

export const FaceScanSchema = z.looseObject({
  id: z.union([str, num]).transform(String),
  studentName: z.string().catch("Student"),
  busId: nnum,
  busNumber: nnum,
  registrationNo: nstr,
  channel: nstr,
  distance: nnum,
  autoDetected: z.boolean().nullish(),
  hasEvidence: z.boolean().nullish(),
  latitude: nnum,
  longitude: nnum,
  status: z.string().catch(""),
  timestamp: str,
});
export type FaceScan = z.infer<typeof FaceScanSchema>;

export const FaceMetricsSchema = z.object({
  metrics: z.looseObject({
    captures: num,
    decided: num.catch(0),
    matchRate: nnum,
    rosterMatchShare: nnum,
    unknownRate: nnum,
    unauthorizedIncidents: num.catch(0),
    falseAlertReports: num.catch(0),
    falseAlertRate: nnum,
    spoofRejected: num.catch(0),
    rejectedLowQuality: num.catch(0),
    latencyP50Ms: nnum,
    latencyP95Ms: nnum,
    offlineUploadShare: nnum,
    devices: z.object({ online: num, total: num, staleQueues: num.catch(0) }).catch({ online: 0, total: 0, staleQueues: 0 }),
    failedPending: num.catch(0),
    threshold: z.looseObject({ threshold: num, calibratedAt: nstr, fnmr: nnum }).nullish().transform((v) => v ?? null),
    outcomes: z.record(z.string(), num).catch({}),
  }),
  evaluation: z.object({ go: z.boolean(), checks: z.array(z.object({ name: str, ok: z.boolean() })) }),
});
export type FaceMetricsResponse = z.infer<typeof FaceMetricsSchema>;

// ── Combine buses (/api/merges, /api/merges/points, /api/dispatch) ──────────────
export const MergeSuggestionSchema = z.looseObject({
  id: z.union([str, num]).transform(String),
  orchestrationType: nstr,
  mergePointName: nstr,
  routeName: z.string().catch("Route not set"),
  secondaryRouteName: nstr,
  stitchedRouteName: nstr,
  sourceBusName: z.string().catch("Bus"),
  sourceOccupancy: num.catch(0),
  targetBusName: z.string().catch("Bus"),
  targetOccupancy: num.catch(0),
  targetCapacity: num.catch(0),
  combinedOccupancy: num.catch(0),
  remainingSeats: num.catch(0),
  estimatedDetourMinutes: nnum,
  fuelSavedLiters: nnum,
  status: str,
  rejectionReason: nstr,
  reviewedBy: nstr,
  reviewedAt: nstr,
  createdAt: str,
});
export type MergeSuggestion = z.infer<typeof MergeSuggestionSchema>;

export const ReconciliationSchema = z.looseObject({
  total_incoming_attendees: num.catch(0),
  total_absentees_pruned: num.catch(0),
});

export const MergesSchema = z.object({
  suggestions: z.array(MergeSuggestionSchema).catch([]),
  latestReconciliation: ReconciliationSchema.nullish().transform((v) => v ?? null),
});

export const MergePointSchema = z.looseObject({
  id: z.union([str, num]).transform(String),
  code: z.string().catch(""),
  name: z.string().catch(""),
  routeId: z.string().catch(""),
  routeName: nstr,
  stopName: nstr,
  isActive: z.boolean().nullish(),
});
export type MergePoint = z.infer<typeof MergePointSchema>;
export const MergePointsSchema = z.object({ points: z.array(MergePointSchema).catch([]) });

export const DispatchQueueSchema = z.object({
  config: z
    .object({ min_occupancy_percent: num, max_wait_minutes: num, progressive_dispatch_enabled: z.boolean() })
    .nullish()
    .transform((v) => v ?? null),
  queue: z
    .array(
      z.looseObject({
        id: z.union([str, num]).transform(String),
        busNumber: z.union([str, num]).transform(String),
        routeName: z.string().catch(""),
        capacity: num.catch(0),
        occupancy: num.catch(0),
        occupancyPercent: num.catch(0),
        status: z.string().catch(""),
        isReadyToDispatch: z.boolean().catch(false),
        dispatchStatus: z.string().catch("BOARDING"),
      })
    )
    .nullish()
    .transform((v) => v ?? []),
});
export type DispatchQueue = z.infer<typeof DispatchQueueSchema>;

/** Routes with their stops (GET /api/client-state, manager data set), for "Add a merge stop". */
export const ClientRoutesSchema = z.object({
  data: z.looseObject({
    routes: z
      .array(
        z.looseObject({
          id: str,
          name: z.string().catch("Route"),
          stops: z
            .array(z.looseObject({ stopId: str, stop: z.looseObject({ name: z.string().catch("Stop") }).nullish() }))
            .catch([]),
        })
      )
      .catch([]),
  }),
});

// ── Fee payments (/api/payments/approvals, view payment_submissions_full) ───────
export const PaymentSubmissionSchema = z.looseObject({
  id: z.union([str, num]).transform(String),
  student_id: nstr,
  student_name: nstr,
  full_name: nstr,
  student_id_code: nstr,
  amount: z.coerce.number().nullish().transform((v) => v ?? null),
  installment_no: nnum,
  total_installments: nnum,
  transaction_id: nstr,
  status: z.string().nullish().transform((v) => v ?? "PENDING"),
  reviewed_by: nstr,
  reviewed_at: nstr,
  created_at: nstr,
  primary_route_name: nstr,
  department: nstr,
});
export type PaymentSubmission = z.infer<typeof PaymentSubmissionSchema>;
export const PaymentSubmissionsSchema = z.object({ submissions: z.array(PaymentSubmissionSchema) });

// ── A run's duty (GET /api/crew/duty?tripId=; managers may open any run) ────────
const DutyStopSchema = z.looseObject({
  stopId: str,
  order: num,
  name: z.string().catch("Stop"),
  latitude: num.catch(0),
  longitude: num.catch(0),
  arrivalOffsetMinutes: num.catch(0),
  riders: nnum,
  skipped: z.boolean().nullish(),
});
export const DutyTripSchema = z.looseObject({
  id: str,
  status: str,
  startedAt: nstr,
  currentStopIndex: num.catch(0),
  manifestLocked: z.boolean().catch(false),
  bus: z.looseObject({
    id: num,
    busNumber: z.union([num, str]),
    registrationNo: z.string().catch(""),
    capacity: num.catch(40),
    seatLayout: nstr,
    totalRows: nnum,
    seatMap: z
      .object({ v: z.literal(1), layout: str, rows: num, backBench: z.boolean(), removed: z.array(str) })
      .nullish()
      .transform((v) => v ?? null),
  }),
  route: z
    .looseObject({ id: str, name: z.string().catch("Route"), direction: z.string().catch(""), stops: z.array(DutyStopSchema).catch([]) })
    .nullish()
    .transform((v) => v ?? null),
  shift: z
    .looseObject({ id: str, name: z.string().catch("Shift"), direction: z.string().catch(""), startTime: z.string().catch(""), endTime: z.string().catch("") })
    .nullish()
    .transform((v) => v ?? null),
  driverName: nstr,
  conductorName: nstr,
});
export type DutyTrip = z.infer<typeof DutyTripSchema>;

export const DutyPassengerSchema = z.looseObject({
  reservationId: z.union([str, num]).transform(String),
  studentId: str,
  fullName: z.string().catch("Rider"),
  studentIdCode: z.string().catch(""),
  phone: nstr,
  className: z.string().catch(""),
  boardingStopId: z.string().catch(""),
  boardingStopName: z.string().catch(""),
  seat: nstr,
  status: str,
  boardedAt: nstr,
  kind: z.enum(["STUDENT", "TEACHER"]).catch("STUDENT"),
});
export type DutyPassenger = z.infer<typeof DutyPassengerSchema>;

export const DutyHaltSchema = z.looseObject({
  studentId: str,
  studentName: z.string().catch("Student"),
  latitude: num.catch(0),
  longitude: num.catch(0),
  status: str,
  createdAt: str,
  updatedAt: z.string().catch(""),
});
export type DutyHalt = z.infer<typeof DutyHaltSchema>;

export const CrewDutySchema = z.looseObject({
  trip: DutyTripSchema.nullish().transform((v) => v ?? null),
  manifest: z.array(DutyPassengerSchema).catch([]),
  pendingHaltRequests: num.catch(0),
  haltRequests: z.array(DutyHaltSchema).catch([]),
  busLocation: z.object({ latitude: num, longitude: num, ageSeconds: num }).nullish().transform((v) => v ?? null),
  pastStopAlerts: z
    .array(z.object({ studentId: str, fullName: str, expectedStopName: str, currentStopName: str }))
    .catch([]),
});
export type CrewDuty = z.infer<typeof CrewDutySchema>;

export const HaltRequestsSchema = z.object({ requests: z.array(DutyHaltSchema).catch([]) });

// ── Boarding settings (GET /api/fleet/settings) ─────────────────────────────────
export const FleetSettingsSchema = z.object({
  settings: z
    .looseObject({
      attendanceMode: nstr,
      // Normalised (lib/boarding-locks.ts); missing → resolveLocks falls back to the attendance mode.
      validationLocks: validationLocksSchema.nullish(),
    })
    .nullish()
    .transform((v) => v ?? null),
});

export const PassColourFeedSchema = z.object({ serverNow: num, from: num, colours: z.array(str) });
export type PassColourFeed = z.infer<typeof PassColourFeedSchema>;

// ── Campus check-in QR (platform docs/BOARDING_LAYERS.md layer 4) ───────────────
/** GET /api/boarding/campus-token: rolling campus code (same shape as the bus rolling token, plus the campus). */
export const CampusTokenSchema = z.object({
  payload: z.object({
    qrPayloadString: str,
    token: str,
    stepSeconds: num,
    timeBlock: z.number().optional(),
    campusId: z.union([z.string(), z.number()]).nullish(),
    campusName: z.string().nullish(),
  }),
  campusId: z.union([z.string(), z.number()]).nullish(),
  campusName: z.string().nullish(),
  remainingInStepSec: z.number().optional(),
});
export type CampusToken = z.infer<typeof CampusTokenSchema>;
/** GET /api/transport-manager/campus-check-ins: today's campus-QR check-ins on the manager's campus. */
export const CampusCheckInSchema = z.object({
  name: str,
  studentIdCode: nstr,
  busNumber: z.union([z.string(), z.number()]).nullish().transform((v) => (v == null ? null : String(v))),
  seatNumber: z.union([z.string(), z.number()]).nullish().transform((v) => (v == null ? null : String(v))),
  at: str,
});
export type CampusCheckIn = z.infer<typeof CampusCheckInSchema>;
export const CampusCheckInsSchema = z.object({ items: z.array(CampusCheckInSchema).catch([]) });
