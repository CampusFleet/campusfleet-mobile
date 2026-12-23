/**
 * Student queries and mutations. Everything is the signed-in student's own record (session token); no
 * student id is ever sent. Mutations invalidate what they change.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "@/api/client";
import { apiFetch } from "@/lib/auth";
import { rideKeys } from "@/features/shared/commute/api";
import {
  AcademicResponse,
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

export function useWithdrawConsent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<{ templatesDeleted?: number; evidenceDeleted?: number }>("/api/biometrics/consent"),
    onSuccess: () => void qc.invalidateQueries({ queryKey: studentKeys.consent }),
  });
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
