/** Query keys and hooks for the super admin portal (inter-campus routes and trips). Campuses and accounts reuse the admin hooks. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "@/api/client";
import { adminKeys } from "@/features/admin/api";
import { PreviewSchema, RoutesDataSchema, TripWriteSchema, WorkspaceSchema, type Workspace } from "./schemas";

export const superKeys = {
  routes: ["super-admin", "routes"] as const,
  trips: ["super-admin", "trips"] as const,
  preview: (body: PreviewInput) => ["super-admin", "trip-preview", body] as const,
};

export function useInterCampusRoutes() {
  return useQuery({ queryKey: superKeys.routes, queryFn: () => api.get("/api/super-admin/routes", { schema: RoutesDataSchema }) });
}

export interface RouteSaveInput {
  id?: string;
  name: string;
  code: string;
  description: string;
  routeKind: "INTER_CAMPUS";
  campusId: string;
  originCampusId: string;
  destinationCampusId: string;
  restZoneId: null;
  color: string;
  totalDistanceKm: number;
  estimatedDurationMins: number;
  isActive: boolean;
  stops: Array<{ stopId: string; stopOrder: number; arrivalOffsetMinutes: number; bufferTimeMinutes: number }>;
  newStops?: Array<Record<string, unknown>>;
}

export function useSaveInterCampusRoute() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RouteSaveInput) => api.put<{ id?: string }>("/api/super-admin/routes", body),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: superKeys.routes }), qc.invalidateQueries({ queryKey: adminKeys.stops })]),
  });
}

export function useDeleteInterCampusRoute() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deactivated?: boolean }>("/api/super-admin/routes", { query: { id } }),
    onSettled: () => qc.invalidateQueries({ queryKey: superKeys.routes }),
  });
}

export function useTripsWorkspace() {
  return useQuery({ queryKey: superKeys.trips, queryFn: () => api.get("/api/super-admin/trips", { schema: WorkspaceSchema }) });
}

export interface PreviewInput {
  tripDate: string;
  departureTime: string;
  originCampusId: string;
  destinationCampusId: string;
  riderCount: number;
  studentIds: string[];
  teacherIds: string[];
  addReturnTrip: boolean;
  returnDate: string | null;
  returnDepartureTime: string | null;
  overrideMode: "SMART" | "FULL_DAY";
  keepBusBetweenDays: boolean;
  rsvpRequired: boolean;
}

/** Dry-run of route, bus convoy, crew and daily-ride override for the trip being scheduled. Never cached on disk. */
export function useTripPreview(body: PreviewInput | null) {
  return useQuery({
    queryKey: superKeys.preview(body as PreviewInput),
    enabled: Boolean(body),
    meta: { persist: false },
    staleTime: 15_000,
    queryFn: ({ signal: _signal }) => api.post("/api/super-admin/trips", body, { query: { preview: 1 }, schema: PreviewSchema }).then((r) => r.preview),
  });
}

/** Writes return the refreshed workspace; put it in the cache so the list updates at once. */
function useTripWrite<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: V) => {
      const parsed = TripWriteSchema.safeParse(await fn(v));
      if (!parsed.success) throw new Error("The change was saved, but this app version cannot read the reply. Pull to refresh, or update the app.");
      return parsed.data;
    },
    onSuccess: (res) => {
      const { created: _c, emailsQueued: _e, addedCount: _a, removedCount: _r, restored: _s, ...workspace } = res;
      qc.setQueryData<Workspace>(superKeys.trips, workspace);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: superKeys.trips }),
  });
}

export const useCreateTrip = () => useTripWrite((body: PreviewInput & { title: string; notes: string | null }) => api.post("/api/super-admin/trips", body));

export const useUpdateTripRiders = () =>
  useTripWrite(({ id, ...body }: { id: string; studentIds: string[]; teacherIds: string[]; applyToPairedLeg: boolean }) =>
    api.patch(`/api/super-admin/trips/${encodeURIComponent(id)}`, body)
  );

export const useCancelTrip = () =>
  useTripWrite(({ id, ...body }: { id: string; reason: string; applyToPairedLeg: boolean }) => api.delete(`/api/super-admin/trips/${encodeURIComponent(id)}`, { body }));

// ── Terms and Conditions (web: /super-admin/terms, GET/POST/DELETE /api/super-admin/terms) ──
const TermsSectionSchema = z.object({ title: z.string(), points: z.array(z.string()) });
const TermsVersionSchema = z.object({
  version: z.string(),
  summary: z.string(),
  sections: z.array(TermsSectionSchema),
  effectiveAt: z.string(),
  publishedAt: z.string(),
  cancelledAt: z.string().nullable(),
  recipients: z.number(),
});
const TermsAdminSchema = z.object({ versions: z.array(TermsVersionSchema), contactEmail: z.string().nullable() });
const termsKey = ["super-admin", "terms"] as const;
export function useTermsAdmin() {
  return useQuery({ queryKey: termsKey, queryFn: () => api.get("/api/super-admin/terms", { schema: TermsAdminSchema }), meta: { persist: false } });
}
export function usePublishTerms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { effectiveAt: string; summary: string; sections: { title: string; points: string[] }[] }) =>
      api.post("/api/super-admin/terms", body, { schema: z.object({ version: TermsVersionSchema }) }),
    onSettled: () => qc.invalidateQueries({ queryKey: termsKey }),
  });
}
export function useCancelTerms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (version: string) => api.delete("/api/super-admin/terms", { query: { version } }),
    onSettled: () => qc.invalidateQueries({ queryKey: termsKey }),
  });
}
