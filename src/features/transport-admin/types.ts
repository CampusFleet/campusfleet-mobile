/**
 * Transport admin data shapes, mirrored from the web (platform/src/lib/types.ts and the API routes the
 * transport admin desk calls). Staff-only: these screens may show trip ids, never the rider apps.
 */

export type ShiftType = "MORNING" | "AFTERNOON" | "EVENING" | "NIGHT" | string;
export type ShiftDirection = "HOME_TO_CAMPUS" | "CAMPUS_TO_HOME";

export interface SeatMap {
  v: 1;
  layout: string;
  rows: number;
  backBench: boolean;
  removed: string[];
}

export interface Bus {
  id: number;
  busNumber: number;
  registrationNo: string;
  model: string;
  capacity: number;
  seatLayout: string;
  totalRows?: number;
  status: string;
  gpsDeviceId: string;
  rfidDeviceId?: string;
  insuranceExpiry: string;
  maintenanceDueDate: string;
  currentRouteId?: string | null;
  teacherSeatsCount?: number;
  seatMap?: SeatMap | null;
}

export interface ShiftPendingChange {
  from: string;
  startTime: string | null;
  endTime: string | null;
  bookingCutoffMins: number | null;
}

export interface Shift {
  id: string;
  name: string;
  shiftType: ShiftType;
  direction: string;
  startTime: string;
  endTime: string;
  bookingCutoffMins: number;
  isSpecial?: boolean;
  isActive?: boolean;
  campusId?: string | null;
  pendingChange?: ShiftPendingChange | null;
}

export interface Stop {
  id: string;
  name: string;
  code: string;
  latitude: number;
  longitude: number;
  landmark: string;
  geofenceRadiusMeters: number;
  campusId?: string;
  campus?: string;
  isBusMergeStop?: boolean;
  zoneId?: string;
  zoneCode?: string;
}

export interface RouteStop {
  stopId: string;
  stopOrder: number;
  arrivalOffsetMinutes: number;
  bufferTimeMinutes: number;
  stop: Stop;
}

export interface Route {
  id: string;
  code: string;
  name: string;
  description: string;
  routeKind: "COMMUTER" | "INTER_CAMPUS" | string;
  color: string;
  isActive: boolean;
  stops: RouteStop[];
  totalDistanceKm: number;
  estimatedDurationMins: number;
  campusId?: string;
  originCampusId?: string;
  destinationCampusId?: string;
  restZoneId?: string | null;
}

export interface Campus {
  id: string;
  name: string;
  code: string;
  address?: string;
  landmark?: string;
  city?: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters: number;
  fleetCapacity?: number;
  parkingBays?: number;
  isActive?: boolean;
}

export interface Student {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  department: string;
  semester: string;
  primaryStopId: string;
  primaryRouteId: string;
  campusId?: string;
  campus?: string;
  transportAccessSuspended: boolean;
  hasActiveSubscription: boolean;
  classId?: string;
  className?: string;
  zoneCode?: string;
  paymentStatus?: string;
  photoUrl?: string;
  studentIdCode?: string;
  rfidCardId?: string;
  section?: string;
  photoLocked?: boolean;
  emergencyContact?: { name: string | null; relationship: string | null; phone: string | null } | null;
}

export interface Staff {
  id: string;
  userId: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: string;
  isActive: boolean;
}

export interface Trip {
  id: string;
  tripCode: string;
  routeId: string;
  busId: number;
  shiftId: string;
  driverId: string;
  conductorId: string;
  tripDate: string;
  status: string;
}

export interface Booking {
  id: string;
  bookingCode: string;
  studentId: string;
  tripId: string;
  busId?: number;
  bookingDate?: string;
  boardingStopId: string;
  status: string;
  waitlistPosition?: number;
  seatNumber?: string;
  boardedAt?: string;
  createdAt: string;
}

export interface TransitZone {
  id?: string;
  code: string;
  name: string;
  corridorDescription: string;
  semesterFee: number;
  installmentsAllowed: number;
  /** Per-trip fare (one ride) in paise; null / missing = not set. */
  perTripFarePaise?: number | null;
  campusId?: string;
  isActive?: boolean;
}

export interface UserAccount {
  id: string;
  email: string;
  fullName: string;
  role: string;
  phone?: string | null;
  campusId?: string;
  campus?: string;
  createdAt?: string;
}

/** GET /api/client-state for manage roles (campus-scoped admin data set). */
export interface ClientState {
  scope: "manage" | "basic";
  campuses: Campus[];
  stops: Stop[];
  routes: Route[];
  shifts: Shift[];
  transitZones: TransitZone[];
  buses: Bus[];
  students: Student[];
  staff: Staff[];
  users: UserAccount[];
  trips: Trip[];
  bookings: Booking[];
}

/** Boarding checks (transport_settings.validation_locks): the shared type, read through `normalizeLocks`. */
export type { ValidationLocks } from "@/lib/types";

/** GET /api/transport-manager/fleet-live and /api/transport-admin/trips?date= (FleetRun). */
export interface FleetRun {
  tripId: string;
  status: string;
  currentStopIndex?: number;
  stopCount?: number;
  delayMinutes?: number;
  bus: { id: number; number: string | number | null; registrationNo: string | null; capacity: number | null } | null;
  routeName: string | null;
  routeId: string | null;
  shiftId: string | null;
  shift: { name: string | null; start: string | null; end: string | null; direction: string | null } | null;
  driverName: string | null;
  conductorName: string | null;
  riders: { assigned: number; boarded: number; absent: number };
  gps?: { latitude: number; longitude: number; speedKmh: number; headingDeg: number; ageSeconds: number } | null;
}

export interface TripDay {
  date: string;
  runs: number;
  buses: number;
  shifts: number;
  completed: number;
  inProgress: number;
}

export interface FleetDay {
  readiness: { shiftId: string; runs: number; withBus: number; short: { place: string; name: string; count: number }[] }[];
  suggestions: { id: string; placeName: string; overBy: number; busNumber: string | null; toName: string | null; extraEmptyMin: number | null; status: string }[];
}

export interface LiveMerge {
  id: string;
  merge_stop_name: string | null;
  from_bus: string;
  to_bus: string;
  moving: number;
  status: string;
  execute_at: string;
}

export interface DutyPassenger {
  reservationId: string;
  studentId: string;
  fullName: string;
  studentIdCode: string;
  photoUrl: string;
  phone: string | null;
  className: string;
  boardingStopId: string;
  boardingStopName: string;
  seat: string | null;
  status: string;
  boardedAt: string | null;
  kind: "STUDENT" | "TEACHER";
}

export interface DutyStop {
  stopId: string;
  order: number;
  name: string;
  latitude: number;
  longitude: number;
  arrivalOffsetMinutes: number;
  riders?: number | null;
  skipped?: boolean;
}

/** GET /api/crew/duty?tripId= (managers may open any run of their campuses). */
export interface CrewDuty {
  trip: DutyTrip | null;
  manifest: DutyPassenger[];
  busLocation: { latitude: number; longitude: number; ageSeconds: number } | null;
  pendingHaltRequests: number;
}

export interface DutyTrip {
  id: string;
  status: string;
  currentStopIndex: number;
  bus: { id: number; busNumber: number; registrationNo: string; capacity: number; seatLayout: string; totalRows: number | null; teacherSeatsCount: number; seatMap: SeatMap | null };
  route: { id: string; name: string; stops: DutyStop[] } | null;
  shift: { id: string; name: string; direction: string; startTime: string; endTime: string } | null;
  driverName: string | null;
  conductorName: string | null;
}

/** GET /api/transport-manager/fleet-plan. */
export interface PlanBus {
  id: number;
  number: number;
  registrationNo: string | null;
  capacity: number | null;
  status: string | null;
  routeId: string | null;
  driverId: string | null;
  conductorId: string | null;
  today: { tripId: string; shift: string; start: string | null; status: string; driverId: string | null; conductorId: string | null }[];
}
export interface PlanStaff {
  id: string;
  name: string;
  role: "driver" | "conductor";
  phone: string | null;
  licenseNo: string | null;
  loginEmail: string | null;
}
export interface PlanRoute {
  id: string;
  name: string;
  stops: number;
  riders: number;
}
export interface FleetPlan {
  ready: boolean;
  buses: PlanBus[];
  staff: PlanStaff[];
  routes: PlanRoute[];
}

export interface RestZone {
  id: string;
  name: string;
  code: string;
  latitude: number;
  longitude: number;
  landmark?: string;
  fleetCapacity?: number | null;
  campusId?: string | null;
  isActive?: boolean;
}
