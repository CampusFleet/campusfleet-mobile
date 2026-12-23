/** Response shapes of the super admin APIs (inter-campus routes and trips). Unknown fields are dropped. */
import { z } from "zod";
import { CampusSchema, StopSchema } from "@/features/admin/schemas";

const str = z.string();
const optStr = z.string().nullish();
const num = z.coerce.number();

// GET /api/super-admin/routes (lib/super-admin/routes.ts)
export const RouteStopSchema = z.object({
  stopId: str,
  stopOrder: num.nullish(),
  arrivalOffsetMinutes: num.nullish(),
  bufferTimeMinutes: num.nullish(),
});
export const RouteSchema = z.object({
  id: str,
  code: z.string().default(""),
  name: z.string().default(""),
  description: z.string().nullish(),
  routeKind: z.string().nullish(),
  color: optStr,
  isActive: z.boolean().nullish(),
  stops: z.array(RouteStopSchema).default([]),
  totalDistanceKm: num.nullish(),
  estimatedDurationMins: num.nullish(),
  campusId: optStr,
  originCampusId: optStr,
  destinationCampusId: optStr,
});
export const RoutesDataSchema = z.object({
  campuses: z.array(CampusSchema).default([]),
  routes: z.array(RouteSchema).default([]),
  stops: z.array(StopSchema).default([]),
});
export type InterCampusRoute = z.infer<typeof RouteSchema>;
export type RoutesData = z.infer<typeof RoutesDataSchema>;

// GET /api/super-admin/trips (lib/super-admin/inter-campus-trips.ts InterCampusWorkspaceData)
export const TripSchema = z.object({
  id: str,
  tripGroupId: optStr,
  tripLeg: z.enum(["SINGLE", "OUTBOUND", "RETURN"]).catch("SINGLE"),
  convoyIndex: num.default(1),
  convoySize: num.default(1),
  holdFleetUntilDate: optStr,
  title: z.string().default("Inter-campus trip"),
  tripDate: str,
  departureTime: z.string().default(""),
  arrivalTime: z.string().default(""),
  status: z.string().default("SCHEDULED"),
  originCampusId: z.string().default(""),
  originCampusName: z.string().default(""),
  destinationCampusId: z.string().default(""),
  destinationCampusName: z.string().default(""),
  routeName: z.string().default(""),
  busId: num.nullish(),
  busNumber: num.nullish(),
  busCapacity: num.nullish(),
  driverName: optStr,
  conductorName: optStr,
  pairedTripDate: optStr,
  pairedDepartureTime: optStr,
  pairedArrivalTime: optStr,
  pairedBusNumber: num.nullish(),
  notes: optStr,
  studentIds: z.array(str).default([]),
  teacherIds: z.array(str).default([]),
  studentNames: z.array(str).default([]),
  teacherNames: z.array(str).default([]),
  totalRiders: num.default(0),
  rsvpRequired: z.boolean().default(false),
  rsvpCutoffAt: optStr,
  rsvpOptimizedAt: optStr,
  rsvpOptimizationNote: optStr,
  rsvpCounts: z.object({ accepted: num, invited: num, declined: num, expired: num }).default({ accepted: 0, invited: 0, declined: 0, expired: 0 }),
  emailCounts: z.object({ sent: num, pending: num, failed: num }).default({ sent: 0, pending: 0, failed: 0 }),
});
export const WorkspaceSchema = z.object({
  ready: z.boolean().default(false),
  campuses: z.array(z.object({ id: str, name: str, code: z.string().default(""), hasCoordinates: z.boolean().nullish() })).default([]),
  students: z
    .array(z.object({ id: str, fullName: str, code: optStr, email: optStr, campusId: optStr, department: optStr, semester: z.union([z.string(), z.number()]).nullish() }))
    .default([]),
  teachers: z.array(z.object({ id: str, fullName: str, email: optStr, campusId: optStr })).default([]),
  trips: z.array(TripSchema).default([]),
});
export type Workspace = z.infer<typeof WorkspaceSchema>;
export type InterCampusTrip = z.infer<typeof TripSchema>;

const ConvoyBusSchema = z.object({
  busId: num,
  busNumber: num,
  capacity: num,
  unusedSeats: num.nullish(),
  driverName: optStr,
  conductorName: optStr,
  convoyIndex: num.default(1),
  assignedStudentCount: num.default(0),
  assignedTeacherCount: num.default(0),
  assignedTotal: num.default(0),
});
const WindowSchema = z.object({ tripDate: str, departureTime: str, arrivalTime: str });
export const PreviewSchema = z.object({
  preview: z.object({
    route: z.object({ id: optStr, name: str, mode: z.string(), distanceKm: num.nullish(), durationMins: num.nullish() }),
    outboundWindow: WindowSchema,
    returnWindow: WindowSchema.nullish(),
    spanDays: num.default(0),
    keepBusBetweenDays: z.boolean().default(true),
    overridePlan: z.array(z.unknown()).default([]),
    overrideSummary: z
      .object({ regularRidesToPause: num.default(0), alreadyBoardedCount: num.default(0), walletHoldReleasePaise: num.default(0), riderConflicts: z.array(str).default([]) })
      .nullish(),
    requiredBusCount: num.default(0),
    totalCampusActiveBuses: num.default(0),
    freeBusCount: num.default(0),
    totalFreeCapacity: num.default(0),
    cutoffMinutes: num.default(30),
    convoy: z.array(ConvoyBusSchema).default([]),
    returnConvoy: z.array(ConvoyBusSchema).default([]),
    warnings: z.array(str).default([]),
    error: z.string().nullish(),
  }),
});
export type AllocationPreview = z.infer<typeof PreviewSchema>["preview"];

/** Create / edit riders / cancel all answer with the refreshed workspace plus a summary. */
export const TripWriteSchema = WorkspaceSchema.extend({
  created: z
    .object({
      busNumbers: z.array(num).nullish(),
      busNumber: num.nullish(),
      returnBusNumbers: z.array(num).nullish(),
      rsvpRequired: z.boolean().nullish(),
      emailsQueued: num.nullish(),
      overrides: z.object({ studentsCancelled: num.nullish(), teachersCancelled: num.nullish() }).nullish(),
    })
    .nullish(),
  emailsQueued: num.nullish(),
  addedCount: num.nullish(),
  removedCount: num.nullish(),
  restored: z.object({ studentsRestored: num.nullish(), teachersRestored: num.nullish() }).nullish(),
});
export type TripWrite = z.infer<typeof TripWriteSchema>;
