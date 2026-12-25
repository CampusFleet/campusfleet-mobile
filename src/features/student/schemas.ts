/**
 * Student API response shapes (web: lib/fares/*, lib/students/*, api/students/*). Ids that the server keeps
 * internal (trip ids, reservation ids) are never read here.
 */
import { z } from "zod";

const nstr = z.string().nullish().transform((v) => v ?? null);
const nnum = z.number().nullish().transform((v) => v ?? null);

export const PlanSchema = z.object({
  ready: z.boolean().default(true),
  profileDone: z.boolean().default(false),
  passActive: z.boolean().default(false),
  passEnabled: z.boolean().default(true),
  /** Pay per trip open to this student: campus allows it AND their zone has a per-trip fare. */
  perTripEnabled: z.boolean().default(false),
  /** The campus allows pay per trip, whatever the zone (false on servers before Jan 2027). */
  campusPerTripEnabled: z.boolean().default(false),
  billingMode: z.enum(["SUBSCRIPTION", "PER_TRIP"]).nullish().transform((v) => v ?? null),
  fee: nnum,
  farePaise: nnum,
  stopName: nstr,
  zoneName: nstr,
  hasStudent: z.boolean().default(false),
  hasAccess: z.boolean().default(false),
});
export type Plan = z.infer<typeof PlanSchema>;
export const PlanResponse = z.object({ plan: PlanSchema });

export const PassQuoteResponse = z.object({
  quote: z
    .object({
      feeDuePaise: z.number(),
      walletBalancePaise: z.number().default(0),
      coveredHeldPaise: z.number().default(0),
      duesPaise: z.number().default(0),
      fromWalletPaise: z.number().default(0),
      payNowPaise: z.number().default(0),
    })
    .nullish()
    .transform((v) => v ?? null),
});
export type PassQuote = NonNullable<z.infer<typeof PassQuoteResponse>["quote"]>;

export const StudentMeSchema = z.object({
  id: z.string(),
  fullName: nstr,
  email: nstr,
  phone: nstr,
  semester: nstr,
  campus: nstr,
  campusId: nstr,
  primaryStopId: nstr,
  emergencyContact: z.object({ name: nstr, phone: nstr }).nullish().transform((v) => v ?? { name: null, phone: null }),
  hasActiveSubscription: z.boolean().default(false),
  subscriptionExpiryDate: nstr,
  classId: nstr,
  className: nstr,
  zoneCode: nstr,
  paymentStatus: nstr,
  totalFeeDue: z.number().default(0),
  totalFeePaid: z.number().default(0),
  photoUrl: nstr,
  photoLocked: z.boolean().default(false),
  studentIdCode: nstr,
  homeLatitude: nnum,
  homeLongitude: nnum,
  homeAddress: nstr,
});
export type StudentMe = z.infer<typeof StudentMeSchema>;
export const StudentMeResponse = z.object({ student: StudentMeSchema.nullable() });

export const PendingRideSchema = z.object({
  shiftName: nstr,
  date: z.string(),
  departureTime: nstr,
  farePaise: z.number(),
  shortPaise: z.number(),
  cutoffAt: z.string(),
});
export type PendingRideView = z.infer<typeof PendingRideSchema>;

export const RefundSchema = z.object({
  id: z.string(),
  amountPaise: z.number(),
  status: z.enum(["PENDING", "PAID", "REJECTED", "FAILED"]),
  reason: nstr,
  decisionNote: nstr,
  createdAt: z.string(),
  decidedAt: nstr,
});
export type Refund = z.infer<typeof RefundSchema>;

export const WalletResponse = z.object({
  wallet: z.object({
    ready: z.boolean(),
    walletBalancePaise: z.number().default(0),
    duesPaise: z.number().default(0),
    kept: z.array(z.object({ shiftName: nstr, date: z.string().default(""), departureTime: nstr, amountPaise: z.number() })).default([]),
    ledger: z.array(z.object({ id: z.string(), kind: z.string(), amountPaise: z.number(), balanceAfter: z.number().default(0), note: nstr, createdAt: z.string() })).default([]),
  }),
  pendingRide: PendingRideSchema.nullish().transform((v) => v ?? null),
  refunds: z.object({ requests: z.array(RefundSchema).default([]), refundablePaise: z.number().default(0) }).nullish().transform((v) => v ?? { requests: [], refundablePaise: 0 }),
  pass: z.object({ feeDuePaise: z.number(), fromWalletPaise: z.number(), payNowPaise: z.number() }).nullish().transform((v) => v ?? null),
});
export type Wallet = z.infer<typeof WalletResponse>;

/** Bus and seat labels may arrive as numbers or strings; the app shows them as text ("37", "14", "A3"). */
const nlabel = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v == null || String(v).trim() === "" ? null : String(v).trim()));

export const PassTokenResponse = z.object({
  pass: z.object({ type: z.literal("DYNAMIC_PASS"), studentId: z.string(), window: z.number(), sig: z.string(), refreshInMs: z.number() }),
  colours: z.object({ serverNow: z.number(), from: z.number(), colours: z.array(z.string()) }).nullish().transform((v) => v ?? null),
  bus: z.object({ busNumber: nnum, shiftName: nstr, seatNumber: nlabel }).nullish().transform((v) => v ?? null),
});
export type PassToken = z.infer<typeof PassTokenResponse> & { receivedAt: number; sentAt: number };

/**
 * GET /api/students/boarding-options (platform docs/BOARDING_LAYERS.md): the boarding methods that work for this
 * student now. `bus` is the shift happening now, else the next one today (never trip ids).
 */
export const BoardingOptionsResponse = z.object({
  bus: z
    .object({ busNumber: nlabel, shiftName: nstr, seatNumber: nlabel, departs: nstr })
    .nullish()
    .transform((v) => v ?? null),
  methods: z
    .object({
      gps: z.boolean().default(true),
      gpsRadiusM: z.number().default(100),
      faceIdOnMyBus: z.boolean().default(false),
      rfid: z.boolean().default(false),
      esp32: z.boolean().default(false),
    })
    .default({ gps: true, gpsRadiusM: 100, faceIdOnMyBus: false, rfid: false, esp32: false }),
  // Missing → required (fail safe, like a failed request).
  faceIdRequiredAtOnboarding: z.boolean().default(true),
});
export type BoardingOptions = z.infer<typeof BoardingOptionsResponse>;

/** Success of POST /api/students/gps-check-in and /api/students/board-self-service (the latter adds `method`). */
export const BoardedResponse = z.object({
  busNumber: nlabel,
  seatNumber: nlabel,
  shiftName: nstr,
  alreadyBoarded: z.boolean().default(false),
  distanceM: nnum,
  method: nstr,
});

/** `{ success: false, code, message, distanceM? }` from the same two endpoints. Older servers send no `code`. */
export const BoardingRefusalResponse = z.object({
  code: z.string().nullish().transform((v) => (v ? v.trim().toUpperCase() : null)),
  message: nstr,
  error: nstr,
  distanceM: nnum,
  busNumber: nlabel,
});

export const RollCallResponse = z.object({
  active: z
    .object({
      rollCall: z.object({
        id: z.string(),
        busNumber: z.union([z.number(), z.string()]).nullish(),
        shiftName: nstr,
        routeName: nstr,
        departureTime: nstr,
        round: z.number().default(1),
        closesAt: nstr,
      }),
      myAnswer: z.object({ answer: z.string().default("NO_REPLY"), answeredAt: nstr, etaAt: nstr, locationOk: z.boolean().nullish() }),
    })
    .nullish()
    .transform((v) => v ?? null),
});
export type ActiveRollCall = NonNullable<z.infer<typeof RollCallResponse>["active"]>;

export const OutgoingSeatResponse = z.object({
  pending: z
    .object({ busNumber: nnum, shiftName: nstr, departureTime: nstr, confirmBy: nstr })
    .nullish()
    .transform((v) => v ?? null),
});
export type OutgoingSeat = NonNullable<z.infer<typeof OutgoingSeatResponse>["pending"]>;

export const LeaveEarlySchema = z.object({
  blocked: nstr,
  usualRide: z.object({ shiftName: z.string(), departs: z.string() }).nullish().transform((v) => v ?? null),
  options: z.array(z.object({ shiftId: z.string(), shiftName: z.string(), departs: z.string(), buses: z.array(z.number()).default([]) })).default([]),
  today: z
    .array(
      z.object({
        id: z.string(),
        status: z.enum(["PENDING", "APPROVED", "REJECTED", "WITHDRAWN"]),
        reason: z.string().default(""),
        shiftName: nstr,
        departs: nstr,
        busNumber: nnum,
        teacherRemarks: nstr,
        createdAt: nstr,
      })
    )
    .default([]),
});
export type LeaveEarly = z.infer<typeof LeaveEarlySchema>;

export const ShiftPrefsResponse = z.object({
  preferences: z.object({ preferredIncomingShiftId: nstr, preferredOutgoingShiftId: nstr }).default({ preferredIncomingShiftId: null, preferredOutgoingShiftId: null }),
  teacherDefaults: z
    .object({
      incomingShiftId: nstr,
      incomingShiftName: nstr,
      incomingStartTime: nstr,
      outgoingShiftId: nstr,
      outgoingShiftName: nstr,
      outgoingStartTime: nstr,
    })
    .partial()
    .default({}),
  eligibleIncoming: z.array(z.object({ id: z.string(), name: z.string(), startTime: nstr, endTime: nstr })).default([]),
  eligibleOutgoing: z.array(z.object({ id: z.string(), name: z.string(), startTime: nstr, endTime: nstr })).default([]),
  isTodayOff: z.boolean().default(false),
});
export type ShiftPrefs = z.infer<typeof ShiftPrefsResponse>;

export const SeatPrefsResponse = z.object({
  preferences: z.object({ rowPreference: nstr, positionPreference: nstr }).default({ rowPreference: null, positionPreference: null }),
});

const PartnerReq = z.object({ id: z.string(), sender_id: z.string(), sender_name: nstr, receiver_id: z.string(), receiver_name: nstr });
export type PartnerRequest = z.infer<typeof PartnerReq>;
export const SeatPartnersResponse = z.object({
  activePartnership: PartnerReq.nullish().transform((v) => v ?? null),
  incomingRequests: z.array(PartnerReq).default([]),
  outgoingRequests: z.array(PartnerReq).default([]),
  classmates: z.array(z.object({ id: z.string(), name: z.string(), className: nstr })).default([]),
});

export const PickupOptionSchema = z.object({
  stopId: z.string(),
  name: z.string(),
  landmark: nstr,
  latitude: z.number(),
  longitude: z.number(),
  distanceKm: z.number().default(0),
  walkMins: z.number().default(0),
  zoneId: nstr,
  zoneCode: nstr,
  zoneName: nstr,
  semesterFee: nnum,
  routeId: nstr,
  routeName: nstr,
});
export type PickupOption = z.infer<typeof PickupOptionSchema>;
export const PickupOptionsResponse = z.object({
  options: z.array(PickupOptionSchema).default([]),
  defaultStopId: nstr,
  outOfServiceArea: z.boolean().default(false),
});

export const HomeLocationResponse = z.object({
  home: z.object({ latitude: z.number(), longitude: z.number(), address: z.string().default("") }).nullish().transform((v) => v ?? null),
  stopId: nstr,
  campusId: nstr,
  zoneState: z.enum(["FREE", "ACTIVE_PASS", "PENDING_PAYMENT"]).nullish(),
  zoneLocked: z.boolean().nullish(),
  zoneId: nstr,
  currentZoneFeePaise: nnum,
  subscriptionExpiryDate: nstr,
  options: z.array(PickupOptionSchema).default([]),
  outOfServiceArea: z.boolean().default(false),
});
export type HomeLocation = z.infer<typeof HomeLocationResponse>;

export const UpgradeQuoteResponse = z.object({
  quote: z.object({
    fromZoneName: z.string(),
    toZoneName: z.string(),
    fromFeePaise: z.number(),
    toFeePaise: z.number(),
    totalDays: z.number(),
    remainingDays: z.number(),
    upgradePaise: z.number(),
    availablePaise: z.number(),
    shortPaise: z.number(),
    endDate: z.string().nullish(),
  }),
});
export type UpgradeQuote = z.infer<typeof UpgradeQuoteResponse>["quote"];

export const ConsentStatus = z.object({
  enrolled: z.boolean().default(false),
  templates: z.number().default(0),
  consentVersion: nstr,
  grantedAt: nstr,
  withdrawnAt: nstr,
  needsReconsent: z.boolean().default(false),
});
export type Consent = z.infer<typeof ConsentStatus>;

export const CampusesResponse = z.object({
  campuses: z.array(z.object({ id: z.string(), name: nstr, isPrimary: z.boolean().default(false), latitude: z.number(), longitude: z.number() })).default([]),
});
export type CampusOption = z.infer<typeof CampusesResponse>["campuses"][number];

export const AcademicResponse = z.object({
  courses: z.array(z.object({ id: z.string(), name: z.string(), short_name: nstr, total_semesters: nnum })).default([]),
  branches: z.array(z.object({ id: z.string(), course_id: nstr, code: nstr, name: z.string() })).default([]),
  specializations: z.array(z.object({ id: z.string(), branch_id: nstr, name: z.string(), short_label: nstr, is_default: z.boolean().nullish() })).default([]),
  classes: z
    .array(
      z.object({
        id: z.string(),
        name: nstr,
        campus_id: nstr,
        course_id: nstr,
        branch_id: nstr,
        specialization_id: nstr,
        semester: z.union([z.string(), z.number()]).nullish().transform((v) => (v == null ? null : String(v))),
        semester_num: nnum,
        section: nstr,
        section_name: nstr,
        is_active: z.boolean().nullish(),
      })
    )
    .default([]),
});
export type Academic = z.infer<typeof AcademicResponse>;

export const PaymentHistoryResponse = z.object({
  submissions: z
    .array(
      z.object({
        id: z.union([z.string(), z.number()]).transform(String),
        created_at: nstr,
        amount: z.union([z.number(), z.string()]).nullish().transform((v) => Number(v) || 0),
        status: z.string().nullish().transform((v) => v || "PENDING"),
        transaction_id: nstr,
        receipt_number: nstr,
      })
    )
    .default([]),
});

export const GeocodeResponse = z.object({
  results: z.array(z.object({ formattedAddress: z.string(), mainText: nstr, secondaryText: nstr, latitude: z.number(), longitude: z.number() })).nullish(),
  suggestions: z.array(z.object({ formattedAddress: z.string(), mainText: nstr, secondaryText: nstr, latitude: z.number(), longitude: z.number() })).nullish(),
  isFuzzy: z.boolean().nullish(),
});
export type GeoSuggestion = NonNullable<z.infer<typeof GeocodeResponse>["results"]>[number];
