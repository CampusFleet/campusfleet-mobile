/**
 * Shared public/crew DTOs mirrored from CampusFleet server APIs.
 * Never add server secrets, DB clients, or student-facing trip_id/trip_code fields here.
 */

export interface RideStop {
  id: string;
  name: string;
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
}

export interface PublicRide {
  hasRide: boolean;
  busNumber: string | null;
  busModel: string | null;
  registrationNo: string | null;
  shiftName: string | null;
  tripDate: string | null;
  departureTime: string | null;
  arrivalTime: string | null;
  routeName: string | null;
  myStopId: string | null;
  myStopLandmark?: string | null;
  stops: RideStop[];
  conductor: { name: string | null; phone: string | null } | null;
  reservationStatus?: string | null;
  cancelledReturnNote?: string | null;
  interCampusNotice?: PublicInterCampusNotice | null;
}

export interface ValidationLocks {
  faceId: boolean;
  dynamicQr: boolean;
  rfid: boolean;
  staticQr: boolean;
}

export interface BoardingSettings {
  validationLocks: ValidationLocks;
  attendanceMode?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  isRead?: boolean;
  createdAt?: string;
}

export interface DutyStop {
  stopId: string;
  order: number;
  name: string;
  arrivalOffsetMinutes: number;
  riders?: number | null;
  skipped?: boolean;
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

export interface CrewDutyResponse {
  me: { name: string; role: string; staffId: string | null };
  trips: DutyTrip[];
  trip: DutyTrip | null;
  manifest: DutyPassenger[];
  pendingHaltRequests: number;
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
