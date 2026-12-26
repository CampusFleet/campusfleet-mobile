/**
 * Query keys and hooks for the transport engineer portal. Same endpoints as the website's engineer pages.
 */
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, isApiError } from "@/api/client";
import {
  busCamerasSchema,
  busDisplaysResponseSchema,
  dataSourcesResponseSchema,
  deviceSwitchResponseSchema,
  gateDevicesSchema,
  latestTapSchema,
  liveUrlSchema,
  mdvrCheckSchema,
  pairResultSchema,
  recordersResponseSchema,
  readersResponseSchema,
  rfidStudentsSchema,
  seatsResponseSchema,
  settingsResponseSchema,
  type Box,
  type CameraFunctions,
  type DeviceSwitchBody,
  type LocationSetting,
  type TransportSettings,
} from "./schemas";

export const engineerKeys = {
  all: ["engineer"] as const,
  settings: (campusId: string | null) => ["engineer", "settings", campusId ?? "mine"] as const,
  dataSources: ["engineer", "data-sources"] as const,
  recorders: ["engineer", "recorders"] as const,
  cameras: (busId: number) => ["engineer", "cameras", busId] as const,
  seats: (busId: number, channel: string) => ["engineer", "seats", busId, channel] as const,
  latestTap: ["engineer", "latest-tap"] as const,
  gateDevices: ["engineer", "gate-devices"] as const,
  rfidStudents: ["engineer", "rfid-students"] as const,
  busDisplays: ["engineer", "bus-displays"] as const,
  rfidReaders: ["engineer", "rfid-readers"] as const,
};

/** True while the screen is focused, so polling stops when another tab or screen is on top. */
export function useScreenFocused(): boolean {
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );
  return focused;
}

// ─── Transit settings ──────────────────────────────────────────────────────

/** `campusId`: null = the first load (server picks the caller's campus and returns `targets`), "default" or a campus id. */
export function useTransitSettings(campusId: string | null) {
  return useQuery({
    queryKey: engineerKeys.settings(campusId),
    queryFn: () => api.get("/api/fleet/settings", { query: { campusId: campusId ?? undefined }, schema: settingsResponseSchema }),
  });
}

export function useSaveTransitSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TransportSettings & { campusId: string }) => api.post("/api/fleet/settings", body, { schema: settingsResponseSchema }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["engineer", "settings"] }),
  });
}

export function useResetCampusSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (campusId: string) => api.delete("/api/fleet/settings", { query: { campusId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["engineer", "settings"] }),
  });
}

// ─── Bus data sources ──────────────────────────────────────────────────────

export function useDataSources(opts: { poll?: boolean } = {}) {
  return useQuery({
    queryKey: engineerKeys.dataSources,
    queryFn: () => api.get("/api/transport-admin/data-sources", { schema: dataSourcesResponseSchema }),
    // "Reporting now" changes every minute (web refreshes every 30 s).
    refetchInterval: opts.poll ? 30_000 : false,
  });
}

export function useSetLocationSource() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { busId: number; locationSource: LocationSetting }) => api.put("/api/transport-admin/data-sources", v),
    onSuccess: () => qc.invalidateQueries({ queryKey: engineerKeys.dataSources }),
  });
}

export function useRecorders(enabled: boolean) {
  return useQuery({
    queryKey: engineerKeys.recorders,
    queryFn: () => api.get("/api/transport-manager/mdvr/devices", { schema: recordersResponseSchema }),
    enabled,
    staleTime: 0,
  });
}

export function useLinkRecorder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { deviceId: string; busId: number }) => api.post("/api/transport-manager/mdvr/devices", v),
    onSuccess: (_d, v) => {
      void qc.invalidateQueries({ queryKey: engineerKeys.dataSources });
      void qc.invalidateQueries({ queryKey: engineerKeys.recorders });
      void qc.invalidateQueries({ queryKey: engineerKeys.cameras(v.busId) });
    },
  });
}

// ─── Bus cameras ───────────────────────────────────────────────────────────

export function useBusCameras(busId: number) {
  return useQuery({
    queryKey: engineerKeys.cameras(busId),
    queryFn: () => api.get(`/api/transport-admin/buses/${busId}/cameras`, { schema: busCamerasSchema }),
    enabled: Number.isInteger(busId) && busId > 0,
  });
}

export function useSaveBusCameras(busId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { functions: CameraFunctions; headcountTolerance: number }) => api.put(`/api/transport-admin/buses/${busId}/cameras`, v),
    onSuccess: () => qc.invalidateQueries({ queryKey: engineerKeys.cameras(busId) }),
  });
}

/** Live link for one camera (audited on the server). Throws the server's message, e.g. "The recorder is offline…". */
export function fetchLiveUrl(busId: number, channel: string) {
  return api.get(`/api/transport-manager/buses/${busId}/live-url`, { query: { channel }, schema: liveUrlSchema });
}

export function useCheckRecorder(busId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post(`/api/transport-manager/buses/${busId}/mdvr-status`, undefined, { schema: mdvrCheckSchema }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: engineerKeys.cameras(busId) });
      void qc.invalidateQueries({ queryKey: engineerKeys.dataSources });
    },
  });
}

export function useSeats(busId: number, channel: string) {
  return useQuery({
    queryKey: engineerKeys.seats(busId, channel),
    queryFn: () => api.get(`/api/transport-admin/buses/${busId}/cameras/seats`, { query: { channel }, schema: seatsResponseSchema }),
    enabled: Number.isInteger(busId) && busId > 0 && /^CH\d{1,2}$/.test(channel),
    // The picture is large and only useful while marking: do not keep it around.
    gcTime: 60_000,
  });
}

export function useSaveSeats(busId: number, channel: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { seats: Record<string, Box>; cabin: Box | null; width: number; height: number; picture: string }) =>
      api.put(`/api/transport-admin/buses/${busId}/cameras/seats`, { channel, ...v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: engineerKeys.seats(busId, channel) }),
  });
}

// ─── ESP32 readers, RFID cards ─────────────────────────────────────────────

/** Detected readers and cards, reader heartbeat and the fleet's reader mapping. Polls while `poll` (web: every 1.5 s). */
export function useLatestTap(poll: boolean) {
  return useQuery({
    queryKey: engineerKeys.latestTap,
    queryFn: () => api.get("/api/telematics/rfid/latest-tap", { schema: latestTapSchema }),
    refetchInterval: poll ? 3_000 : false,
    staleTime: 0,
  });
}

export function usePairReader() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { busId: number; deviceId: string | null }) => api.post("/api/telematics/devices", v),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: engineerKeys.latestTap });
      void qc.invalidateQueries({ queryKey: engineerKeys.dataSources });
    },
  });
}

export function useDismissDetected() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { deviceId?: string; rfidCardId?: string; clearStatus?: boolean }) =>
      api.delete("/api/telematics/rfid/latest-tap", { query: { deviceId: v.deviceId, rfidCardId: v.rfidCardId, clearStatus: v.clearStatus ? "true" : undefined } }),
    onSettled: () => qc.invalidateQueries({ queryKey: engineerKeys.latestTap }),
  });
}

export function useGateDevices(poll: boolean) {
  return useQuery({
    queryKey: engineerKeys.gateDevices,
    queryFn: () => api.get("/api/gate/devices", { schema: gateDevicesSchema }),
    refetchInterval: poll ? 30_000 : false,
  });
}

export function usePairGateDevice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { mac: string; busId: number; kind: "MDVR_STREAM" | "PI_GATE" | "ESP32_RFID"; door: "CABIN" | "BOTH" }) =>
      api.post("/api/gate/devices", v, { schema: pairResultSchema }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: engineerKeys.gateDevices });
      void qc.invalidateQueries({ queryKey: engineerKeys.latestTap });
      void qc.invalidateQueries({ queryKey: engineerKeys.dataSources });
    },
  });
}

export function useRevokeGateDevice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete("/api/gate/devices", { query: { id } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: engineerKeys.gateDevices });
      void qc.invalidateQueries({ queryKey: engineerKeys.dataSources });
    },
  });
}

/**
 * Students and their cards. The website reads them on the server (no API yet); the app asks for
 * GET /api/telematics/rfid/students (proposed, see docs/phases/rebuild-phase-5-engineer-developer.md).
 * `missing` is true while the server does not have it (404), so the screen can say so.
 */
export function useRfidStudents() {
  const q = useQuery({
    queryKey: engineerKeys.rfidStudents,
    queryFn: () => api.get("/api/telematics/rfid/students", { schema: rfidStudentsSchema }),
  });
  const missing = q.isError && isApiError(q.error) && (q.error.status === 404 || q.error.status === 405);
  return { ...q, missing };
}

export function useMapCard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { studentId: string; rfidCardId: string | null; studentIdCode?: string; forceReassign?: boolean }) => api.post("/api/telematics/rfid/map", v),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: engineerKeys.rfidStudents });
      void qc.invalidateQueries({ queryKey: engineerKeys.latestTap });
    },
  });
}

// ─── Bus devices: status and on/off (transport engineers only) ──────────────
// Setup (USB, keys, firmware) is the developer's: src/features/developer/api.ts. Contract: platform
// docs/DEVICE_SETUP_SPLIT.md.

/** Buses of the engineer's campus with their door display, `installed` and `on`. */
export function useBusDisplays() {
  return useQuery({
    queryKey: engineerKeys.busDisplays,
    queryFn: () => api.get("/api/engineer/bus-displays", { schema: busDisplaysResponseSchema }),
  });
}

/** Buses of the engineer's campus with their RFID reader, `installed` and `on`. */
export function useRfidReaders() {
  return useQuery({
    queryKey: engineerKeys.rfidReaders,
    queryFn: () => api.get("/api/engineer/rfid-readers", { schema: readersResponseSchema }),
  });
}

/**
 * PATCH /api/engineer/devices/switch: one bus or all buses on or off. A bus without an installed device is refused
 * (409 NOT_INSTALLED). Both lists, the transit settings and the boarding policy change.
 */
export function useDeviceSwitch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DeviceSwitchBody) => api.patch("/api/engineer/devices/switch", body, { schema: deviceSwitchResponseSchema }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: engineerKeys.busDisplays });
      void qc.invalidateQueries({ queryKey: engineerKeys.rfidReaders });
      void qc.invalidateQueries({ queryKey: ["engineer", "settings"] });
    },
  });
}
