/**
 * Which area the offline map covers: the signed-in user's campus (session campusId) and that campus's stops.
 * GET /api/campus (campus point, readable by any session) and GET /api/stops (scoped to the caller's campus on
 * the server). Bounds and zoom plan: src/lib/offline-map.ts.
 */
import { useQuery } from "@tanstack/react-query";
import { Platform } from "react-native";
import { z } from "zod";
import { api } from "@/api/client";
import { areaBounds, planPack, type CampusMapArea, type PackPlan } from "@/lib/offline-map";
import { useSessionUser } from "./api";

const coord = z.coerce.number();
const CampusListResponse = z.object({
  campuses: z.array(z.object({ id: z.coerce.string(), name: z.string().nullish(), latitude: coord.nullish(), longitude: coord.nullish() })).default([]),
});
const StopListResponse = z.object({
  stops: z.array(z.object({ id: z.coerce.string(), campusId: z.string().nullish(), latitude: coord.nullish(), longitude: coord.nullish() })).default([]),
});
type Campuses = z.infer<typeof CampusListResponse>["campuses"];
type Stops = z.infer<typeof StopListResponse>["stops"];

export interface CampusMapAreaResult {
  area: CampusMapArea;
  plan: PackPlan | null;
}

/** The campus and its stops → area + zoom plan; null when the user has no campus or it has no position. */
export function campusAreaFrom(campusId: string | null | undefined, campuses: Campuses, stops: Stops): CampusMapAreaResult | null {
  if (!campusId) return null;
  const campus = campuses.find((c) => c.id === campusId);
  if (!campus) return null;
  const point = campus.latitude != null && campus.longitude != null ? { latitude: campus.latitude, longitude: campus.longitude } : null;
  const own = stops
    .filter((s) => !s.campusId || s.campusId === campusId)
    .flatMap((s) => (s.latitude != null && s.longitude != null ? [{ latitude: s.latitude, longitude: s.longitude }] : []));
  const bounds = areaBounds(point, own);
  if (!bounds) return null;
  const area: CampusMapArea = { campusId, campusName: campus.name || "your campus", bounds };
  return { area, plan: planPack(bounds) };
}

export function useCampusMapArea(enabled: boolean) {
  const session = useSessionUser();
  const campusId = session.data?.campusId || null;
  return useQuery({
    queryKey: ["offline-map", "area", campusId],
    enabled: enabled && Platform.OS !== "web" && session.isSuccess,
    staleTime: 60 * 60_000,
    queryFn: async () => {
      if (!campusId) return null;
      const [campuses, stops] = await Promise.all([
        api.get("/api/campus", { schema: CampusListResponse }),
        api.get("/api/stops", { schema: StopListResponse }),
      ]);
      return campusAreaFrom(campusId, campuses.campuses, stops.stops);
    },
  });
}
