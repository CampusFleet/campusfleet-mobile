/**
 * Response shapes of the platform APIs the admin and super admin portals call. Only the fields the screens
 * read are listed; unknown fields are dropped. A mismatch shows "update the app" instead of half-parsed data.
 */
import { z } from "zod";

const str = z.string();
const optStr = z.string().nullish();
const num = z.coerce.number();

// GET /api/admin/users (lib/admin/user-directory.ts listDirectoryContext)
export const CampusOptionSchema = z.object({ id: str, name: str });
export const DirectoryUserSchema = z.object({
  id: str,
  fullName: str,
  email: z.string().default(""),
  role: str,
  phone: optStr,
  campusId: optStr,
  campus: optStr,
  provider: optStr,
  createdAt: optStr,
});
export const DirectorySchema = z.object({
  users: z.array(DirectoryUserSchema),
  campuses: z.array(CampusOptionSchema).default([]),
  actorCampus: CampusOptionSchema.nullish(),
  gaps: z.array(z.object({ campusId: str, name: str, role: str })).default([]),
});
export type Directory = z.infer<typeof DirectorySchema>;
export type DirectoryUser = z.infer<typeof DirectoryUserSchema>;
export type CampusOption = z.infer<typeof CampusOptionSchema>;

// GET /api/campus
export const CampusSchema = z.object({
  id: str,
  name: str,
  code: z.string().default(""),
  address: optStr,
  landmark: optStr,
  latitude: num,
  longitude: num,
  geofenceRadiusMeters: num.nullish(),
  fleetCapacity: num.nullish(),
  parkingBays: num.nullish(),
  contactPhone: optStr,
  contactEmail: optStr,
  isActive: z.boolean().nullish(),
  updatedAt: optStr,
});
export const CampusesSchema = z.object({ campuses: z.array(CampusSchema) });
export type Campus = z.infer<typeof CampusSchema>;

// GET /api/zones
export const ZoneSchema = z.object({
  id: str,
  campusId: optStr,
  campusName: optStr,
  code: str,
  name: str,
  corridorDescription: z.string().nullish(),
  semesterFee: num,
  installmentsAllowed: num.nullish(),
  /** Per-trip fare (one ride) in paise; null = not set (pay per trip not offered in this zone). */
  perTripFarePaise: z.number().nullish().transform((v) => (v != null && v > 0 ? v : null)),
  isActive: z.boolean().nullish(),
  updatedAt: optStr,
});
export const ZonesSchema = z.object({ zones: z.array(ZoneSchema) });
export type Zone = z.infer<typeof ZoneSchema>;

// GET /api/stops (campus-scoped for the caller)
export const StopSchema = z.object({
  id: str,
  name: str,
  code: z.string().default(""),
  latitude: num,
  longitude: num,
  landmark: optStr,
  campusId: optStr,
  zoneId: optStr,
  zoneCode: optStr,
  isBusMergeStop: z.boolean().nullish(),
  geofenceRadiusMeters: num.nullish(),
});
export const StopsSchema = z.object({ stops: z.array(StopSchema) });
export type Stop = z.infer<typeof StopSchema>;

// GET /api/maintenance/requests
export const MaintenanceSchema = z.object({
  id: str,
  serialNo: num.nullish(),
  date: optStr,
  vehicleNo: z.string().nullish(),
  busId: z.union([z.string(), z.number()]).nullish(),
  item: z.string().default(""),
  quantity: num.nullish(),
  rate: num.nullish(),
  amount: num.nullish(),
  defectDescription: z.string().nullish(),
  defectImageUrls: z.array(z.string()).nullish(),
  workDoneDescription: z.string().nullish(),
  workDoneImageUrls: z.array(z.string()).nullish(),
  paymentReceiptUrl: optStr,
  paymentTransactionId: optStr,
  status: z.string().default("OPEN"),
  requestedByName: optStr,
  approvedAt: optStr,
  completedAt: optStr,
  createdAt: optStr,
  remarks: z.string().nullish(),
});
export const MaintenanceListSchema = z.object({ requests: z.array(MaintenanceSchema) });
export type MaintenanceRequest = z.infer<typeof MaintenanceSchema>;

// GET /api/staff/salary/admin
export const PayrollStaffSchema = z.object({
  staffId: str,
  userId: optStr,
  employeeCode: z.string().nullish(),
  fullName: z.string().default("Staff"),
  email: optStr,
  phone: optStr,
  licenseNo: optStr,
  role: z.string().default(""),
  isActive: z.boolean().nullish(),
  baseSalary: num,
  paymentFrequency: z.string().default("MONTHLY"),
  payoutMethod: z.string().default("BANK_ACCOUNT"),
  accountHolderName: optStr,
  bankName: optStr,
  bankIfsc: optStr,
  bankAccountMasked: optStr,
  upiIdMasked: optStr,
  isPayoutConfigured: z.boolean().default(false),
  isVerified: z.boolean().nullish(),
  activeBonusAmount: num.default(0),
  activeBonusReason: optStr,
  netPayable: num,
  completedTripsMonth: num.nullish(),
  totalPaidYtd: num.nullish(),
  lastPayoutAt: optStr,
  lastPayoutAmount: num.nullish(),
  lastPayoutStatus: optStr,
});
export const RoleDefaultSchema = z.object({
  role: str,
  base_salary: num,
  payment_frequency: z.string().default("MONTHLY"),
  daily_allowance: num.nullish(),
  trip_bonus_rate: num.nullish(),
  description: optStr,
});
export const PayoutSchema = z.object({
  id: str,
  payout_ref: optStr,
  staff_id: optStr,
  role: optStr,
  cycle_period: optStr,
  base_amount: num.nullish(),
  bonus_amount: num.nullish(),
  net_amount: num.nullish(),
  payout_method: optStr,
  recipient_masked: optStr,
  status: z.string().default("PENDING"),
  gateway: optStr,
  paid_at: optStr,
  created_at: optStr,
});
export const PayrollSchema = z.object({
  staffList: z.array(PayrollStaffSchema).default([]),
  roleDefaults: z.array(RoleDefaultSchema).default([]),
  recentPayouts: z.array(PayoutSchema).default([]),
  stats: z
    .object({
      totalStaffCount: num.nullish(),
      configuredCount: num.nullish(),
      totalMonthlyObligation: num.nullish(),
      disbursedThisMonth: num.nullish(),
      driverCount: num.nullish(),
      conductorCount: num.nullish(),
      managerCount: num.nullish(),
    })
    .default({}),
});
export type Payroll = z.infer<typeof PayrollSchema>;
export type PayrollStaff = z.infer<typeof PayrollStaffSchema>;
export type RoleDefault = z.infer<typeof RoleDefaultSchema>;
export type Payout = z.infer<typeof PayoutSchema>;

// POST /api/staff/salary/admin/disburse
export const DisburseSchema = z.object({
  message: z.string().default(""),
  summary: z.object({ totalRecipients: num, successCount: num, failedCount: num, totalDisbursedInr: num }).nullish(),
  results: z
    .array(
      z.object({
        staffId: optStr,
        staffName: optStr,
        status: z.string().default(""),
        netAmount: num.nullish(),
        failureReason: optStr,
        recipientMasked: optStr,
      })
    )
    .default([]),
});
export type DisburseResult = z.infer<typeof DisburseSchema>;

// GET /api/audit-logs
export const AuditRowSchema = z.object({
  id: str,
  actor: z.object({ name: z.string().default("Unknown"), email: optStr, role: z.string().default("unknown"), userId: optStr }),
  action: z.string().default(""),
  entity: optStr,
  entityId: optStr,
  oldValue: z.unknown().optional(),
  newValue: z.unknown().optional(),
  reason: optStr,
  createdAt: optStr,
});
export const AuditPageSchema = z.object({ rows: z.array(AuditRowSchema), nextCursor: z.string().nullish() });
export type AuditRow = z.infer<typeof AuditRowSchema>;
export type AuditPage = z.infer<typeof AuditPageSchema>;
