/**
 * Corridor (commuter route) editing, pure: the phone's step-by-step Route Studio builds the same save body as
 * the web's CorridorsManager.handleSaveCorridorFromStudio (PUT /api/transport-admin/routes):
 * revenue stops in canonical order Outer → Campus, the campus terminal appended last, new stops sent as
 * `newStops` with a temp id, changed existing stops as `stopUpdates`, the depot on `restZoneId`.
 */
import type { Campus, Route, Stop } from "../types";
import { distanceMeters, isValidCoord } from "./format";

export interface DraftStop {
  id: string;
  name: string;
  code: string;
  latitude: number;
  longitude: number;
  landmark: string;
  zoneId?: string;
  zoneCode?: string;
  isBusMergeStop: boolean;
  dwellMinutes?: number;
}

export const isDraftId = (id: string) => id.startsWith("studio-stop-");

/** The campus stop: same id/code as the campus, or within 150 m of it (platform isCampusTerminalStop). */
export function isCampusTerminalStop(stop: { id?: string; code?: string; latitude: number; longitude: number }, campus: Pick<Campus, "id" | "code" | "latitude" | "longitude">): boolean {
  if (!isValidCoord(campus.latitude, campus.longitude)) return false;
  if (stop.id === campus.id || stop.id === `stop-${campus.id}`) return true;
  if (campus.code && stop.code && stop.code.toUpperCase() === campus.code.toUpperCase()) return true;
  return distanceMeters(stop, campus) <= 150;
}

/** Existing campus terminal stop, or a draft one built from the campus (sent as a new stop on save). */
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

/** A route's stops for editing: in order, without the campus terminal. */
export function draftStopsOf(route: Pick<Route, "stops">, campus: Campus | null): DraftStop[] {
  return route.stops
    .slice()
    .sort((a, b) => a.stopOrder - b.stopOrder)
    .filter((rs) => rs.stop && !(campus && isCampusTerminalStop(rs.stop, campus)))
    .map((rs) => ({
      id: rs.stop.id,
      name: rs.stop.name,
      code: rs.stop.code || "",
      latitude: Number(rs.stop.latitude),
      longitude: Number(rs.stop.longitude),
      landmark: rs.stop.landmark || "",
      zoneId: rs.stop.zoneId,
      zoneCode: rs.stop.zoneCode,
      isBusMergeStop: Boolean(rs.stop.isBusMergeStop),
      dwellMinutes: rs.bufferTimeMinutes || 2,
    }));
}

export function moveStop<T>(list: T[], index: number, dir: -1 | 1): T[] {
  const j = index + dir;
  if (index < 0 || index >= list.length || j < 0 || j >= list.length) return list;
  const next = list.slice();
  [next[index], next[j]] = [next[j], next[index]];
  return next;
}

/** Straight-line length of the corridor through the campus, in km (shown until road data arrives). */
export function straightKm(stops: Array<{ latitude: number; longitude: number }>): number {
  let m = 0;
  for (let i = 1; i < stops.length; i++) m += distanceMeters(stops[i - 1], stops[i]);
  return Math.round(m / 10) / 100;
}

export interface CorridorSaveInput {
  routeId: string | null;
  name: string;
  code: string;
  campus: Campus;
  restZoneId: string | null;
  stops: DraftStop[];
  catalog: Stop[];
  distanceKm: number | null;
  durationMins: number | null;
  /** Kept on edit; new routes get the web's default colour, stop names as description and active. */
  color?: string | null;
  description?: string | null;
  isActive?: boolean;
}

export function buildCorridorSave(i: CorridorSaveInput): Record<string, unknown> {
  const terminal = resolveCampusTerminalStop(i.campus, i.catalog);
  const byId = new Map(i.catalog.map((s) => [s.id, s]));
  const newStops: Record<string, unknown>[] = [];
  const stopUpdates: Record<string, unknown>[] = [];
  if (terminal.isDraft) {
    const t = terminal.stop;
    newStops.push({
      tempId: t.id,
      name: t.name,
      code: t.code,
      latitude: t.latitude,
      longitude: t.longitude,
      landmark: t.landmark || "",
      geofenceRadiusMeters: t.geofenceRadiusMeters || 100,
      campusId: i.campus.id,
      zoneCode: t.zoneCode || "ZONE_B",
      isBusMergeStop: false,
    });
  }
  for (const s of i.stops) {
    if (isDraftId(s.id)) {
      newStops.push({
        tempId: s.id,
        name: s.name,
        code: s.code,
        latitude: s.latitude,
        longitude: s.longitude,
        landmark: s.landmark || "",
        geofenceRadiusMeters: 80,
        campusId: i.campus.id,
        zoneId: s.zoneId || null,
        zoneCode: s.zoneCode || "ZONE_A",
        isBusMergeStop: Boolean(s.isBusMergeStop),
      });
      continue;
    }
    const orig = byId.get(s.id);
    if (!orig) continue;
    const changed =
      orig.name !== s.name ||
      (orig.landmark || "") !== (s.landmark || "") ||
      Math.abs(Number(orig.latitude) - Number(s.latitude)) > 1e-6 ||
      Math.abs(Number(orig.longitude) - Number(s.longitude)) > 1e-6 ||
      (orig.zoneId || "") !== (s.zoneId || "") ||
      (orig.zoneCode || "") !== (s.zoneCode || "") ||
      Boolean(orig.isBusMergeStop) !== Boolean(s.isBusMergeStop);
    if (changed) {
      stopUpdates.push({
        id: orig.id,
        name: s.name,
        landmark: s.landmark || "",
        latitude: s.latitude,
        longitude: s.longitude,
        campusId: orig.campusId || i.campus.id,
        ...(s.zoneId ? { zoneId: s.zoneId } : {}),
        ...(s.zoneCode ? { zoneCode: s.zoneCode } : {}),
        isBusMergeStop: Boolean(s.isBusMergeStop),
      });
    }
  }
  const n = i.stops.length;
  const stops = [
    ...i.stops.map((s, idx) => ({
      stopId: s.id,
      stopOrder: idx + 1,
      arrivalOffsetMinutes: i.durationMins != null && n > 0 ? Math.round((idx / Math.max(1, n + 1)) * i.durationMins) : 0,
      bufferTimeMinutes: Number(s.dwellMinutes) > 0 ? Number(s.dwellMinutes) : 2,
    })),
    { stopId: terminal.stop.id, stopOrder: n + 1, arrivalOffsetMinutes: i.durationMins ?? 0, bufferTimeMinutes: 2 },
  ];
  return {
    ...(i.routeId ? { id: i.routeId } : {}),
    code: i.code.trim() || null,
    name: i.name.trim(),
    description: (i.description ?? i.stops.map((s) => s.name).join(", ")).slice(0, 500),
    routeKind: "COMMUTER",
    color: i.color || "#2563EB",
    ...(i.distanceKm != null ? { totalDistanceKm: i.distanceKm } : {}),
    ...(i.durationMins != null ? { estimatedDurationMins: i.durationMins } : {}),
    isActive: i.isActive ?? true,
    campusId: i.campus.id,
    restZoneId: i.restZoneId,
    stops,
    ...(newStops.length ? { newStops } : {}),
    ...(stopUpdates.length ? { stopUpdates } : {}),
  };
}

/** Code for a new stop, like the web studio: ST-101, ST-102 … by position. */
export const newStopCode = (position: number) => `ST-${100 + position}`;
