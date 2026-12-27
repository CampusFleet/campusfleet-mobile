/**
 * Student queries and mutations. Everything is the signed-in student's own record (session token); no
 * student id is ever sent. Mutations invalidate what they change.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import * as Location from "expo-location";
import { ApiError, api } from "@/api/client";
import { apiFetch } from "@/lib/auth";
import { rideKeys } from "@/features/shared/commute/api";
import { gpsCheckInBody, refused, type BoardingOutcome } from "./boarding";
import { parseBusQr } from "./pass";
import { RFID_LINK_POLL_MS, RFID_LINK_URL, rfidLinkStartSchema, rfidLinkStatusSchema, startErrorCode, type RfidLinkStartError } from "./rfidLink";
import {
  AcademicResponse,
  BoardedResponse,
  BoardingOptionsResponse,
  BoardingRefusalResponse,
  CampusesResponse,
  ConsentStatus,
  GeocodeResponse,
  HomeLocationResponse,
  LeaveEarlySchema,
  OutgoingSeatResponse,
  PassQuoteResponse,
  PassTokenResponse,
  PaymentHistoryResponse,
  PickupOptionsResponse,
  PlanResponse,
  RollCallResponse,
  SeatPartnersResponse,
  SeatPrefsResponse,
  ShiftPrefsResponse,
  StudentMeResponse,
  UpgradeQuoteResponse,
  WalletResponse,
  type PassToken,
} from "./schemas";

export const studentKeys = {
  plan: ["students", "plan"] as const,
  passQuote: ["students", "plan", "pass"] as const,
  me: ["students", "me"] as const,
  wallet: ["students", "wallet"] as const,
  passToken: ["students", "pass-token"] as const,
  rollCall: ["students", "roll-call"] as const,
  outgoingSeat: ["students", "outgoing-seat"] as const,
  leaveEarly: ["students", "leave-early"] as const,
  shiftPrefs: ["students", "shift-preferences"] as const,
  seatPrefs: ["students", "seat-preferences"] as const,
  partners: ["students", "seat-partners"] as const,
  home: ["students", "home-location"] as const,
  pickup: (lat: number, lng: number, campusId: string | null) => ["students", "pickup-options", lat.toFixed(5), lng.toFixed(5), campusId ?? ""] as const,
  upgrade: (stopId: string) => ["students", "home-location", "upgrade", stopId] as const,
  consent: ["students", "biometrics-consent"] as const,
  campuses: ["students", "onboarding", "campuses"] as const,
  academic: ["academic", "cascade"] as const,
  payments: ["students", "payments", "history"] as const,
  boardingOptions: ["students", "boarding-options"] as const,
  rfidLink: ["students", "rfid-link"] as const,
};

/** Access gate (web: getStudentAccess / studentLandingPath): profile done? may ride (pass or pay per trip)? */
export function usePlan() {
  return useQuery({ queryKey: studentKeys.plan, queryFn: () => api.get("/api/students/plan", { schema: PlanResponse }).then((d) => d.plan) });
}

export function usePassQuote(enabled: boolean) {
  return useQuery({
    queryKey: studentKeys.passQuote,
    enabled,
    queryFn: () => api.get("/api/students/plan/pass", { schema: PassQuoteResponse }).then((d) => d.quote),
  });
}

export function useStudentMe() {
  return useQuery({
    queryKey: studentKeys.me,
    queryFn: () => api.get("/api/students/me", { query: { fresh: "true" }, schema: StudentMeResponse }).then((d) => d.student),
    staleTime: 60_000,
  });
}

export function useWallet() {
  return useQuery({ queryKey: studentKeys.wallet, queryFn: () => api.get("/api/students/wallet", { schema: WalletResponse }) });
}

export function usePaymentHistory(enabled = true) {
  return useQuery({
    queryKey: studentKeys.payments,
    enabled,
    queryFn: () => api.get("/api/payments/approvals", { schema: PaymentHistoryResponse }).then((d) => d.submissions),
  });
}

/**
 * Signed, minute-rotating bus pass. Refetched exactly when the server says the window rolls over and kept in
 * the persisted cache, so the pass (photo, name, bus, last code) still opens without a connection.
 */
export function usePassToken() {
  return useQuery({
    queryKey: studentKeys.passToken,
    queryFn: async (): Promise<PassToken> => {
      const sentAt = Date.now();
      const d = await api.get("/api/students/pass-token", { schema: PassTokenResponse });
      return { ...d, sentAt, receivedAt: Date.now() };
    },
    staleTime: 0,
    gcTime: 7 * 24 * 60 * 60 * 1000,
    refetchInterval: (q) => {
      const d = q.state.data;
      if (q.state.status === "error") return 5_000;
      if (!d) return 5_000;
      const left = d.receivedAt + d.pass.refreshInMs - Date.now();
      return Math.max(1_000, left + 250);
    },
    refetchIntervalInBackground: false,
  });
}

/** Pre-departure roll call: 15 s while one is open, 60 s otherwise (push wakes the app sooner via RingingModal). */
export function useRollCall(enabled: boolean) {
  return useQuery({
    queryKey: studentKeys.rollCall,
    enabled,
    queryFn: () => api.get("/api/students/roll-call/active", { schema: RollCallResponse }).then((d) => d.active),
    refetchInterval: (q) => (q.state.data ? 15_000 + Math.round(Math.random() * 3_000) : 60_000 + Math.round(Math.random() * 15_000)),
    meta: { persist: false },
  });
}

export function useAnswerRollCall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { rollCallId: string; answer: "IN_BUS" | "COMING" | "NOT_COMING"; latitude?: number; longitude?: number; confirmNotComing?: boolean }) =>
      api.post("/api/students/roll-call/answer", b),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: studentKeys.rollCall });
      void qc.invalidateQueries({ queryKey: rideKeys.ride("student") });
      void qc.invalidateQueries({ queryKey: rideKeys.live("student") });
    },
  });
}

// ── Boarding (platform docs/BOARDING_LAYERS.md) ─────────────────────────────

/**
 * Boarding methods that work for this student now (GPS check-in, Face ID on my bus, RFID, ESP32 door screen),
 * the bus of the shift now (else the next one today) and whether Face ID is required at onboarding.
 */
export function useBoardingOptions() {
  return useQuery({
    queryKey: studentKeys.boardingOptions,
    queryFn: () => api.get("/api/students/boarding-options", { schema: BoardingOptionsResponse }),
    staleTime: 30_000,
  });
}

/**
 * POST for the two boarding endpoints. `api.*` throws on `success: false` and drops the server's `code`, which the
 * screens need for their messages, so this goes through `apiFetch` (same token and refresh, like `upgradeZone`).
 * A refusal resolves as `{ ok: false, code }`; only "offline" and an unreadable success throw.
 */
async function postBoarding(path: string, body: unknown): Promise<BoardingOutcome> {
  let res: Response;
  try {
    res = await apiFetch(path, { method: "POST", headers: { accept: "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError("You are offline. Check your connection and try again.", 0, true);
  }
  const data: unknown = await res.json().catch(() => null);
  const obj = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  if (!res.ok || obj.success === false) {
    const r = BoardingRefusalResponse.safeParse(obj);
    const v = r.success ? r.data : { code: null, message: null, error: null, distanceM: null, busNumber: null };
    const message = v.message || v.error || (res.status === 401 ? "Your session ended. Sign in again." : null);
    return { ok: false, code: v.code, message, distanceM: v.distanceM, busNumber: v.busNumber };
  }
  const ok = BoardedResponse.safeParse(obj);
  if (!ok.success) throw new ApiError("The server sent data this app version does not understand. Update the app.", res.status);
  return { ok: true, ...ok.data };
}

/**
 * "Mark me on the bus": foreground location permission, one High-accuracy fix, POST /api/students/gps-check-in
 * with { latitude, longitude, accuracyM, mocked, source: "app" } (see `gpsCheckInBody`). No permission, or no fix
 * (location switched off) → LOCATION_NEEDED without calling the server. The server decides everything else.
 */
export async function gpsCheckIn(): Promise<BoardingOutcome> {
  const perm = await Location.requestForegroundPermissionsAsync().catch(() => null);
  if (!perm?.granted) return refused("LOCATION_NEEDED", { canAskAgain: perm?.canAskAgain ?? true });
  let fix: Location.LocationObject;
  try {
    fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  } catch {
    return refused("LOCATION_NEEDED", { canAskAgain: true });
  }
  return postBoarding("/api/students/gps-check-in", gpsCheckInBody(fix));
}

function settleWithin<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(null);
      }
    );
  });
}

/**
 * Optional position for a QR check-in: only when location is already allowed, from the last known fix or a quick
 * one. A permission prompt or a slow fix would let the 2-second code expire before it reaches the server.
 */
// Door display scans are checked against the bus's live position (platform docs/STUDENT_TRUST.md), so the fix must be
// fresh (≤ 20 s) and carry its accuracy and the mock flag, like GPS check-in.
async function quickPosition(): Promise<{ latitude: number; longitude: number; accuracyM: number | null; mocked?: boolean } | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 20_000 });
    const fix = last ?? (await settleWithin(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 5_000));
    if (!fix) return null;
    const { latitude, longitude, accuracyM, mocked } = gpsCheckInBody(fix);
    return { latitude, longitude, accuracyM, ...(mocked ? { mocked } : {}) };
  } catch {
    return null;
  }
}

/**
 * Scanned check-in QR → POST /api/students/board-self-service { code, latitude?, longitude? }. Retired static codes
 * and codes that are not CampusFleet check-in QRs are refused on the phone (RETIRED_CODE / INVALID_CODE).
 */
export async function boardWithQr(raw: string): Promise<BoardingOutcome> {
  const qr = parseBusQr(raw);
  if (!qr.ok) return refused(qr.reason);
  const at = await quickPosition();
  return postBoarding("/api/students/board-self-service", { code: qr.code, ...(at ?? {}) });
}

/** Refusals that mean the shown boarding options are out of date. */
const STALE_OPTIONS = new Set(["NO_RIDE", "METHOD_DISABLED", "ESP32_OFF"]);

function afterBoarding(qc: QueryClient, r: BoardingOutcome | undefined) {
  if (r?.ok) {
    void qc.invalidateQueries({ queryKey: rideKeys.ride("student") });
    void qc.invalidateQueries({ queryKey: rideKeys.live("student") });
    void qc.invalidateQueries({ queryKey: studentKeys.passToken });
  }
  if (r?.ok || (r && r.code && STALE_OPTIONS.has(r.code))) void qc.invalidateQueries({ queryKey: studentKeys.boardingOptions });
}

export function useGpsCheckIn() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => gpsCheckIn(), onSettled: (r) => afterBoarding(qc, r) });
}

export function useBoardWithQr() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (raw: string) => boardWithQr(raw), onSettled: (r) => afterBoarding(qc, r) });
}

export function useOutgoingSeat(enabled: boolean) {
  return useQuery({
    queryKey: studentKeys.outgoingSeat,
    enabled,
    queryFn: () => api.get("/api/students/outgoing-seat", { schema: OutgoingSeatResponse }).then((d) => d.pending),
    meta: { persist: false },
  });
}

export function useAnswerOutgoingSeat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (confirm: boolean) => api.post("/api/students/outgoing-seat", { confirm }),
    onSuccess: () => {
      qc.setQueryData(studentKeys.outgoingSeat, null);
      void qc.invalidateQueries({ queryKey: rideKeys.ride("student") });
    },
  });
}

export function useLeaveEarly() {
  return useQuery({ queryKey: studentKeys.leaveEarly, queryFn: () => api.get("/api/students/early-departure", { schema: LeaveEarlySchema }) });
}

export function useLeaveEarlyActions() {
  const qc = useQueryClient();
  const done = (data: unknown) => {
    const parsed = LeaveEarlySchema.safeParse(data);
    if (parsed.success) qc.setQueryData(studentKeys.leaveEarly, parsed.data);
    void qc.invalidateQueries({ queryKey: studentKeys.leaveEarly });
    void qc.invalidateQueries({ queryKey: rideKeys.ride("student") });
  };
  const request = useMutation({ mutationFn: (b: { shiftId: string; reason: string }) => api.post("/api/students/early-departure", b), onSuccess: done });
  const withdraw = useMutation({ mutationFn: (requestId: string) => api.delete("/api/students/early-departure", { body: { requestId } }), onSuccess: done });
  return { request, withdraw };
}

export function useShiftPrefs() {
  return useQuery({ queryKey: studentKeys.shiftPrefs, queryFn: () => api.get("/api/students/shift-preferences", { schema: ShiftPrefsResponse }) });
}

export function useSaveShiftPrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { preferredIncomingShiftId: string | null; preferredOutgoingShiftId: string | null }) =>
      api.put<{ message?: string }>("/api/students/shift-preferences", b),
    onSuccess: () => void qc.invalidateQueries({ queryKey: studentKeys.shiftPrefs }),
  });
}

export function useSeatPrefs() {
  return useQuery({ queryKey: studentKeys.seatPrefs, queryFn: () => api.get("/api/students/seat-preferences", { schema: SeatPrefsResponse }).then((d) => d.preferences) });
}

export function useSaveSeatPrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { rowPreference: string; positionPreference: string }) => api.put<{ message?: string }>("/api/students/seat-preferences", b),
    onSuccess: () => void qc.invalidateQueries({ queryKey: studentKeys.seatPrefs }),
  });
}

export function useSeatPartners() {
  return useQuery({ queryKey: studentKeys.partners, queryFn: () => api.get("/api/students/seat-partner-requests", { schema: SeatPartnersResponse }) });
}

export function useSeatPartnerAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { action: "SEND_REQUEST" | "ACCEPT_REQUEST" | "DECLINE_REQUEST" | "CANCEL_REQUEST" | "UNLINK_PARTNER"; requestId?: string; receiverId?: string }) =>
      api.post<{ message?: string }>("/api/students/seat-partner-requests", b),
    onSettled: () => void qc.invalidateQueries({ queryKey: studentKeys.partners }),
  });
}

export function useHomeLocation() {
  return useQuery({ queryKey: studentKeys.home, queryFn: () => api.get("/api/students/home-location", { schema: HomeLocationResponse }) });
}

export function usePickupOptions(home: { latitude: number; longitude: number } | null, campusId: string | null) {
  return useQuery({
    queryKey: home ? studentKeys.pickup(home.latitude, home.longitude, campusId) : ["students", "pickup-options", "none"],
    enabled: Boolean(home),
    queryFn: () =>
      api.get("/api/students/pickup-options", {
        query: { lat: home!.latitude, lng: home!.longitude, campusId: campusId || undefined },
        schema: PickupOptionsResponse,
      }),
    staleTime: 5 * 60_000,
  });
}

export function useSaveHomeLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { latitude: number; longitude: number; address: string; stopId: string }) =>
      api.put<{ message?: string }>("/api/students/home-location", b),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: studentKeys.home });
      void qc.invalidateQueries({ queryKey: studentKeys.plan });
      void qc.invalidateQueries({ queryKey: studentKeys.me });
    },
  });
}

export function useUpgradeQuote(stopId: string | null) {
  return useQuery({
    queryKey: studentKeys.upgrade(stopId || ""),
    enabled: Boolean(stopId),
    queryFn: () => api.get("/api/students/home-location/upgrade", { query: { stopId: stopId! }, schema: UpgradeQuoteResponse }).then((d) => d.quote),
    meta: { persist: false },
  });
}

export function useConsent() {
  return useQuery({ queryKey: studentKeys.consent, queryFn: () => api.get("/api/biometrics/consent", { schema: ConsentStatus }) });
}

export function useCampuses() {
  return useQuery({ queryKey: studentKeys.campuses, queryFn: () => api.get("/api/students/onboarding", { schema: CampusesResponse }).then((d) => d.campuses) });
}

export function useAcademic() {
  return useQuery({ queryKey: studentKeys.academic, queryFn: () => api.get("/api/academic/cascade", { schema: AcademicResponse }), staleTime: 30 * 60_000 });
}

export async function geocode(address: string) {
  const d = await api.get("/api/geo/geocode", { query: { address }, schema: GeocodeResponse });
  const list = d.results?.length ? d.results : d.isFuzzy ? d.suggestions || [] : [];
  return { list: list.slice(0, 6), fuzzy: Boolean(d.isFuzzy && !d.results?.length) };
}

export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  try {
    const d = await api.get<{ address?: string }>("/api/geo/reverse-geocode", { query: { lat, lng } });
    return d.address || null;
  } catch {
    return null;
  }
}

/** Invalidate everything that depends on the student's access after a payment or plan change. */
export function useRefreshAccess() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: studentKeys.plan }),
      qc.invalidateQueries({ queryKey: studentKeys.wallet }),
      qc.invalidateQueries({ queryKey: studentKeys.me }),
      qc.invalidateQueries({ queryKey: studentKeys.payments }),
      qc.invalidateQueries({ queryKey: studentKeys.passQuote }),
      qc.invalidateQueries({ queryKey: rideKeys.ride("student") }),
    ]);
}

/**
 * POST /api/students/home-location/upgrade needs an Idempotency-Key header, which `api.*` cannot set yet, so this
 * one call goes through `apiFetch` (same token and refresh) and maps errors to ApiError like the client.
 */
export async function upgradeZone(body: { latitude: number; longitude: number; address: string; stopId: string }, idempotencyKey: string): Promise<{ message?: string }> {
  let res: Response;
  try {
    res = await apiFetch("/api/students/home-location/upgrade", {
      method: "POST",
      headers: { accept: "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("You are offline. Check your connection and try again.", 0, true);
  }
  const data: any = await res.json().catch(() => null);
  if (!res.ok || data?.success === false) throw new ApiError(String(data?.message || data?.error || "Could not upgrade zone."), res.status);
  return data ?? {};
}

// ─── Link RFID card (GET/POST/DELETE /api/students/rfid-link) ──────────────

/** Eligibility and the open claim. Polls every 2 s while `poll` (a claim is waiting). Errors hide the card. */
export function useRfidLinkStatus(poll: boolean) {
  return useQuery({
    queryKey: studentKeys.rfidLink,
    queryFn: () => api.get(RFID_LINK_URL, { schema: rfidLinkStatusSchema }),
    refetchInterval: poll ? RFID_LINK_POLL_MS : false,
    staleTime: 0,
    retry: false,
  });
}

/** POST: open a 2-minute claim on the student's bus. Never throws; a refusal comes back as its code. */
export async function startRfidLink(): Promise<{ ok: true; busNumber: string; expiresAt: string } | { ok: false; code: RfidLinkStartError }> {
  try {
    const r = await api.post(RFID_LINK_URL, undefined, { schema: rfidLinkStartSchema });
    return { ok: true, busNumber: r.busNumber, expiresAt: r.expiresAt };
  } catch (e) {
    return { ok: false, code: startErrorCode(e instanceof ApiError ? e.status : undefined) };
  }
}

/** DELETE: cancel the open claim. False when the server did not confirm. */
export async function cancelRfidLink(): Promise<boolean> {
  try {
    await api.delete(RFID_LINK_URL);
    return true;
  } catch {
    return false;
  }
}
