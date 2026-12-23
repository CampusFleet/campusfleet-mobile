import { apiFetch } from "./auth";

export type LngLat = [number, number];

export interface RoadPathResult {
  /** GeoJSON order: [longitude, latitude] */
  coordinates: LngLat[];
  distanceMeters?: number;
  durationSeconds?: number;
}

const roadCache = new Map<string, RoadPathResult>();

/**
 * Fetches road-following geometry from CampusFleet's Redis-cached /api/geo/directions endpoint.
 * Converts the server's [lat, lng] tuples into MapLibre GeoJSON [lng, lat] order.
 * Returns null on error/offline so callers gracefully keep straight stop-to-stop segments.
 */
export async function fetchRoadPath(
  mode: "walk" | "drive",
  latLngPoints: Array<{ latitude: number; longitude: number }>
): Promise<RoadPathResult | null> {
  if (latLngPoints.length < 2) return null;
  const serialized = latLngPoints
    .map((p) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`)
    .join(";");
  const key = `${mode}:${serialized}`;
  const hit = roadCache.get(key);
  if (hit) return hit;

  try {
    const res = await apiFetch(
      `/api/geo/directions?mode=${mode}&coords=${encodeURIComponent(serialized)}`
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success || !Array.isArray(data.coordinates) || data.coordinates.length < 2) {
      return null;
    }
    const result: RoadPathResult = {
      coordinates: (data.coordinates as Array<[number, number]>).map(([lat, lng]) => [lng, lat]),
      distanceMeters: typeof data.distanceMeters === "number" ? data.distanceMeters : undefined,
      durationSeconds: typeof data.durationSeconds === "number" ? data.durationSeconds : undefined,
    };
    roadCache.set(key, result);
    return result;
  } catch {
    return null;
  }
}
