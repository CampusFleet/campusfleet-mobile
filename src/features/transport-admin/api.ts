/**
 * Transport admin data: query keys, reads and writes. Every screen reads through these hooks (TanStack Query)
 * and every write invalidates what it changed, so no screen keeps a stale local copy (the web's shift-delete
 * fix: lists always come from the query cache after a write).
 *
 * Most master data (buses, routes, stops, campuses, students, staff, trips, bookings, zones) comes from
 * GET /api/client-state, the same campus-scoped admin data set the website's client store loads. After a
 * write it is re-read with `?fresh=1` (honoured for manage roles), like the web store does.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { api } from "@/api/client";
import { apiFetch } from "@/lib/auth";
import { normalizeLocks } from "@/lib/boarding-locks";
import {
  clientStateSchema,
  cutoffAdviceSchema,
  fleetPlanSchema,
  fuelEventSchema,
  fuelEventsResponseSchema,
  fuelPricesResponseSchema,
  fuelSummarySchema,
  shiftsResponseSchema,
  type FuelEvent,
} from "./schemas";
import type {
  ClientState,
  CrewDuty,
  DutyPassenger,
  DutyTrip,
  FleetDay,
  FleetPlan,
  FleetRun,
  LiveMerge,
  RestZone,
  Shift,
  TripDay,
  ValidationLocks,
} from "./types";
import type { CutoffAdvice } from "./lib/cutoff";

export const taKeys = {
  all: ["ta"] as const,
  clientState: ["ta", "client-state"] as const,
  settings: ["ta", "fleet-settings"] as const,
  shifts: ["ta", "shifts"] as const,
  cutoffAdvice: (campusId: string) => ["ta", "cutoff-advice", campusId] as const,
  tripDays: (before: string | null) => ["ta", "trip-days", before ?? "latest"] as const,
  tripDay: (date: string) => ["ta", "trip-day", date] as const,
  fleetDay: (date: string) => ["ta", "fleet-day", date] as const,
  liveMerges: (date: string) => ["ta", "live-merges", date] as const,
  riders: (tripId: string) => ["ta", "riders", tripId] as const,
  fleetLive: ["ta", "fleet-live"] as const,
  duty: (tripId: string) => ["ta", "duty", tripId] as const,
  fleetPlan: ["ta", "fleet-plan"] as const,
  teacherRides: ["ta", "teacher-rides"] as const,
  teacherRide: (userId: string) => ["ta", "teacher-ride", userId] as const,
  demand: ["ta", "demand"] as const,
  approvals: ["ta", "payment-approvals"] as const,
  fares: ["ta", "fares"] as const,
  walletRefunds: ["ta", "wallet-refunds"] as const,
  walletReport: (from: string, to: string) => ["ta", "wallet-report", from, to] as const,
  classes: ["ta", "classes"] as const,
  classTeachers: ["ta", "class-teachers"] as const,
  classStudents: (id: string) => ["ta", "class", id] as const,
  salary: ["ta", "salary"] as const,
  maintenance: ["ta", "maintenance"] as const,
  latestTap: ["ta", "latest-tap"] as const,
  gateDevices: ["ta", "gate-devices"] as const,
  users: ["ta", "users"] as const,
  fleetAreas: ["ta", "fleet-areas"] as const,
  restZones: ["ta", "rest-zones"] as const,
  cameras: (busId: number) => ["ta", "cameras", busId] as const,
  audit: (filters: string) => ["ta", "audit", filters] as const,
  fuel: ["ta", "fuel"] as const,
  fuelSummary: (month: string) => ["ta", "fuel", "summary", month] as const,
  fuelEvents: (filters: string) => ["ta", "fuel", "events", filters] as const,
  fuelPrices: ["ta", "fuel", "prices"] as const,
};
// ── Fuel (web /transport-admin/fuel). Loaded on open and by pull to refresh; no polling. ────────
export function useFuelSummary(month: string) {
  return useQuery({
    queryKey: taKeys.fuelSummary(month),
    queryFn: () => api.get("/api/transport-admin/fuel/summary", { query: { month }, schema: fuelSummarySchema }),
  });
}
export interface FuelEventFilters {
  kind?: "REFUEL" | "DROP";
  unreviewed?: boolean;
}
export function useFuelEvents(f: FuelEventFilters) {
  const query = { ...(f.kind ? { kind: f.kind } : {}), ...(f.unreviewed ? { unreviewed: 1 } : {}) };
  return useQuery({
    queryKey: taKeys.fuelEvents(JSON.stringify(query)),
    queryFn: () => api.get("/api/transport-admin/fuel/events", { query, schema: fuelEventsResponseSchema }),
  });
}
export function useFuelPrices() {
  return useQuery({ queryKey: taKeys.fuelPrices, queryFn: () => api.get("/api/transport-admin/fuel/prices", { schema: fuelPricesResponseSchema }) });
}
export function useUpdateFuelEvent() {
  return useAction(
    async (v: { id: string; billRupees?: number | null; note?: string | null; reviewed?: boolean }): Promise<FuelEvent> => {
      const { id, ...body } = v;
      const r = await api.patch<{ event: unknown }>(`/api/transport-admin/fuel/events/${encodeURIComponent(id)}`, body);
      return fuelEventSchema.parse(r.event);
    },
    { invalidate: [taKeys.fuel] }
  );
}
export function useFuelReceipt() {
  return useAction(
    (v: { id: string; base64: string }) => api.post(`/api/transport-admin/fuel/events/${encodeURIComponent(v.id)}/receipt`, { image: v.base64 }),
    { invalidate: [taKeys.fuel] }
  );
}
export function useSetFuelPrice() {
  return useAction(
    (v: { campusId: string; fuelType: string; pricePerLitreRupees: number; effectiveFrom: string }) => api.post("/api/transport-admin/fuel/prices", v),
    { invalidate: [taKeys.fuel] }
  );
}

// ── Client state (master data) ──────────────────────────────────────────────

let freshNext = false;

async function fetchClientState(): Promise<ClientState> {
  const fresh = freshNext;
  freshNext = false;
  const res = await api.get<{ data: ClientState }>("/api/client-state", { query: fresh ? { fresh: 1 } : undefined, schema: clientStateSchema as any });
  return res.data;
}

export function useClientState() {
  return useQuery({ queryKey: taKeys.clientState, queryFn: fetchClientState });
}

/** Re-read master data bypassing the server cache (after a write). */
export function refreshClientState(qc: QueryClient) {
  freshNext = true;
  return qc.invalidateQueries({ queryKey: taKeys.clientState });
}

/** Boarding checks (validation locks) of the caller's campus. Read only here: the transport engineer sets them. */
export function useFleetSettings() {
  return useQuery({
    queryKey: taKeys.settings,
    queryFn: async () => {
      const d = await api.get<{ settings: { validationLocks?: unknown; attendanceMode?: string | null; updatedAt: string | null } }>("/api/fleet/settings");
      const validationLocks: ValidationLocks = normalizeLocks(d.settings?.validationLocks, d.settings?.attendanceMode);
      return { validationLocks, updatedAt: d.settings?.updatedAt ?? null };
    },
  });
}

// ── Generic write helper ───────────────────────────────────────────────────

/**
 * A write that refreshes what it changed. `clientState` re-reads the master data fresh; `invalidate` lists
 * other query keys. The server's error message is thrown as-is (ApiError) for the screen to show.
 */
export function useAction<TVars, TResult = any>(
  fn: (vars: TVars) => Promise<TResult>,
  opts: { invalidate?: QueryKey[]; clientState?: boolean } = {}
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: async () => {
      // Master data first, so its re-read is the fresh one even when a broad key also matches it.
      const fresh = opts.clientState ? refreshClientState(qc) : Promise.resolve();
      await Promise.all([fresh, ...(opts.invalidate || []).map((k) => qc.invalidateQueries({ queryKey: k }))]);
    },
  });
}

// ── Shifts ──────────────────────────────────────────────────────────────────

export function useShifts() {
  return useQuery({
    queryKey: taKeys.shifts,
    queryFn: async () => (await api.get("/api/shifts", { schema: shiftsResponseSchema as any }) as { shifts: Shift[] }).shifts,
  });
}

/** Recommended final boarding chart for a campus. Any failure resolves to null, so the form shows nothing. */
export function useCutoffAdvice(campusId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: taKeys.cutoffAdvice(campusId || ""),
    enabled: enabled && Boolean(campusId),
    retry: false,
    queryFn: async (): Promise<CutoffAdvice | null> => {
      try {
        const d = await api.get("/api/transport-admin/shifts/cutoff-advice", { query: { campusId }, schema: cutoffAdviceSchema as any });
        return d as CutoffAdvice;
      } catch {
        return null;
      }
    },
  });
}
// ── Trips drill-down ────────────────────────────────────────────────────────

export function useTripDays(before: string | null) {
  return useQuery({
    queryKey: taKeys.tripDays(before),
    queryFn: () => api.get<{ days: TripDay[]; nextBefore: string | null }>("/api/transport-admin/trips", { query: { before } }),
  });
}

export function useTripDay(date: string | null) {
  return useQuery({
    queryKey: taKeys.tripDay(date || ""),
    enabled: Boolean(date),
    queryFn: async () => (await api.get<{ runs: FleetRun[] }>("/api/transport-admin/trips", { query: { date } })).runs,
  });
}

export function useFleetDay(date: string | null) {
  return useQuery({
    queryKey: taKeys.fleetDay(date || ""),
    enabled: Boolean(date),
    queryFn: async () => {
      try {
        return await api.get<FleetDay>("/api/transport-admin/fleet-day", { query: { date } });
      } catch {
        // Readiness is extra information; before its migration the route fails. Show the trips anyway.
        return null;
      }
    },
  });
}

export function useLiveMerges(date: string | null, enabled: boolean, poll = true) {
  return useQuery({
    queryKey: taKeys.liveMerges(date || ""),
    enabled: Boolean(date) && enabled,
    refetchInterval: poll ? 15_000 : false,
    queryFn: async () => {
      try {
        return (await api.get<{ merges: LiveMerge[] }>("/api/transport-admin/live-merges", { query: { date } })).merges || [];
      } catch {
        return [];
      }
    },
  });
}

export function useRunRiders(tripId: string | null) {
  return useQuery({
    queryKey: taKeys.riders(tripId || ""),
    enabled: Boolean(tripId),
    queryFn: () => api.get<{ trip: DutyTrip; riders: DutyPassenger[] }>(`/api/transport-admin/trips/${encodeURIComponent(tripId || "")}/riders`),
  });
}

// ── Live fleet ──────────────────────────────────────────────────────────────

/** Today's runs with GPS. `poll` (screen focused) refreshes every 10 s like the web. */
export function useFleetLive(poll = true) {
  return useQuery({
    queryKey: taKeys.fleetLive,
    refetchInterval: poll ? 10_000 : false,
    queryFn: async () => (await api.get<{ runs: FleetRun[] }>("/api/transport-manager/fleet-live")).runs || [],
  });
}

export function useRunDuty(tripId: string | null, poll = true) {
  return useQuery({
    queryKey: taKeys.duty(tripId || ""),
    enabled: Boolean(tripId),
    refetchInterval: poll ? 8_000 : false,
    queryFn: () => api.get<CrewDuty>("/api/crew/duty", { query: { tripId } }),
  });
}

// ── Fleet plan (crew, bus routes) ───────────────────────────────────────────

export function useFleetPlan() {
  return useQuery({
    queryKey: taKeys.fleetPlan,
    queryFn: async () => {
      const d = (await api.get("/api/transport-manager/fleet-plan", { schema: fleetPlanSchema as any })) as FleetPlan;
      return { ready: d.ready, buses: d.buses, staff: d.staff, routes: d.routes } as FleetPlan;
    },
  });
}

export function useFleetPlanAction() {
  return useAction((body: Record<string, unknown>) => api.post<any>("/api/transport-manager/fleet-plan", body), {
    invalidate: [taKeys.fleetPlan, taKeys.demand, taKeys.fleetLive],
    clientState: true,
  });
}

// ── Rest zones (depots) ─────────────────────────────────────────────────────

export function useRestZones() {
  return useQuery({
    queryKey: taKeys.restZones,
    queryFn: async () => (await api.get<{ restZones: RestZone[] }>("/api/rest-zones")).restZones || [],
  });
}

// ── Plain text (CSV) downloads ──────────────────────────────────────────────

/** GET a text response (CSV). Throws the server's message when it is JSON with an error. */
export async function getText(path: string): Promise<string> {
  let res: Response;
  try {
    res = await apiFetch(path, { headers: { accept: "text/csv, application/json" } });
  } catch {
    throw new Error("You are offline. Check your connection and try again.");
  }
  const text = await res.text();
  if (!res.ok) {
    let message = "Could not download the file.";
    try {
      const j = JSON.parse(text);
      message = j.error || j.message || message;
    } catch {
      /* not JSON: keep the default message */
    }
    throw new Error(message);
  }
  return text;
}
