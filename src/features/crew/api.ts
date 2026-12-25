/**
 * Crew data hooks. One source for the trip: GET /api/crew/duty (the run the transport manager assigned to this
 * driver / conductor today, its chart, attendance, wait requests and bus GPS). Crew never pick a bus or a run.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, isApiError } from "@/api/client";
import { crewKeys } from "./keys";
import {
  CrewDutySchema,
  FleetSettingsSchema,
  OccupancySchema,
  PassColourFeedSchema,
  RollCallResponseSchema,
  RollingTokenSchema,
  type Locks,
} from "./schemas";

/** Conductor screens refresh every 8 s like the web hub; the driver console every 15 s. */
export function useDuty({ pollMs = 8000 }: { pollMs?: number } = {}) {
  return useQuery({
    queryKey: crewKeys.duty(),
    queryFn: () => api.get("/api/crew/duty", { schema: CrewDutySchema }),
    refetchInterval: pollMs,
    staleTime: 5_000,
  });
}

export function useRollCall(tripId: string | null | undefined, active: boolean) {
  return useQuery({
    queryKey: crewKeys.rollCall(tripId ?? ""),
    queryFn: () => api.get("/api/conductor/roll-call", { query: { tripId: tripId! }, schema: RollCallResponseSchema }).then((r) => r.tally),
    enabled: Boolean(tripId),
    // 10 s while a roll call is open, 30 s otherwise (an automatic one shows up), like the web card.
    refetchInterval: active ? 10_000 : 30_000,
  });
}

export function useRollCallAction(tripId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: "start" | "remind" | "close") =>
      api.post("/api/conductor/roll-call", { tripId, action }, { schema: RollCallResponseSchema }),
    onSuccess: (r) => {
      if (tripId) qc.setQueryData(crewKeys.rollCall(tripId), r.tally);
    },
  });
}

/**
 * Boarding methods switched on by the transport office (transport_settings.validation_locks) for the caller's
 * campus. When they cannot be read the methods count as off for screens (nothing is shown that might not work).
 */
export function useBoardingLocks() {
  return useQuery({
    queryKey: crewKeys.locks(),
    queryFn: () => api.get("/api/fleet/settings", { schema: FleetSettingsSchema }).then((r): Locks => r.settings.validationLocks),
    staleTime: 60_000,
  });
}

export function useOccupancy(busId: number | null | undefined) {
  return useQuery({
    queryKey: crewKeys.occupancy(busId ?? 0),
    queryFn: () => api.get("/api/gate/occupancy", { query: { busId: busId! }, schema: OccupancySchema }),
    enabled: Boolean(busId),
    refetchInterval: 20_000,
    retry: false,
    meta: { persist: false },
  });
}

export function usePassColourFeed(enabled: boolean) {
  return useQuery({
    queryKey: crewKeys.passColours(),
    queryFn: async () => {
      const sentAt = Date.now();
      const feed = await api.get("/api/boarding/pass-colours", { schema: PassColourFeedSchema });
      return { feed, sentAt, receivedAt: Date.now() };
    },
    enabled,
    refetchInterval: 60_000,
    staleTime: 50_000,
    meta: { persist: false },
  });
}

const isForbidden = (e: unknown) => isApiError(e) && e.status === 403;

export function useRollingToken(busId: number | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: crewKeys.rollingToken(busId ?? 0),
    queryFn: () => api.get("/api/boarding/rolling-token", { query: { busId: busId! }, schema: RollingTokenSchema }),
    enabled: Boolean(busId) && enabled,
    // Refetch right after the code changes (server says how long the current step has left). A 403 (not crew of
    // this bus today) stops polling and is not retried: the screen explains it instead.
    refetchInterval: (q) => (isForbidden(q.state.error) ? false : Math.max(1000, ((q.state.data?.remainingInStepSec ?? 5) * 1000) + 100)),
    staleTime: 0,
    gcTime: 0,
    meta: { persist: false },
    retry: (n, e) => !isForbidden(e) && n < 1,
  });
}

/** Departure alarm (rings students outside the bus; also starts / reminds the roll call on the server). */
export function useDepartureAlarm(tripId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { on: boolean; message?: string }) =>
      api.post<{ message?: string }>("/api/boarding/roaming", {
        action: v.on ? "TRIGGER_DEPARTURE_ALERT" : "DISMISS_ALERT",
        tripId,
        ...(v.on && v.message ? { message: v.message } : {}),
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: crewKeys.all }),
  });
}

/** Hold a seat: the student may walk around campus; their phone rings before the bus leaves. */
export function useHoldSeat(tripId: string | null | undefined, busId: number | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (studentId: string) => api.post("/api/boarding/roaming", { action: "CHECK_IN_ROAMING", studentId, tripId, busId }),
    onSettled: () => qc.invalidateQueries({ queryKey: crewKeys.duty() }),
  });
}

export function useHaltAction(tripId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { studentId: string; status: "APPROVED" | "REJECTED" | "COMPLETED" }) =>
      api.patch("/api/dispatch/halt-requests", { tripId, studentId: v.studentId, status: v.status }),
    onSettled: () => qc.invalidateQueries({ queryKey: crewKeys.duty() }),
  });
}

export type SosType = "BREAKDOWN" | "TRAFFIC" | "MEDICAL";
export function useSos(tripId: string | null | undefined) {
  return useMutation({
    mutationFn: (v: { type: SosType; note?: string; latitude?: number; longitude?: number }) =>
      api.post("/api/crew/sos", { tripId, ...v }),
  });
}

export function useTripAction(tripId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { action: "START" | "SET_STOP" | "END"; stopIndex?: number }) =>
      api.post("/api/crew/trip", { tripId, action: v.action, ...(typeof v.stopIndex === "number" ? { stopIndex: v.stopIndex } : {}) }),
    onSettled: () => qc.invalidateQueries({ queryKey: crewKeys.duty() }),
  });
}
