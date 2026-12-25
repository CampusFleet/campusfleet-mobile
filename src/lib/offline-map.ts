/**
 * Offline map of the campus area: one MapLibre offline pack (OfflineManager, @maplibre/maplibre-react-native 11)
 * with the OpenFreeMap "liberty" style (MAP_STYLES.light) over the campus and its stops.
 *
 * OpenFreeMap terms (https://openfreemap.org/tos/, "Offline Downloads"): each download at most 3,000 tiles and
 * 50 MB, made with MapLibre Native's built-in offline download at its default settings, sent with a User-Agent
 * that identifies the app. MapLibre Native's HTTP client sends the app's package / bundle id in its User-Agent,
 * and we keep its default download settings; the only setting we change is a lower tile limit (3,000).
 * The pack is checked before download (planPack) and stopped if it grows past the cap (isOverSizeCap).
 *
 * When the phone is offline and the pack is saved, maps use the pack's style (useMapStyleUrl): MapLibre serves the
 * style, fonts, icons and tiles from the offline database. The Carto dark style is not downloaded.
 * The pack is replaced every 30 days on Wi-Fi (refreshCampusMapIfDue); the old one is deleted only after the new
 * one is complete, so the map keeps working offline during the refresh.
 */
import { useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { OfflineManager, type LngLatBounds, type OfflinePack, type OfflinePackStatus } from "@maplibre/maplibre-react-native";
import { onlineManager } from "@tanstack/react-query";
import { NetworkStateType, getNetworkStateAsync } from "expo-network";
import { MAP_STYLES } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";

export const OFFLINE_MAP = {
  styleUrl: MAP_STYLES.light,
  minZoom: 10,
  maxZoom: 15,
  /** If the area is too big for the caps at zoom 15, try lower max zooms down to this one. */
  lowestMaxZoom: 12,
  /** OpenFreeMap vector tiles stop at zoom 14 (TileJSON maxzoom); MapLibre overzooms them and downloads none past it. */
  sourceMaxZoom: 14,
  /** OpenFreeMap: at most 3,000 tiles and 50 MB per download. */
  maxTiles: 3000,
  maxBytes: 50 * 1024 * 1024,
  /** Margin around the campus and its stops. */
  marginKm: 2,
  /** Stops further than this from the campus are left out (bad pins would make the area huge). */
  maxStopDistanceKm: 60,
  refreshAfterDays: 30,
  /** Size guess for the plan: average vector tile and style resources (fonts, icons, style, TileJSON). */
  avgTileBytes: 12 * 1024,
  styleBytes: 8 * 1024 * 1024,
} as const;

/** Metadata tag of our pack, so other packs (if any) are never touched. */
const APP_TAG = "campusfleet-campus-map";

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface CampusMapArea {
  campusId: string;
  campusName: string;
  bounds: LngLatBounds;
}

export interface PackPlan {
  bounds: LngLatBounds;
  minZoom: number;
  maxZoom: number;
  tiles: number;
  estimatedBytes: number;
}

interface PackMeta {
  app: typeof APP_TAG;
  v: 1;
  campusId: string;
  campusName: string;
  minZoom: number;
  maxZoom: number;
  styleUrl: string;
  /** ISO time the download started. */
  downloadedAt: string;
}

// ---------------------------------------------------------------------------------------------------------------
// Pure logic (unit tested)

export function isValidPoint(p: Partial<LatLng> | null | undefined): p is LatLng {
  return (
    !!p &&
    typeof p.latitude === "number" &&
    typeof p.longitude === "number" &&
    Number.isFinite(p.latitude) &&
    Number.isFinite(p.longitude) &&
    Math.abs(p.latitude) <= 90 &&
    Math.abs(p.longitude) <= 180 &&
    !(p.latitude === 0 && p.longitude === 0)
  );
}

export function distanceKm(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * [west, south, east, north] around the campus and its stops plus `marginKm`. Stops further than
 * `maxStopDistanceKm` from the campus are ignored. Without a campus point the first valid stop is the centre.
 */
export function areaBounds(
  campus: LatLng | null | undefined,
  stops: readonly LatLng[],
  { marginKm = OFFLINE_MAP.marginKm, maxStopDistanceKm = OFFLINE_MAP.maxStopDistanceKm }: { marginKm?: number; maxStopDistanceKm?: number } = {}
): LngLatBounds | null {
  const validStops = stops.filter(isValidPoint);
  const centre = isValidPoint(campus) ? campus : validStops[0];
  if (!centre) return null;
  const points = [centre, ...validStops.filter((s) => distanceKm(centre, s) <= maxStopDistanceKm)];
  let west = centre.longitude;
  let east = centre.longitude;
  let south = centre.latitude;
  let north = centre.latitude;
  for (const p of points) {
    west = Math.min(west, p.longitude);
    east = Math.max(east, p.longitude);
    south = Math.min(south, p.latitude);
    north = Math.max(north, p.latitude);
  }
  const padLat = marginKm / 111.32;
  const midLat = ((south + north) / 2) * (Math.PI / 180);
  const padLng = marginKm / (111.32 * Math.max(0.01, Math.cos(midLat)));
  const clampLat = (v: number) => Math.max(-85.05, Math.min(85.05, v));
  const clampLng = (v: number) => Math.max(-180, Math.min(180, v));
  return [clampLng(west - padLng), clampLat(south - padLat), clampLng(east + padLng), clampLat(north + padLat)];
}

function tileX(lng: number, z: number): number {
  const n = 2 ** z;
  return Math.min(n - 1, Math.max(0, Math.floor(((lng + 180) / 360) * n)));
}

function tileY(lat: number, z: number): number {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return Math.min(n - 1, Math.max(0, y));
}

/** Vector tiles MapLibre downloads for the bounds and zoom range (zooms above the source's max add none). */
export function tileCount(bounds: LngLatBounds, minZoom: number, maxZoom: number, sourceMaxZoom: number = OFFLINE_MAP.sourceMaxZoom): number {
  const [west, south, east, north] = bounds;
  let total = 0;
  for (let z = minZoom; z <= Math.min(maxZoom, sourceMaxZoom); z++) {
    const cols = tileX(east, z) - tileX(west, z) + 1;
    const rows = tileY(south, z) - tileY(north, z) + 1;
    total += cols * rows;
  }
  return total;
}

export function estimateBytes(tiles: number): number {
  return OFFLINE_MAP.styleBytes + tiles * OFFLINE_MAP.avgTileBytes;
}

/** Zoom 10–15 if it fits the caps, else the highest max zoom (down to 12) that does; null = area too large. */
export function planPack(bounds: LngLatBounds): PackPlan | null {
  for (let maxZoom: number = OFFLINE_MAP.maxZoom; maxZoom >= OFFLINE_MAP.lowestMaxZoom; maxZoom--) {
    const tiles = tileCount(bounds, OFFLINE_MAP.minZoom, maxZoom);
    const estimatedBytes = estimateBytes(tiles);
    if (tiles <= OFFLINE_MAP.maxTiles && estimatedBytes <= OFFLINE_MAP.maxBytes) {
      return { bounds, minZoom: OFFLINE_MAP.minZoom, maxZoom, tiles, estimatedBytes };
    }
  }
  return null;
}

/** True when a running download has gone past OpenFreeMap's per-download limits. */
export function isOverSizeCap(status: Pick<OfflinePackStatus, "completedResourceSize" | "completedTileCount">): boolean {
  return status.completedResourceSize > OFFLINE_MAP.maxBytes || status.completedTileCount > OFFLINE_MAP.maxTiles;
}

/** A saved map is refreshed once it is 30 days old (or when its date is unknown). */
export function needsRefresh(downloadedAt: string | null | undefined, now: number = Date.now()): boolean {
  const t = downloadedAt ? Date.parse(downloadedAt) : NaN;
  if (!Number.isFinite(t)) return true;
  return now - t >= OFFLINE_MAP.refreshAfterDays * 24 * 60 * 60 * 1000;
}

export function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return "0.1 MB";
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

function readMeta(pack: OfflinePack): PackMeta | null {
  const m = pack.metadata as Partial<PackMeta> | undefined;
  return m && m.app === APP_TAG ? (m as PackMeta) : null;
}

// ---------------------------------------------------------------------------------------------------------------
// State shared by the settings card, the Duty prompt and the maps

export type OfflineMapState =
  | { phase: "unsupported" }
  | { phase: "loading" }
  | { phase: "none" }
  | { phase: "downloading"; percent: number; bytes: number; campusName: string }
  | { phase: "incomplete"; percent: number; bytes: number; campusName: string }
  | { phase: "ready"; bytes: number; downloadedAt: string; campusName: string; campusId: string }
  | { phase: "error"; message: string };

const supported = Platform.OS === "ios" || Platform.OS === "android";
let state: OfflineMapState = supported ? { phase: "loading" } : { phase: "unsupported" };
const listeners = new Set<() => void>();
let loaded = false;
/** Id of the pack being downloaded (one at a time). */
let activeId: string | null = null;
/** Ends the running watcher without a state change (used by delete). */
let stopWatcher: (() => void) | null = null;

function setState(next: OfflineMapState) {
  state = next;
  listeners.forEach((l) => l());
}

export function getOfflineMapState(): OfflineMapState {
  return state;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

async function ourPacks(): Promise<{ pack: OfflinePack; meta: PackMeta }[]> {
  const packs = await OfflineManager.getPacks();
  return packs
    .map((pack) => ({ pack, meta: readMeta(pack) }))
    .filter((p): p is { pack: OfflinePack; meta: PackMeta } => p.meta !== null)
    .sort((a, b) => Date.parse(b.meta.downloadedAt) - Date.parse(a.meta.downloadedAt));
}

const isComplete = (s: OfflinePackStatus) => s.state === "complete" || s.percentage >= 100;

/** Reads the saved pack from the offline database and updates the shared state. */
export async function loadOfflineMapStatus(): Promise<OfflineMapState> {
  if (!supported) return state;
  if (activeId) return state;
  try {
    const packs = await ourPacks();
    // Newest complete pack wins; a newer unfinished one (refresh in progress, app closed) is offered to continue.
    for (const { pack, meta } of packs) {
      const s = await pack.status();
      if (isComplete(s)) {
        setState({ phase: "ready", bytes: s.completedResourceSize, downloadedAt: meta.downloadedAt, campusName: meta.campusName, campusId: meta.campusId });
        loaded = true;
        return state;
      }
    }
    const first = packs[0];
    if (first) {
      const s = await first.pack.status();
      setState({ phase: "incomplete", percent: Math.floor(s.percentage), bytes: s.completedResourceSize, campusName: first.meta.campusName });
    } else {
      setState({ phase: "none" });
    }
  } catch (e) {
    setState({ phase: "error", message: e instanceof Error ? e.message : "Could not read the saved map." });
  }
  loaded = true;
  return state;
}

async function deletePacks(ids: string[]) {
  for (const id of ids) {
    try {
      OfflineManager.removeListener(id);
      await OfflineManager.deletePack(id);
    } catch {
      // Already gone.
    }
  }
}

interface Watcher {
  done: Promise<void>;
  onProgress: (p: OfflinePack, s: OfflinePackStatus) => void;
  onError: (p: OfflinePack, err: { message: string }) => void;
}

/**
 * Follows one pack's download: shared state while it runs, the size cap, and on completion deletes the packs it
 * replaces. `previous` is what to show again if a refresh fails (the saved map stays).
 */
function watch(pack: () => OfflinePack | null, meta: PackMeta, replaceIds: string[], previous: OfflineMapState): Watcher {
  let finished = false;
  let resolveDone: () => void = () => {};
  const done = new Promise<void>((r) => (resolveDone = r));
  const finish = (next: OfflineMapState) => {
    if (finished) return;
    finished = true;
    activeId = null;
    stopWatcher = null;
    setState(next);
    resolveDone();
  };
  stopWatcher = () => {
    finished = true;
    stopWatcher = null;
    resolveDone();
  };
  const onProgress = (_p: OfflinePack, s: OfflinePackStatus) => {
    const current = pack();
    if (finished || !current) return;
    if (isOverSizeCap(s)) {
      finished = true;
      void current
        .pause()
        .catch(() => {})
        .then(() => deletePacks([current.id]))
        .then(() => {
          finished = false;
          finish(
            previous.phase === "ready"
              ? previous
              : { phase: "error", message: `The map of your campus area is bigger than ${formatMegabytes(OFFLINE_MAP.maxBytes)}, so it was not saved.` }
          );
        });
      return;
    }
    if (isComplete(s)) {
      finished = true;
      void deletePacks(replaceIds.filter((id) => id !== current.id)).then(() => {
        finished = false;
        finish({ phase: "ready", bytes: s.completedResourceSize, downloadedAt: meta.downloadedAt, campusName: meta.campusName, campusId: meta.campusId });
      });
      return;
    }
    // A background refresh keeps showing the saved map until the new one is complete.
    if (previous.phase !== "ready") {
      setState({ phase: "downloading", percent: Math.floor(s.percentage), bytes: s.completedResourceSize, campusName: meta.campusName });
    }
  };
  const onError = (_p: OfflinePack, err: { message: string }) => {
    if (finished) return;
    // Keep the unfinished pack so the user can continue; a refresh just keeps the old map.
    void pack()?.pause().catch(() => {});
    finish(previous.phase === "ready" ? previous : { phase: "error", message: err?.message || "The map download failed. Check your internet and try again." });
  };
  return { done, onProgress, onError };
}

/**
 * Downloads (or replaces) the campus map. Resolves when the pack is complete, failed or was stopped by the size cap;
 * progress goes to the shared state. Older packs are deleted only after the new one is complete.
 */
export async function downloadCampusMap(area: CampusMapArea, { background = false }: { background?: boolean } = {}): Promise<void> {
  if (!supported || activeId) return;
  const plan = planPack(area.bounds);
  if (!plan) {
    if (!background) setState({ phase: "error", message: "Your campus area is too large to download as one map." });
    return;
  }
  const previous = state;
  const old = await ourPacks().catch(() => []);
  const meta: PackMeta = {
    app: APP_TAG,
    v: 1,
    campusId: area.campusId,
    campusName: area.campusName,
    minZoom: plan.minZoom,
    maxZoom: plan.maxZoom,
    styleUrl: OFFLINE_MAP.styleUrl,
    downloadedAt: new Date().toISOString(),
  };
  activeId = "creating";
  if (!background) setState({ phase: "downloading", percent: 0, bytes: 0, campusName: area.campusName });
  let created: OfflinePack | null = null;
  const w = watch(() => created, meta, old.map((o) => o.pack.id), previous.phase === "ready" ? previous : { phase: "none" });
  try {
    OfflineManager.setTileCountLimit(OFFLINE_MAP.maxTiles);
    created = await OfflineManager.createPack(
      { mapStyle: OFFLINE_MAP.styleUrl, bounds: plan.bounds, minZoom: plan.minZoom, maxZoom: plan.maxZoom, metadata: { ...meta } },
      w.onProgress,
      w.onError
    );
    activeId = created.id;
    // The download may already be complete (everything cached) before the first event.
    const s = await created.status().catch(() => null);
    if (s) w.onProgress(created, s);
    await w.done;
  } catch (e) {
    activeId = null;
    setState(previous.phase === "ready" ? previous : { phase: "error", message: e instanceof Error ? e.message : "The map download failed." });
  }
}

/** Continues an unfinished download (app closed or connection lost). */
export async function resumeCampusMap(): Promise<void> {
  if (!supported || activeId) return;
  const packs = await ourPacks().catch(() => []);
  const first = packs[0];
  if (!first) {
    await loadOfflineMapStatus();
    return;
  }
  const s = await first.pack.status().catch(() => null);
  setState({ phase: "downloading", percent: Math.floor(s?.percentage ?? 0), bytes: s?.completedResourceSize ?? 0, campusName: first.meta.campusName });
  activeId = first.pack.id;
  const w = watch(() => first.pack, first.meta, packs.map((p) => p.pack.id), { phase: "none" });
  try {
    await OfflineManager.addListener(first.pack.id, w.onProgress, w.onError);
    await first.pack.resume();
    await w.done;
  } catch (e) {
    activeId = null;
    setState({ phase: "error", message: e instanceof Error ? e.message : "The map download failed." });
  }
}

/** Deletes every campus map pack this app saved. */
export async function deleteCampusMap(): Promise<void> {
  if (!supported) return;
  stopWatcher?.();
  const packs = await ourPacks().catch(() => []);
  activeId = null;
  await deletePacks(packs.map((p) => p.pack.id));
  setState({ phase: "none" });
}

/**
 * Monthly refresh: when the saved map is 30+ days old and the phone is on Wi-Fi or Ethernet, download it again
 * for the same area and zooms (stored in the pack). Returns true when a refresh ran.
 */
export async function refreshCampusMapIfDue(now: number = Date.now()): Promise<boolean> {
  if (!supported || activeId) return false;
  const packs = await ourPacks().catch(() => []);
  const newest = packs[0];
  if (!newest || !needsRefresh(newest.meta.downloadedAt, now)) return false;
  if (!onlineManager.isOnline()) return false;
  const net = await getNetworkStateAsync().catch(() => null);
  if (!net || (net.type !== NetworkStateType.WIFI && net.type !== NetworkStateType.ETHERNET)) return false;
  if (!loaded) await loadOfflineMapStatus();
  await downloadCampusMap({ campusId: newest.meta.campusId, campusName: newest.meta.campusName, bounds: newest.pack.bounds }, { background: true });
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// Hooks

export function useOfflineMap(): OfflineMapState {
  const s = useSyncExternalStore(subscribe, getOfflineMapState, getOfflineMapState);
  useEffect(() => {
    if (!loaded) void loadOfflineMapStatus();
  }, []);
  return s;
}

const getOnline = () => onlineManager.isOnline();

/**
 * Style for every map: the theme's style while online; the downloaded (light) style while offline when the
 * campus map is saved, so MapLibre draws from the offline pack.
 */
export function useMapStyleUrl(): string {
  const { isDark } = useTheme();
  const online = useSyncExternalStore(onlineManager.subscribe.bind(onlineManager), getOnline, getOnline);
  const offline = useOfflineMap();
  if (!online && offline.phase === "ready") return OFFLINE_MAP.styleUrl;
  return isDark ? MAP_STYLES.dark : MAP_STYLES.light;
}

/** Signed-in app shell: checks the monthly refresh once, shortly after launch. */
export function useOfflineMapAutoRefresh(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !supported) return;
    const t = setTimeout(() => void refreshCampusMapIfDue().catch(() => {}), 15_000);
    return () => clearTimeout(t);
  }, [enabled]);
}
