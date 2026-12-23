/**
 * Today's ride for a rider (student: /api/students/ride*, teacher: /api/teacher/ride*), shared by My Commute,
 * the teacher commute and the student radar. The ride and its live status are cached on the phone, so the
 * last known bus shows offline. Live status polls adaptively like the web (lib/client/polling.ts).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { resolveRideStatus } from "@/lib/format";
import { RideLiveResponse, RideResponse, type Ride, type RideLive } from "../schemas";
import { rideLiveDelayMs } from "./logic";

export { rideLiveDelayMs };

export type RideAudience = "student" | "teacher";

const base = (a: RideAudience) => (a === "teacher" ? "/api/teacher/ride" : "/api/students/ride");

export const rideKeys = {
  ride: (a: RideAudience) => ["ride", a] as const,
  live: (a: RideAudience) => ["ride", a, "live"] as const,
};

export function useRide(audience: RideAudience) {
  return useQuery({
    queryKey: rideKeys.ride(audience),
    queryFn: () => api.get(base(audience), { schema: RideResponse }).then((d) => d.ride),
    staleTime: 20_000,
    // The chart may add the rider any time before a shift: check every few minutes while open.
    refetchInterval: 3 * 60_000,
  });
}

export function useRideLive(audience: RideAudience, ride: Ride | undefined, variant: "commute" | "radar" = "commute") {
  return useQuery({
    queryKey: rideKeys.live(audience),
    enabled: Boolean(ride?.hasRide),
    queryFn: () => api.get(`${base(audience)}/live`, { schema: RideLiveResponse }).then((d) => d.live),
    staleTime: 5_000,
    refetchInterval: (q) => {
      const cur = q.state.data;
      const eff = cur && ride ? { status: resolveRideStatus(cur.status, ride, ride.reservationStatus ?? null), bus: cur.bus } : null;
      return rideLiveDelayMs(eff, variant);
    },
  });
}

/** Student only: ask the bus to wait (POST /api/students/ride/halt with the phone's position). */
export function useAskBusToWait() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (coords: { latitude: number; longitude: number }) => api.post<{ halt: { status: string; updatedAt: string } }>("/api/students/ride/halt", coords),
    onSuccess: (d) => {
      qc.setQueryData<RideLive>(rideKeys.live("student"), (l) => (l ? { ...l, halt: d.halt } : l));
      void qc.invalidateQueries({ queryKey: rideKeys.live("student") });
    },
  });
}
