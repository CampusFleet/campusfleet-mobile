/**
 * Student trust data hooks (platform docs/STUDENT_TRUST.md "API"). Loads on open and pull to refresh; no polling.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import {
  ReviewResponseSchema,
  TrustSettingsResponseSchema,
  TrustStudentDetailSchema,
  TrustStudentsResponseSchema,
  type TrustBand,
  type TrustSettings,
} from "./schemas";

export const trustKeys = {
  all: ["trust"] as const,
  students: (band: TrustBand | "all") => ["trust", "students", band] as const,
  student: (id: string) => ["trust", "student", id] as const,
  settings: () => ["trust", "settings"] as const,
};

export function useTrustStudents(band: TrustBand | "all" = "all") {
  return useQuery({
    queryKey: trustKeys.students(band),
    queryFn: () => api.get("/api/trust/students", { query: { band: band === "all" ? undefined : band }, schema: TrustStudentsResponseSchema }),
  });
}

export function useTrustStudent(studentId: string | null | undefined) {
  return useQuery({
    queryKey: trustKeys.student(studentId ?? ""),
    queryFn: () => api.get(`/api/trust/students/${encodeURIComponent(studentId!)}`, { schema: TrustStudentDetailSchema }),
    enabled: Boolean(studentId),
  });
}

export function useReviewFlag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { flagId: string; status: "EXCUSED" | "CONFIRMED"; note: string }) =>
      api.post(`/api/trust/flags/${encodeURIComponent(v.flagId)}/review`, { status: v.status, note: v.note.trim() }, { schema: ReviewResponseSchema }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: trustKeys.all }),
  });
}

export function useTrustSettings() {
  return useQuery({
    queryKey: trustKeys.settings(),
    queryFn: () => api.get("/api/transport-admin/trust-settings", { schema: TrustSettingsResponseSchema }),
  });
}

export function useSaveTrustSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: TrustSettings) => api.patch("/api/transport-admin/trust-settings", s, { schema: TrustSettingsResponseSchema }),
    onSuccess: (s) => {
      qc.setQueryData(trustKeys.settings(), s);
      // Bands of the list depend on the thresholds.
      void qc.invalidateQueries({ queryKey: ["trust", "students"] });
    },
  });
}
