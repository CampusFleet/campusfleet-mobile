/**
 * Shared types and logic for the manager's FleetMap (MapLibre on iOS/web: FleetMap.tsx; Google Maps on
 * Android: FleetMap.android.tsx), following src/components/TransitMap's approach: road-following route line
 * from /api/geo/directions with a straight-line fallback, fit-to-content on first data.
 */
import { useEffect, useMemo, useState } from "react";
import { fetchRoadPath, type LngLat } from "@/lib/directions";
import type { GpsFreshness } from "../format";

export interface FleetMapBus {
  id: number | string;
  label: string;
  latitude: number;
  longitude: number;
  freshness: GpsFreshness;
}

export interface FleetMapStop {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  current?: boolean;
  passed?: boolean;
  /** Small text under the stop, e.g. "3 to board". */
  badge?: string;
}

export interface FleetMapPin {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
}

export interface FleetMapProps {
  buses?: FleetMapBus[];
  stops?: FleetMapStop[];
  pins?: FleetMapPin[];
  onBusPress?: (id: FleetMapBus["id"]) => void;
  /** Accessible summary of what the map shows (the list below the map has the same data). */
  accessibilityLabel: string;
}

export interface FleetMapHandle {
  fitAll: () => void;
  focus: (lat: number, lng: number) => void;
}

/** Bus pin colours: live = blue, weak = amber, offline = red (web map key); text says the same. */
export const FRESHNESS_COLOR: Record<GpsFreshness, string> = { live: "#1A73E8", weak: "#D97706", offline: "#DC2626" };

export const validCoord = (lat?: number | null, lng?: number | null): boolean =>
  typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

/** Campus fallback centre (same as TransitMap). */
export const DEFAULT_CENTER = { latitude: 29.220936, longitude: 79.514496 };

/** Road line through the stops ([lng, lat]); straight segments until the road path loads or when it fails. */
export function useRouteLine(stops: FleetMapStop[]): LngLat[] {
  const valid = useMemo(() => stops.filter((s) => validCoord(s.latitude, s.longitude)), [stops]);
  const key = valid.map((s) => `${s.latitude.toFixed(4)},${s.longitude.toFixed(4)}`).join(";");
  const [road, setRoad] = useState<LngLat[] | null>(null);
  useEffect(() => {
    let alive = true;
    setRoad(null);
    if (valid.length < 2) return;
    void fetchRoadPath("drive", valid).then((r) => {
      if (alive) setRoad(r?.coordinates ?? null);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return road ?? valid.map((s) => [s.longitude, s.latitude] as LngLat);
}

/** Every point the map should fit ([lng, lat]). */
export function allPoints(line: LngLat[], buses: FleetMapBus[], pins: FleetMapPin[]): LngLat[] {
  const pts: LngLat[] = [...line];
  for (const b of buses) if (validCoord(b.latitude, b.longitude)) pts.push([b.longitude, b.latitude]);
  for (const p of pins) if (validCoord(p.latitude, p.longitude)) pts.push([p.longitude, p.latitude]);
  return pts;
}

export function boundsOf(coords: LngLat[]): [number, number, number, number] | null {
  if (coords.length < 2) return null;
  let [west, south] = coords[0];
  let [east, north] = coords[0];
  for (const [lng, lat] of coords) {
    if (lng < west) west = lng;
    if (lng > east) east = lng;
    if (lat < south) south = lat;
    if (lat > north) north = lat;
  }
  const padLng = Math.max(0.002, (east - west) * 0.08);
  const padLat = Math.max(0.002, (north - south) * 0.08);
  return [west - padLng, south - padLat, east + padLng, north + padLat];
}
