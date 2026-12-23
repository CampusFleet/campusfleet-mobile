/** Query keys and hooks for the developer error inbox (/api/developer/errors). */
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { api } from "@/api/client";
import { detailSchema, inboxSchema, type KindFilter, type StatusFilter } from "./schemas";

export const developerKeys = {
  all: ["developer", "errors"] as const,
  list: (status: StatusFilter, kind: KindFilter, q: string) => ["developer", "errors", "list", status, kind, q] as const,
  detail: (fp: string) => ["developer", "errors", "detail", fp] as const,
};

/** Error groups of the last 30 days (same window as the web inbox after its first load). */
export function useErrorInbox(status: StatusFilter, kind: KindFilter, q: string) {
  return useQuery({
    queryKey: developerKeys.list(status, kind, q),
    queryFn: () => api.get("/api/developer/errors", { query: { status, kind, days: 30, q: q || undefined }, schema: inboxSchema }),
    placeholderData: keepPreviousData,
  });
}

export function useErrorDetail(fp: string) {
  return useQuery({
    queryKey: developerKeys.detail(fp),
    queryFn: () => api.get("/api/developer/errors", { query: { fp }, schema: detailSchema }),
    enabled: Boolean(fp),
  });
}

export function useSetErrorStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { fingerprint: string; status: "open" | "fixed" | "ignored" }) => api.patch("/api/developer/errors", v),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.all }),
  });
}
