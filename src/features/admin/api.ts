/**
 * Query keys and hooks for the admin portal (and the parts the super admin portal shares: accounts, campuses,
 * audit log). Every write invalidates the queries it changes. Identity comes from the session token only.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { perTripFareRupeesSchema } from "@/lib/zone-fare";
import {
  AuditPageSchema,
  CampusesSchema,
  DirectorySchema,
  DisburseSchema,
  MaintenanceListSchema,
  PayrollSchema,
  StopsSchema,
  ZonesSchema,
  type Campus,
} from "./schemas";

export const adminKeys = {
  directory: ["admin", "directory"] as const,
  campuses: ["admin", "campuses"] as const,
  zones: ["admin", "zones"] as const,
  stops: ["admin", "stops"] as const,
  maintenance: ["admin", "maintenance"] as const,
  payroll: ["admin", "payroll"] as const,
  audit: (filters: AuditFilters) => ["admin", "audit", filters] as const,
};

/**
 * /api/campus and /api/zones answer with `Cache-Control: public, s-maxage=3600`, so a CDN may serve a copy up
 * to an hour old right after an edit. A per-request value keeps admin screens current (see phase notes,
 * "Server changes needed").
 */
const fresh = () => ({ _: Date.now() });

// Accounts and roles ----------------------------------------------------------------------------------------

export function useDirectory() {
  return useQuery({ queryKey: adminKeys.directory, queryFn: () => api.get("/api/admin/users", { schema: DirectorySchema }) });
}

export function useChangeRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { userId: string; role: string; campusId?: string | null }) =>
      api.post<{ campusName?: string | null }>("/api/admin/update-role", v),
    onSettled: () => qc.invalidateQueries({ queryKey: adminKeys.directory }),
  });
}

export function useSetUserCampus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { userId: string; campusId: string | null }) => api.post<{ campusName?: string | null }>("/api/super-admin/user-campus", v),
    onSettled: () => qc.invalidateQueries({ queryKey: adminKeys.directory }),
  });
}

export function useInviteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { fullName: string; email: string; phone: string; role: string; campusId: string }) =>
      api.post<{ user?: { fullName?: string; role?: string; campusName?: string | null } }>("/api/transport-admin/users", v),
    onSettled: () => qc.invalidateQueries({ queryKey: adminKeys.directory }),
  });
}

// Campuses, zones, stops ------------------------------------------------------------------------------------

export function useCampuses() {
  return useQuery({ queryKey: adminKeys.campuses, queryFn: () => api.get("/api/campus", { query: fresh(), schema: CampusesSchema }) });
}

export function useZones(enabled = true) {
  return useQuery({
    queryKey: adminKeys.zones,
    enabled,
    queryFn: () => api.get("/api/zones", { query: { includeInactive: "true", ...fresh() }, schema: ZonesSchema }),
  });
}

export function useStops(enabled = true) {
  return useQuery({ queryKey: adminKeys.stops, enabled, queryFn: () => api.get("/api/stops", { schema: StopsSchema }) });
}

export interface ZoneInput {
  code: string;
  name: string;
  semesterFee: number;
  /** Rupees; null = not set (clears the fare). Checked with the server's rule before sending. */
  perTripFareRupees: number | null;
  installmentsAllowed: number;
  corridorDescription: string;
  isActive: boolean;
  campusId: string;
  assignedStopIds: string[];
}

export function useSaveZone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: ZoneInput & { id?: string }) => {
      const checked = { ...body, perTripFareRupees: perTripFareRupeesSchema.parse(body.perTripFareRupees) };
      return id ? api.patch(`/api/zones/${encodeURIComponent(id)}`, checked) : api.post("/api/zones", checked);
    },
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: adminKeys.zones }), qc.invalidateQueries({ queryKey: adminKeys.stops })]),
  });
}

export function useDeleteZone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/zones/${encodeURIComponent(id)}`),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: adminKeys.zones }), qc.invalidateQueries({ queryKey: adminKeys.stops })]),
  });
}

export type CampusInput = Omit<Campus, "id" | "updatedAt">;

export function useSaveCampus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: CampusInput & { id?: string }) => (id ? api.patch("/api/campus", { id, ...body }) : api.post("/api/campus", body)),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: adminKeys.campuses }), qc.invalidateQueries({ queryKey: adminKeys.directory })]),
  });
}

export function useDeleteCampus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete("/api/campus", { query: { id } }),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: adminKeys.campuses }), qc.invalidateQueries({ queryKey: adminKeys.directory })]),
  });
}

// Maintenance -----------------------------------------------------------------------------------------------

export function useMaintenance() {
  return useQuery({ queryKey: adminKeys.maintenance, queryFn: () => api.get("/api/maintenance/requests", { schema: MaintenanceListSchema }) });
}

export function useCreateMaintenance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      vehicleNo: string;
      item: string;
      quantity: number;
      rate: number;
      amount: number;
      defectDescription: string;
      defectImageUrls: string[];
      remarks: string;
    }) => api.post("/api/maintenance/requests", body),
    onSettled: () => qc.invalidateQueries({ queryKey: adminKeys.maintenance }),
  });
}

export function useUpdateMaintenance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; status: string; workDoneDescription?: string; workDoneImageUrls?: string[]; paymentReceiptUrl?: string; paymentTransactionId?: string }) =>
      api.patch(`/api/maintenance/requests/${encodeURIComponent(id)}`, body),
    onSettled: () => qc.invalidateQueries({ queryKey: adminKeys.maintenance }),
  });
}

/** Uploads one photo (JPEG from the camera) and returns its URL. */
export async function uploadMaintenancePhoto(uri: string): Promise<string> {
  const form = new FormData();
  form.append("file", { uri, name: `photo-${Date.now()}.jpg`, type: "image/jpeg" } as unknown as Blob);
  const res = await api.post<{ url?: string }>("/api/maintenance/upload", form);
  if (!res?.url) throw new Error("Could not upload the photo.");
  return res.url;
}

// Payroll ---------------------------------------------------------------------------------------------------

export function usePayroll() {
  return useQuery({
    queryKey: adminKeys.payroll,
    // Bank details are masked, but payroll still stays off the device cache.
    meta: { persist: false },
    queryFn: () => api.get("/api/staff/salary/admin", { schema: PayrollSchema }),
  });
}

function usePayrollMutation<V>(fn: (v: V) => Promise<{ message?: string } & Record<string, unknown>>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: adminKeys.payroll }) });
}

export const useSaveStaffPay = () =>
  usePayrollMutation((v: { staffId: string; baseSalary: number; paymentFrequency: string }) => api.put("/api/staff/salary/admin/staff-config", v));

export const useSaveBonus = () =>
  usePayrollMutation((v: { staffId: string; bonusAmount: number; bonusReason: string }) => api.put("/api/staff/salary/admin/staff-config", v));

export const useSyncToRoleRate = () =>
  usePayrollMutation((staffIds: string[]) => api.put("/api/staff/salary/admin/staff-config", { action: "SYNC_TO_BENCHMARK", staffIds }));

export const useSavePayoutDetails = () =>
  usePayrollMutation(
    (v: {
      staffId: string;
      userId?: string | null;
      payoutMethod: "BANK_ACCOUNT" | "UPI";
      accountHolderName: string;
      bankName: string;
      bankIfsc: string;
      bankAccount: string;
      upiId: string;
    }) => api.put("/api/staff/salary/profile", v)
  );

export const useSaveRoleRate = () =>
  usePayrollMutation((v: { role: string; baseSalary: number; paymentFrequency: string; applyToExistingStaff: boolean }) =>
    api.put("/api/staff/salary/admin/role-defaults", v)
  );

export const useCascadeRoleRate = () => usePayrollMutation((role: string) => api.post("/api/staff/salary/admin/role-defaults", { role, action: "CASCADE" }));

export function useDisburse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { mode: "SINGLE"; staffId: string } | { mode: "SELECTED"; staffIds: string[] } | { mode: "BATCH"; frequencyFilter: string }) =>
      api.post("/api/staff/salary/admin/disburse", v, { schema: DisburseSchema }),
    onSettled: () => qc.invalidateQueries({ queryKey: adminKeys.payroll }),
  });
}

// Audit log -------------------------------------------------------------------------------------------------

export interface AuditFilters {
  q: string;
  role: string;
  action: string;
  from: string;
  to: string;
}

export function useAuditLog(filters: AuditFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: adminKeys.audit(filters),
    enabled,
    meta: { persist: false },
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.get("/api/audit-logs", {
        query: { q: filters.q.trim(), role: filters.role, action: filters.action, from: filters.from, to: filters.to, cursor: pageParam, limit: 50 },
        schema: AuditPageSchema,
      }),
    getNextPageParam: (last) => last.nextCursor ?? null,
  });
}
