/**
 * Pure helpers for inter-campus corridors, ported from platform/src/lib/maps/corridor-stops.ts and
 * components/super-admin/SuperAdminInterCampusRoutesView.tsx (payload for PUT /api/super-admin/routes).
 */
import type { Campus, Stop } from "@/features/admin/schemas";
import type { RouteSaveInput } from "../api";

export function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const R = 6371e3;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** True when a stop is the campus terminal itself (by id, code, or within 150 m of the gate). */
export function isCampusTerminalStop(stop: Pick<Stop, "id" | "code" | "latitude" | "longitude">, campus: Pick<Campus, "id" | "code" | "latitude" | "longitude">): boolean {
  if (!Number.isFinite(campus.latitude) || !Number.isFinite(campus.longitude)) return false;
  if (stop.id === campus.id || stop.id === `stop-${campus.id}`) return true;
  if (campus.code && stop.code && stop.code.toUpperCase() === campus.code.toUpperCase()) return true;
  return distanceMeters(stop, campus) <= 150;
}

/** The campus's terminal stop, or a draft one to create with the route. */
export function resolveCampusTerminalStop(campus: Campus, stops: Stop[]): { stop: Stop; isDraft: boolean } {
  const existing = stops.find((s) => isCampusTerminalStop(s, campus));
  if (existing) return { stop: existing, isDraft: false };
  return {
    stop: {
      id: `campus-stop-${campus.id}`,
      name: `${campus.name} Terminal`,
      code: campus.code,
      latitude: campus.latitude,
      longitude: campus.longitude,
      landmark: campus.landmark || campus.address || `${campus.name} Hub`,
      geofenceRadiusMeters: campus.geofenceRadiusMeters || 100,
      campusId: campus.id,
      zoneCode: "ZONE_B",
    },
    isDraft: true,
  };
}

/** An intermediate stop on the corridor: an existing catalog stop or a new one dropped on the map. */
export interface CorridorStop {
  id: string;
  name: string;
  code: string;
  latitude: number;
  longitude: number;
  landmark?: string | null;
  isNew: boolean;
}

export const NEW_STOP_PREFIX = "studio-stop-";

export function buildRoutePayload(args: {
  routeId?: string;
  name: string;
  code: string;
  origin: Campus;
  destination: Campus;
  catalogStops: Stop[];
  intermediate: CorridorStop[];
  distanceKm: number | null;
  durationMins: number | null;
}): RouteSaveInput {
  const { origin, destination, catalogStops, intermediate, distanceKm, durationMins } = args;
  const o = resolveCampusTerminalStop(origin, catalogStops);
  const d = resolveCampusTerminalStop(destination, catalogStops);
  const newStops: Array<Record<string, unknown>> = [];
  for (const t of [
    { info: o, campus: origin },
    { info: d, campus: destination },
  ]) {
    if (t.info.isDraft) {
      newStops.push({
        tempId: t.info.stop.id,
        name: t.info.stop.name,
        code: t.info.stop.code,
        latitude: t.info.stop.latitude,
        longitude: t.info.stop.longitude,
        landmark: t.info.stop.landmark || "",
        geofenceRadiusMeters: t.info.stop.geofenceRadiusMeters || 100,
        campusId: t.campus.id,
        zoneCode: t.info.stop.zoneCode || "ZONE_B",
        isBusMergeStop: false,
      });
    }
  }
  for (const s of intermediate) {
    if (!s.isNew) continue;
    const nearest = distanceMeters(s, destination) < distanceMeters(s, origin) ? destination : origin;
    newStops.push({
      tempId: s.id,
      name: s.name,
      code: s.code,
      latitude: s.latitude,
      longitude: s.longitude,
      landmark: s.landmark || "",
      geofenceRadiusMeters: 80,
      campusId: nearest.id,
      zoneCode: "ZONE_A",
      isBusMergeStop: false,
    });
  }
  const terminalIds = new Set([o.stop.id, d.stop.id]);
  const ordered = [o.stop.id, ...intermediate.filter((s) => !terminalIds.has(s.id)).map((s) => s.id), d.stop.id];
  const legs = Math.max(1, ordered.length - 1);
  return {
    ...(args.routeId ? { id: args.routeId } : {}),
    name: args.name,
    code: args.code,
    description: `${origin.name} to ${destination.name}`,
    routeKind: "INTER_CAMPUS",
    campusId: origin.id,
    originCampusId: origin.id,
    destinationCampusId: destination.id,
    restZoneId: null,
    color: "#2563EB",
    totalDistanceKm: distanceKm ?? 0,
    estimatedDurationMins: Math.round(durationMins ?? 0),
    isActive: true,
    stops: ordered.map((id, idx) => ({
      stopId: id,
      stopOrder: idx + 1,
      arrivalOffsetMinutes: durationMins != null ? Math.round((idx / legs) * durationMins) : idx * 15,
      bufferTimeMinutes: 2,
    })),
    ...(newStops.length ? { newStops } : {}),
  };
}
