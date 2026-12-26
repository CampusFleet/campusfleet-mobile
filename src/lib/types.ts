/**
 * Shared public/crew DTOs mirrored from CampusFleet server APIs.
 * Never add server secrets, DB clients, or student-facing trip_id/trip_code fields here.
 */

export interface RideStop {
  id: string;
  name: string;
  latitude?: number;
  longitude?: number;
  order?: number;
  plannedTime: string | null;
  estimatedTime?: boolean;
  skipped?: boolean;
}

export interface PublicInterCampusNotice {
  title: string;
  originCampusName: string | null;
  destinationCampusName: string | null;
  returnDate?: string | null;
  returnDepartureTime?: string | null;
  pausedScopes?: Array<"FULL_DAY" | "HOME_TO_CAMPUS" | "CAMPUS_TO_HOME">;
}

export interface PublicPendingRide {
  shiftName: string | null;
  date: string;
  departureTime: string | null;
  farePaise: number;
  shortPaise: number;
  cutoffAt: string;
}

export interface PublicRide {
  hasRide: boolean;
  busId?: number | null;
  busNumber: string | null;
  busModel: string | null;
  registrationNo: string | null;
  capacity?: number | null;
  shiftName: string | null;
  tripDate: string | null;
  departureTime: string | null;
  arrivalTime: string | null;
  direction?: string | null;
  routeName: string | null;
  routeColor?: string | null;
  myStopId: string | null;
  myStopLandmark?: string | null;
  home?: { latitude: number; longitude: number } | null;
  campus?: { name: string | null; latitude: number; longitude: number } | null;
  stops: RideStop[];
  conductor: { name: string | null; phone: string | null } | null;
  reservationStatus?: string | null;
  cancelledReturnNote?: string | null;
  paymentPending?: PublicPendingRide | null;
  interCampusNotice?: PublicInterCampusNotice | null;
}

/**
 * Boarding methods a campus switched on (transport_settings.validation_locks, platform docs/BOARDING_LAYERS.md).
 * Read server or cached values through `normalizeLocks` (src/lib/boarding-locks.ts), never the JSON directly.
 * Always-on backups are not locks: conductor's QR, transport manager's QR, bus pass scan, bus card check.
 */
export interface ValidationLocks {
  /** GPS check-in: the student's phone near their own bus (the default way to board). Missing in stored settings = on. */
  gps: boolean;
  /** Max phone-to-bus distance for GPS check-in, in metres (30–300, default 100). */
  gpsRadiusM: number;
  faceId: boolean;
  /** Face ID pilot: the buses Face ID runs on. Empty = every bus (Face ID is then required at onboarding). */
  faceIdBusIds: number[];
  rfid: boolean;
  /** ESP32 door display: rolling QR on a screen at the bus door (there is no static QR). */
  dynamicQr: boolean;
  /** Buses that use the door display. Empty = every bus of the campus (each bus also needs a display set up). */
  dynamicQrBusIds: number[];
}

export interface BoardingSettings {
  validationLocks: ValidationLocks;
  attendanceMode?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type?: string;
  isRead?: boolean;
  createdAt?: string;
}

export interface DutyStop {
  stopId: string;
  order: number;
  name: string;
  latitude?: number;
  longitude?: number;
  arrivalOffsetMinutes: number;
  riders?: number | null;
  skipped?: boolean;
}

export interface SeatMap {
  v: 1;
  layout: string;
  rows: number;
  backBench: boolean;
  removed: string[];
}

export interface DutyHalt {
  studentId: string;
  studentName: string;
  studentPhoto: string | null;
  latitude: number;
  longitude: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "COMPLETED" | string;
  createdAt: string;
  updatedAt: string;
}

export interface DutyTrip {
  id: string;
  status: string;
  startedAt: string | null;
  completedAt: string | null;
  currentStopIndex: number;
  bus: {
    id: number;
    busNumber: number;
    registrationNo: string;
    capacity: number;
    seatLayout?: string | null;
    totalRows?: number | null;
    teacherSeatsCount?: number | null;
    seatMap?: SeatMap | null;
  };
  route: {
    id: string;
    name: string;
    routeKind: "COMMUTER" | "INTER_CAMPUS";
    direction: string;
    stops: DutyStop[];
  } | null;
  shift: {
    id: string;
    name: string;
    direction: string;
    startTime: string;
    endTime: string;
  } | null;
  driverName: string | null;
  conductorName: string | null;
}

export interface DutyPassenger {
  reservationId: string;
  studentId: string;
  fullName: string;
  studentIdCode: string;
  className: string;
  boardingStopId: string;
  boardingStopName: string;
  seat: string | null;
  status: string;
  boardedAt: string | null;
  kind: "STUDENT" | "TEACHER";
  phone: string | null;
}

export interface PastStopAlert {
  studentId: string;
  fullName: string;
  expectedStopName: string;
  currentStopName: string;
}

export interface CrewDutyResponse {
  me: { name: string; role: string; staffId: string | null };
  trips: DutyTrip[];
  trip: DutyTrip | null;
  manifest: DutyPassenger[];
  pendingHaltRequests: number;
  haltRequests?: DutyHalt[];
  busLocation?: { latitude: number; longitude: number; ageSeconds: number } | null;
  pastStopAlerts?: PastStopAlert[];
}

export interface PendingAttendanceEvent {
  clientEventId: string;
  tripId: string;
  studentId: string;
  studentName: string;
  status: "BOARDED" | "ABSENT";
  seat?: string;
  method: "MANUAL_SELECT" | "SEAT_MAP_SELECT";
  recordedAt: string;
  lastError?: string;
}

export interface RideLive {
  status: "NO_RIDE" | "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "DELAYED";
  currentStopIndex: number | null;
  delayMinutes: number;
  boarded: boolean;
  seat: string | null;
  bus: {
    latitude: number;
    longitude: number;
    speedKmh: number;
    headingDeg: number;
    ageSeconds: number;
  } | null;
  halt: { status: string; updatedAt: string } | null;
}

export interface StudentRollCallView {
  rollCall: {
    id: string;
    busNumber: number | string | null;
    shiftName: string | null;
    routeName: string | null;
    departureTime: string | null;
    round: number;
    closesAt: string | null;
  };
  myAnswer: {
    answer: "IN_BUS" | "COMING" | "NOT_COMING" | "NO_REPLY" | string;
    answeredAt: string | null;
    etaAt: string | null;
    locationOk: boolean | null;
  };
}

export interface PublicRsvpInvite {
  title: string;
  originCampusName: string;
  destinationCampusName: string;
  tripDate: string;
  departureTime: string;
  returnDate: string | null;
  returnDepartureTime: string | null;
  busNumber: number | null;
  rsvpStatus: "INVITED" | "ACCEPTED" | "DECLINED" | "EXPIRED";
  cutoffAt: string | null;
  cutoffPassed: boolean;
  tripCancelled: boolean;
  manifestLocked: boolean;
  riderRole: "STUDENT" | "TEACHER";
  groupRef?: string;
}

export interface ChatConversation {
  id: string;
  name?: string;
  title?: string;
  type?: string;
  lastMessageText?: string | null;
  lastMessageAt?: string | null;
  unreadCount?: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderName: string;
  senderRole?: string;
  text: string;
  timestamp?: string;
  createdAt?: string;
  mine?: boolean;
  poll?: {
    question: string;
    totalVotes?: number;
    options: Array<{ id: string; text: string; votes?: number }>;
  } | null;
}

export interface LeaveEarlyOption {
  shiftId: string;
  shiftName: string;
  departs: string;
  buses: number[];
}

export interface LeaveEarlyRequest {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN";
  reason: string;
  shiftName: string | null;
  departs: string | null;
  busNumber: number | null;
  teacherRemarks: string | null;
  createdAt: string | null;
}

export interface LeaveEarlyState {
  blocked: string | null;
  usualRide: { shiftName: string; departs: string } | null;
  options: LeaveEarlyOption[];
  today: LeaveEarlyRequest[];
}

export interface WalletLedgerItem {
  id: string;
  kind: string;
  amountPaise: number;
  balanceAfter: number;
  note: string | null;
  createdAt?: string;
}

export interface WalletResponse {
  wallet: {
    ready: boolean;
    duesPaise: number;
    walletBalancePaise: number;
    kept?: Array<{ reservationId?: string; amountPaise: number; label?: string }>;
    ledger: WalletLedgerItem[];
  };
  pendingRide: { shiftName?: string | null; departureTime?: string | null; farePaise?: number | null } | null;
  refunds: Array<{ id: string; amountPaise: number; status: string; reason?: string | null }>;
  pass: { feeDuePaise: number; fromWalletPaise: number; payNowPaise: number } | null;
}
