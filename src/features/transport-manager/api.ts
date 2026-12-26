/**
 * Transport manager data: query keys and hooks over the platform APIs (same endpoints as the web portal).
 * Screens never call fetch: they use these hooks. Live data polls only while its screen is focused.
 */
import { useIsFocused } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/api/client";
import { apiFetch } from "@/lib/auth";
import { boardingModeLabel, faceCameraOn, resolveLocks } from "./format";
import {
  BusDetailResponseSchema,
  BusDirectorySchema,
  CampusCheckInsSchema,
  CampusTokenSchema,
  ClientRoutesSchema,
  CrewDutySchema,
  DispatchBoardSchema,
  DispatchQueueSchema,
  FaceMetricsSchema,
  FaceScanSchema,
  FleetLiveSchema,
  FleetSettingsSchema,
  HaltRequestsSchema,
  IncidentSchema,
  MergePointsSchema,
  MergesSchema,
  PassColourFeedSchema,
  PaymentSubmissionsSchema,
  RecordingSchema,
  RollCallTallySchema,
  SeatAlertSchema,
  SeatCheckSchema,
  type BusMonitorDetail,
} from "./schemas";
import { z } from "zod";

export const tmKeys = {
  all: ["tm"] as const,
  settings: () => ["tm", "fleet-settings"] as const,
  fleetLive: () => ["tm", "fleet-live"] as const,
  buses: () => ["tm", "buses"] as const,
  bus: (busId: number) => ["tm", "bus", busId] as const,
  seatCheck: (busId: number) => ["tm", "bus", busId, "seat-check"] as const,
  recordings: (busId: number, date: string) => ["tm", "bus", busId, "recordings", date] as const,
  rollCall: (tripId: string) => ["tm", "roll-call", tripId] as const,
  incidents: () => ["tm", "incidents"] as const,
  seatAlerts: () => ["tm", "seat-alerts"] as const,
  seatOccupant: (alertId: string, code: string) => ["tm", "seat-alerts", alertId, "seat", code] as const,
  faceScans: () => ["tm", "face-scans"] as const,
  faceMetrics: (days: number, busIds: string) => ["tm", "face-metrics", days, busIds] as const,
  dispatch: (date: string) => ["tm", "dispatch", date] as const,
  merges: () => ["tm", "merges"] as const,
  mergePoints: () => ["tm", "merge-points"] as const,
  dispatchQueue: () => ["tm", "dispatch-queue"] as const,
  clientRoutes: () => ["tm", "client-routes"] as const,
  payments: () => ["tm", "payments"] as const,
  duty: (tripId: string) => ["tm", "duty", tripId] as const,
  halts: (tripId: string) => ["tm", "halts", tripId] as const,
  passColours: () => ["tm", "pass-colours"] as const,
  evidence: (path: string) => ["tm", "evidence", path] as const,
  campusToken: () => ["tm", "campus-token"] as const,
  campusCheckIns: () => ["tm", "campus-check-ins"] as const,
};

/** Poll every `ms` while the screen is focused (the web polls while the tab is visible). */
export function useFocusedInterval(ms: number): number | false {
  return useIsFocused() ? ms : false;
}

// ── Boarding mode ───────────────────────────────────────────────────────────────
export function useFleetSettings() {
  return useQuery({
    queryKey: tmKeys.settings(),
    queryFn: async () => {
      const d = await api.get("/api/fleet/settings", { schema: FleetSettingsSchema });
      const mode = d.settings?.attendanceMode || "ALL";
      const locks = resolveLocks(mode, d.settings?.validationLocks);
      return { mode, locks, modeLabel: boardingModeLabel(locks), faceCamera: faceCameraOn(mode) };
    },
    staleTime: 5 * 60_000,
  });
}

// ── Live fleet ──────────────────────────────────────────────────────────────────
export function useFleetLive() {
  const interval = useFocusedInterval(10_000);
  return useQuery({
    queryKey: tmKeys.fleetLive(),
    queryFn: async () => (await api.get("/api/transport-manager/fleet-live", { schema: FleetLiveSchema })).runs,
    refetchInterval: interval,
    staleTime: 5_000,
  });
}

// ── Bus monitor ─────────────────────────────────────────────────────────────────
export function useBusDirectory() {
  const interval = useFocusedInterval(20_000);
  return useQuery({
    queryKey: tmKeys.buses(),
    queryFn: () => api.get("/api/transport-manager/buses", { schema: BusDirectorySchema }),
    refetchInterval: interval,
  });
}

/** The campus buses without polling (fuel bill bus picker). Same cache as Bus monitor. */
export function useCampusBuses() {
  return useQuery({
    queryKey: tmKeys.buses(),
    queryFn: () => api.get("/api/transport-manager/buses", { schema: BusDirectorySchema }),
    staleTime: 60_000,
  });
}

export function useBusDetail(busId: number) {
  const interval = useFocusedInterval(15_000);
  return useQuery({
    queryKey: tmKeys.bus(busId),
    enabled: Number.isInteger(busId) && busId > 0,
    queryFn: async () => (await api.get(`/api/transport-manager/buses/${busId}/mdvr-status`, { schema: BusDetailResponseSchema })).detail,
    refetchInterval: interval,
  });
}

/** "Check now": asks Lagaam for the recorder's status, then the refreshed detail replaces the cached one. */
export function useCheckRecorder(busId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post(`/api/transport-manager/buses/${busId}/mdvr-status`, undefined, {
        schema: z.object({ online: z.boolean().catch(false), checked: z.boolean().catch(false), detail: BusDetailResponseSchema.shape.detail.nullish() }),
      }),
    onSuccess: (d) => {
      if (d.detail) qc.setQueryData<BusMonitorDetail>(tmKeys.bus(busId), d.detail);
    },
  });
}

export interface RecorderSettingsInput {
  deviceIdNo: string;
  plateNo: string | null;
  server1Host: string | null;
  server2Host: string | null;
  cmsv6BaseUrl: string | null;
  streamLiveUrl: string | null;
  snapshotIntervalS: number;
}

export function useSaveRecorder(busId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RecorderSettingsInput) => api.put(`/api/transport-manager/buses/${busId}/mdvr-status`, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: tmKeys.bus(busId) });
      void qc.invalidateQueries({ queryKey: tmKeys.buses() });
    },
  });
}

export function useSeatCheck(busId: number, enabled: boolean) {
  const interval = useFocusedInterval(60_000);
  return useQuery({
    queryKey: tmKeys.seatCheck(busId),
    enabled,
    queryFn: async () => (await api.get(`/api/transport-manager/buses/${busId}/seat-check`, { schema: z.object({ check: SeatCheckSchema.nullish() }) })).check ?? null,
    refetchInterval: interval,
  });
}

/** Recordings on the recorder's disk for one day. Runs only when the manager taps Search (asks the bus over 4G). */
export function useRecordings(busId: number, date: string | null) {
  return useQuery({
    queryKey: tmKeys.recordings(busId, date ?? ""),
    enabled: Boolean(date),
    queryFn: async () =>
      (await api.get(`/api/transport-manager/buses/${busId}/recordings`, { query: { date: date! }, schema: z.object({ recordings: z.array(RecordingSchema) }) }))
        .recordings,
    staleTime: 10 * 60_000,
    meta: { persist: false },
  });
}

/** Live video link for one camera (HLS). Carries the Lagaam session, so it is never cached. */
export function useLiveUrl(busId: number) {
  return useMutation({
    mutationFn: (channel: string) =>
      api.get(`/api/transport-manager/buses/${busId}/live-url`, {
        query: { channel },
        schema: z.object({ hlsUrl: z.string().url(), flvUrl: z.string().nullish(), channel: z.string().nullish() }),
      }),
  });
}

export function useRollCall(tripId: string | null) {
  const interval = useFocusedInterval(20_000);
  return useQuery({
    queryKey: tmKeys.rollCall(tripId ?? ""),
    enabled: Boolean(tripId),
    queryFn: async () => (await api.get("/api/conductor/roll-call", { query: { tripId: tripId! }, schema: z.object({ tally: RollCallTallySchema.nullish() }) })).tally ?? null,
    refetchInterval: interval,
  });
}

// ── Security ────────────────────────────────────────────────────────────────────
export function useIncidents() {
  const interval = useFocusedInterval(30_000);
  return useQuery({
    queryKey: tmKeys.incidents(),
    queryFn: async () => (await api.get("/api/transport-manager/incidents", { query: { limit: 100 }, schema: z.object({ incidents: z.array(IncidentSchema) }) })).incidents,
    refetchInterval: interval,
  });
}

function invalidateSecurity(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: tmKeys.incidents() });
  void qc.invalidateQueries({ queryKey: tmKeys.seatAlerts() });
  void qc.invalidateQueries({ queryKey: ["tm", "bus"] });
  void qc.invalidateQueries({ queryKey: tmKeys.buses() });
}

export function useUpdateIncident() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; status: "ACKNOWLEDGED" | "RESOLVED"; resolutionNotes?: string; falseAlert?: boolean }) =>
      api.patch(`/api/transport-manager/incidents/${encodeURIComponent(v.id)}`, {
        status: v.status,
        resolutionNotes: v.resolutionNotes,
        ...(v.falseAlert !== undefined ? { falseAlert: v.falseAlert } : {}),
      }),
    onSuccess: () => invalidateSecurity(qc),
  });
}

export function useAlertDriver() {
  return useMutation({
    mutationFn: (incidentId: string) =>
      api.post(`/api/transport-manager/incidents/${encodeURIComponent(incidentId)}/alert-driver`, undefined, {
        schema: z.object({ sent: z.number().catch(0), message: z.string().catch("Alert sent.") }),
      }),
  });
}

export function useSeatAlerts() {
  const interval = useFocusedInterval(30_000);
  return useQuery({
    queryKey: tmKeys.seatAlerts(),
    queryFn: () =>
      api.get("/api/transport-manager/seat-alerts", {
        query: { limit: 100 },
        schema: z.object({ alerts: z.array(SeatAlertSchema), migrationRequired: z.boolean().catch(false) }),
      }),
    refetchInterval: interval,
  });
}

export function useUpdateSeatAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; status: "ACKNOWLEDGED" | "RESOLVED"; resolutionKind?: string; resolutionNotes?: string }) =>
      api.patch(`/api/transport-manager/seat-alerts/${encodeURIComponent(v.id)}`, {
        status: v.status,
        resolutionKind: v.resolutionKind,
        resolutionNotes: v.resolutionNotes || undefined,
      }),
    onSuccess: () => invalidateSecurity(qc),
  });
}

export function useSeatOccupant(alertId: string, code: string | null) {
  return useQuery({
    queryKey: tmKeys.seatOccupant(alertId, code ?? ""),
    enabled: Boolean(code),
    queryFn: async () =>
      (
        await api.get(`/api/transport-manager/seat-alerts/${encodeURIComponent(alertId)}/seat`, {
          query: { code: code! },
          schema: z.object({ occupant: z.object({ name: z.string(), photoUrl: z.string().nullish() }).nullish() }),
        })
      ).occupant ?? null,
    meta: { persist: false },
  });
}

export function useFaceScans() {
  const interval = useFocusedInterval(30_000);
  return useQuery({
    queryKey: tmKeys.faceScans(),
    queryFn: async () => (await api.get("/api/transport-manager/face-scans", { query: { limit: 20 }, schema: z.object({ scans: z.array(FaceScanSchema) }) })).scans,
    refetchInterval: interval,
  });
}

export function useFaceMetrics(days: number, busIds: string) {
  return useQuery({
    queryKey: tmKeys.faceMetrics(days, busIds),
    queryFn: () => api.get("/api/biometrics/metrics", { query: { days, busIds }, schema: FaceMetricsSchema }),
  });
}

// ── Dispatch (Today's trips) ────────────────────────────────────────────────────
export function useDispatchBoard(date: string) {
  return useQuery({
    queryKey: tmKeys.dispatch(date),
    queryFn: () => api.get("/api/transport-manager/dispatch", { query: { date }, schema: DispatchBoardSchema }),
  });
}

export type DispatchActionBody =
  | { action: "UPDATE"; tripId: string; busId: number | null; driverId: string | null; conductorId: string | null }
  | { action: "ADD"; date: string; routeId: string; shiftId: string; busId: number | null; driverId: string | null; conductorId: string | null }
  | { action: "CANCEL"; tripId: string; reason?: string };

export function useDispatchAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DispatchActionBody) => api.post("/api/transport-manager/dispatch", body, { schema: z.looseObject({ reseated: z.number().nullish() }) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["tm", "dispatch"] });
      void qc.invalidateQueries({ queryKey: tmKeys.fleetLive() });
      void qc.invalidateQueries({ queryKey: tmKeys.buses() });
    },
  });
}

// ── Combine buses ───────────────────────────────────────────────────────────────
export function useMerges() {
  return useQuery({ queryKey: tmKeys.merges(), queryFn: () => api.get("/api/merges", { schema: MergesSchema }) });
}

export function useMergePoints() {
  return useQuery({ queryKey: tmKeys.mergePoints(), queryFn: async () => (await api.get("/api/merges/points", { schema: MergePointsSchema })).points });
}

export function useDispatchQueue() {
  return useQuery({ queryKey: tmKeys.dispatchQueue(), queryFn: () => api.get("/api/dispatch", { schema: DispatchQueueSchema }) });
}

export function useClientRoutes(enabled: boolean) {
  return useQuery({
    queryKey: tmKeys.clientRoutes(),
    enabled,
    queryFn: async () => (await api.get("/api/client-state", { schema: ClientRoutesSchema })).data.routes,
    staleTime: 10 * 60_000,
  });
}

export type MergeActionBody =
  | { action: "RECONCILE_AND_DETECT" }
  | { action: "EXECUTE_ALL_RECOMMENDED" }
  | { action: "APPROVE"; suggestionId: string }
  | { action: "REJECT"; suggestionId: string; rejectionReason: string };

export function useMergeAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: MergeActionBody) =>
      api.post("/api/merges", body, {
        schema: z.looseObject({
          message: z.string().nullish(),
          detectedCount: z.number().nullish(),
          plan: z.looseObject({ summary: z.looseObject({ totalAbsentPruned: z.number().nullish() }).nullish() }).nullish(),
        }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: tmKeys.merges() });
      void qc.invalidateQueries({ queryKey: tmKeys.dispatchQueue() });
      void qc.invalidateQueries({ queryKey: tmKeys.fleetLive() });
    },
  });
}

export function useAddMergePoint() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { routeId: string; stopId: string; name: string; code: string; description?: string }) => api.post("/api/merges/points", body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: tmKeys.mergePoints() }),
  });
}

export function useSaveDispatchRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { minOccupancyPercent: number; maxWaitMinutes: number; enabled: boolean }) =>
      api.post("/api/dispatch", { action: "UPDATE_CONFIG", ...body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: tmKeys.dispatchQueue() }),
  });
}

// ── Fee payments ────────────────────────────────────────────────────────────────
export function usePayments() {
  return useQuery({
    queryKey: tmKeys.payments(),
    queryFn: async () => (await api.get("/api/payments/approvals", { schema: PaymentSubmissionsSchema })).submissions,
  });
}

export function useReverifyPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (submissionId: string) =>
      api.post("/api/payments/approvals", { submissionId, action: "REVERIFY_RAZORPAY" }, { schema: z.looseObject({ message: z.string().nullish() }) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: tmKeys.payments() }),
  });
}

// ── A run (manifest, seat map, wait requests) ───────────────────────────────────
export function useRunDuty(tripId: string | null) {
  const interval = useFocusedInterval(8_000);
  return useQuery({
    queryKey: tmKeys.duty(tripId ?? ""),
    enabled: Boolean(tripId),
    queryFn: () => api.get("/api/crew/duty", { query: { tripId: tripId! }, schema: CrewDutySchema }),
    refetchInterval: interval,
  });
}

export function useMarkAttendance(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { studentId: string; status: "BOARDED" | "ABSENT"; seat?: string; method?: "MANUAL_SELECT" | "SEAT_MAP_SELECT" }) =>
      api.post("/api/crew/attendance", { tripId, ...v }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: tmKeys.duty(tripId) });
      void qc.invalidateQueries({ queryKey: tmKeys.fleetLive() });
    },
  });
}

export function useHaltRequests(tripId: string | null) {
  const interval = useFocusedInterval(15_000);
  return useQuery({
    queryKey: tmKeys.halts(tripId ?? ""),
    enabled: Boolean(tripId),
    queryFn: async () => (await api.get("/api/dispatch/halt-requests", { query: { tripId: tripId! }, schema: HaltRequestsSchema })).requests,
    refetchInterval: interval,
  });
}

export function useUpdateHalt(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { studentId: string; status: "APPROVED" | "REJECTED" | "COMPLETED" }) => api.patch("/api/dispatch/halt-requests", { tripId, ...v }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: tmKeys.halts(tripId) });
      void qc.invalidateQueries({ queryKey: tmKeys.duty(tripId) });
    },
  });
}

// ── Pass scanner (POST /api/boarding/scan) ──────────────────────────────────────
export interface ScanReply {
  ok: boolean;
  status: number;
  /** Server reply as sent (`code`, `message`, `student`, `booking`, `bus`). */
  data: any;
}

/**
 * The scan reply carries a `code` (WRONG_BUS, ALREADY_BOARDED, …) the screen needs, so this reads the raw
 * reply instead of throwing like `api.post`. Without a trip the server boards the student on their own bus today.
 */
export async function postBoardingScan(body: { action: "PREVIEW_VERIFY" | "CONFIRM_BOARDING"; qrData: string; tripId?: string; busId?: number }): Promise<ScanReply> {
  let res: Response;
  try {
    res = await apiFetch("/api/boarding/scan", { method: "POST", headers: { accept: "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError("Could not reach the server. Check the connection and scan again.", 0, true);
  }
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && data?.success !== false, status: res.status, data: data ?? {} };
}

/** Seat hold: the student may walk around campus; only with a trip (crew scanner). */
export async function postRoamingHold(body: { studentId: string; tripId: string; busId: number; bookingId?: string }) {
  return api.post("/api/boarding/roaming", { action: "CHECK_IN_ROAMING", ...body });
}

export function usePassColourFeed() {
  const interval = useFocusedInterval(120_000);
  return useQuery({
    queryKey: tmKeys.passColours(),
    queryFn: async () => {
      const sentAt = Date.now();
      const feed = await api.get("/api/boarding/pass-colours", { schema: PassColourFeedSchema });
      const receivedAt = Date.now();
      const offsetMs = sentAt + (receivedAt - sentAt) / 2 - feed.serverNow;
      return { feed, offsetMs };
    },
    refetchInterval: interval,
    staleTime: 60_000,
    meta: { persist: false },
  });
}

// ── Private images (evidence crops, portraits served by the API) ────────────────
async function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the photo."));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

/** Loads an `/api/...` image with the session token. Each open is audited by the server; not stored on disk. */
export function useAuthedImage(path: string | null) {
  return useQuery({
    queryKey: tmKeys.evidence(path ?? ""),
    enabled: Boolean(path),
    queryFn: async () => {
      let res: Response;
      try {
        res = await apiFetch(path!, { headers: { accept: "image/*" } });
      } catch {
        throw new ApiError("You are offline.", 0, true);
      }
      if (!res.ok) throw new ApiError(res.status === 404 ? "Photo not stored or expired." : "Could not load the photo.", res.status);
      return blobToDataUri(await res.blob());
    },
    staleTime: 5 * 60_000,
    gcTime: 5 * 60_000,
    meta: { persist: false },
  });
}

// ── Campus check-in QR (GET /api/boarding/campus-token, /api/transport-manager/campus-check-ins) ─────────────
/** Rolling campus code, refetched right after each step ends while the screen is focused. Never cached. */
export function useCampusToken() {
  const focused = useIsFocused();
  return useQuery({
    queryKey: tmKeys.campusToken(),
    queryFn: () => api.get("/api/boarding/campus-token", { schema: CampusTokenSchema }),
    refetchInterval: (q) =>
      focused && !(q.state.error instanceof ApiError && q.state.error.status === 403)
        ? Math.max(1000, (q.state.data?.remainingInStepSec ?? 2) * 1000 + 100)
        : false,
    staleTime: 0,
    gcTime: 0,
    retry: (n, e) => !(e instanceof ApiError && e.status === 403) && n < 1,
    meta: { persist: false },
  });
}
/** Today's campus-QR check-ins, polled every 5 s while the screen is focused. */
export function useCampusCheckIns() {
  const interval = useFocusedInterval(5_000);
  return useQuery({
    queryKey: tmKeys.campusCheckIns(),
    queryFn: async () => (await api.get("/api/transport-manager/campus-check-ins", { schema: CampusCheckInsSchema })).items,
    refetchInterval: interval,
  });
}
