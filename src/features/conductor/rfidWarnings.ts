/**
 * Conductor "Card already used on this trip" warnings (platform docs/STUDENT_TRUST.md, "API" and "Screens").
 * GET /api/conductor/rfid-warnings?busId= lists today's open RFID repeat taps of the bus; POST answers one with
 * { flagId, result: "match" | "mismatch" }. Never a score. Polls every 5 s while the manifest is focused.
 */
import { useIsFocused } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "@/api/client";
import { tapClock } from "@/lib/format";
import { crewKeys } from "@/features/crew/keys";

export const RFID_WARNINGS_POLL_MS = 5_000;

export const RfidWarningSchema = z.object({
  flagId: z.string(),
  studentId: z.string(),
  fullName: z.string().nullish().transform((v) => v ?? null),
  studentIdCode: z.string().nullish().transform((v) => v ?? null),
  photoUrl: z.string().nullish().transform((v) => v ?? null),
  seatNumber: z
    .union([z.string(), z.number()])
    .nullish()
    .transform((v) => (v == null || v === "" ? null : String(v))),
  firstTapAt: z.string().nullish().transform((v) => v ?? null),
  tapAt: z.string(),
  count: z.number().int().nonnegative().catch(1),
});
export type RfidWarning = z.infer<typeof RfidWarningSchema>;
export const RfidWarningsSchema = z.object({ warnings: z.array(RfidWarningSchema) });
export const RfidAnswerSchema = z.object({ ok: z.literal(true) });
export type RfidAnswer = "match" | "mismatch";

export const RFID_WARNING_COPY = {
  title: "Card already used on this trip",
  hint: "Check the student's ID card before they ride.",
  match: "ID card matches",
  mismatch: "Doesn't match",
  confirmTitle: "ID card does not match?",
  confirmBody: "This is noted against the student's record and the transport office may call them.",
  confirmYes: "Doesn't match",
  cancel: "Cancel",
  noName: "Name not set",
} as const;

/** "First tap 7:42 · Again 7:44" (IST). Without a first tap time: "Again 7:44". */
export function tapLine(w: Pick<RfidWarning, "firstTapAt" | "tapAt">): string {
  const again = `Again ${tapClock(w.tapAt)}`;
  const first = tapClock(w.firstTapAt);
  return first ? `First tap ${first} · ${again}` : again;
}

/** "BT22CSE014 · Seat 14" (or "Seat not given"). */
export function warningSubLine(w: Pick<RfidWarning, "studentIdCode" | "seatNumber">): string {
  return [w.studentIdCode, w.seatNumber ? `Seat ${w.seatNumber}` : "Seat not given"].filter(Boolean).join(" · ");
}

const key = (busId: number) => [...crewKeys.all, "rfid-warnings", busId] as const;

export function useRfidWarnings(busId: number | null | undefined) {
  const focused = useIsFocused();
  return useQuery({
    queryKey: key(busId ?? 0),
    queryFn: () => api.get("/api/conductor/rfid-warnings", { query: { busId: busId! }, schema: RfidWarningsSchema }).then((r) => r.warnings),
    enabled: busId != null,
    refetchInterval: focused ? RFID_WARNINGS_POLL_MS : false,
    // A 403 (not this bus today) will not change by retrying.
    retry: false,
  });
}

export function useAnswerRfidWarning(busId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { flagId: string; result: RfidAnswer }) => api.post("/api/conductor/rfid-warnings", v, { schema: RfidAnswerSchema }),
    onSuccess: (_r, v) => {
      qc.setQueryData<RfidWarning[]>(key(busId), (old) => old?.filter((w) => w.flagId !== v.flagId));
      void qc.invalidateQueries({ queryKey: key(busId) });
    },
  });
}
