/**
 * Terms and Conditions (web: src/lib/terms.ts). Versions are published by the super admin on the website;
 * GET /api/terms gives the version in force, GET/POST /api/terms/status asks and records acceptance.
 */
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { API_BASE_URL } from "@/lib/config";

export const TERMS_URL = `${API_BASE_URL}/terms`;
export const FACE_PRIVACY_URL = `${API_BASE_URL}/privacy/biometrics`;
export const termsUrl = (version: string) => `${TERMS_URL}?v=${encodeURIComponent(version)}`;

const Brief = z.object({ version: z.string(), summary: z.string(), effectiveAt: z.string() });
const PublicTerms = z.object({ current: Brief.nullable() });
const TermsStatusSchema = z.object({
  current: Brief.nullable(),
  upcoming: Brief.nullable(),
  mustAccept: z.boolean(),
  upcomingPending: z.boolean(),
  contactEmail: z.string().nullable(),
});
export type TermsStatus = z.infer<typeof TermsStatusSchema>;

const termsKeys = { current: ["terms", "current"] as const, status: ["terms", "status"] as const };

/** Version in force, sent with onboarding (the server rejects any other). */
export function useCurrentTermsVersion() {
  return useQuery({
    queryKey: termsKeys.current,
    queryFn: () => api.get("/api/terms", { schema: PublicTerms }).then((d) => d.current?.version ?? null),
    meta: { persist: false },
  });
}

export function useTermsStatus(enabled: boolean) {
  return useQuery({
    queryKey: termsKeys.status,
    enabled,
    queryFn: () => api.get("/api/terms/status", { schema: TermsStatusSchema }),
    staleTime: 10 * 60_000,
    meta: { persist: false },
  });
}

export function useAcceptTerms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (version: string) => api.post("/api/terms/status", { version }, { schema: TermsStatusSchema }),
    onSuccess: (d) => qc.setQueryData(termsKeys.status, d),
  });
}

export function formatTermsDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
}
