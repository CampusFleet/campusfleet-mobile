/**
 * Teacher queries and mutations (web: /api/teacher/*). The server finds the teacher's classes from the session;
 * no teacher id is sent (the web's ?teacherId= on today-arrivals is not used).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "@/api/client";

const nstr = z.string().nullish().transform((v) => v ?? null);

export const ScheduleResponse = z.object({
  classes: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().default("Class"),
        course: z.string().default(""),
        semester: z.union([z.string(), z.number()]).nullish().transform((v) => (v == null ? "" : String(v))),
        section: z.string().nullish().transform((v) => v ?? ""),
        isPrimary: z.boolean().default(false),
        studentCount: z.number().default(0),
        activeCommuters: z.number().default(0),
      })
    )
    .default([]),
  shifts: z
    .array(z.object({ id: z.string(), name: z.string(), type: z.string().nullish(), start_time: nstr, end_time: nstr, direction: nstr }))
    .default([]),
  schedules: z
    .array(
      z.object({
        class_id: z.string(),
        day_of_week: z.string(),
        incoming_shift_id: nstr,
        outgoing_shift_id: nstr,
        is_today_off: z.boolean().nullish().transform((v) => Boolean(v)),
        notes: nstr,
      })
    )
    .default([]),
});
export type ScheduleData = z.infer<typeof ScheduleResponse>;
export type TeacherClass = ScheduleData["classes"][number];
export type Shift = ScheduleData["shifts"][number];

export const ArrivalsResponse = z.object({
  arrivals: z
    .array(
      z.object({
        id: z.string(),
        studentId: z.string(),
        studentName: z.string().nullish().transform((v) => v || "Name not set"),
        classId: nstr,
        className: nstr,
        busName: nstr,
        boardingTime: nstr,
        status: z.string(),
      })
    )
    .default([]),
  stats: z.object({ totalBoarded: z.number().default(0), totalEnrolled: z.number().default(0), pending: z.number().default(0) }).default({ totalBoarded: 0, totalEnrolled: 0, pending: 0 }),
});
export type Arrival = z.infer<typeof ArrivalsResponse>["arrivals"][number];

export const GatePassesResponse = z.object({
  requests: z
    .array(
      z.object({
        id: z.string(),
        studentName: nstr,
        studentPhoto: nstr,
        studentPhone: nstr,
        classId: nstr,
        className: nstr,
        shiftName: nstr,
        departs: nstr,
        busNumber: z.number().nullish().transform((v) => v ?? null),
        requestDate: nstr,
        reason: z.string().default(""),
        status: z.enum(["PENDING", "APPROVED", "REJECTED", "WITHDRAWN", "EXPIRED"]),
        teacherRemarks: nstr,
        createdAt: nstr,
      })
    )
    .default([]),
});
export type GatePass = z.infer<typeof GatePassesResponse>["requests"][number];

export const RideSettingsResponse = z.object({
  ready: z.boolean().default(true),
  settings: z
    .object({
      routeId: nstr,
      stopId: nstr,
      incomingShiftId: nstr,
      outgoingShiftId: nstr,
      days: z.array(z.string()).default([]),
      isActive: z.boolean().default(true),
    })
    .nullish()
    .transform((v) => v ?? null),
  routes: z.array(z.object({ id: z.string(), name: z.string(), stops: z.array(z.object({ id: z.string(), name: z.string() })).default([]) })).default([]),
  incomingShifts: z.array(z.object({ id: z.string(), name: z.string(), startTime: nstr })).default([]),
  outgoingShifts: z.array(z.object({ id: z.string(), name: z.string(), startTime: nstr })).default([]),
});
export type RideSettings = z.infer<typeof RideSettingsResponse>;

export const teacherKeys = {
  schedule: ["teacher", "schedule-shift"] as const,
  arrivals: ["teacher", "today-arrivals"] as const,
  gatePasses: ["teacher", "gate-passes"] as const,
  rideSettings: ["teacher", "ride-settings"] as const,
};

export function useTeacherSchedule() {
  return useQuery({ queryKey: teacherKeys.schedule, queryFn: () => api.get("/api/teacher/schedule-shift", { schema: ScheduleResponse }) });
}

export function useSaveSchedule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: {
      classIds: string[];
      schedules: { day_of_week: string; incoming_shift_id: string | null; outgoing_shift_id: string | null; is_today_off: boolean; notes: string | null }[];
    }) => api.post<{ message?: string }>("/api/teacher/schedule-shift", b),
    onSuccess: () => void qc.invalidateQueries({ queryKey: teacherKeys.schedule }),
  });
}

export function useArrivals() {
  return useQuery({
    queryKey: teacherKeys.arrivals,
    queryFn: () => api.get("/api/teacher/today-arrivals", { schema: ArrivalsResponse }),
    refetchInterval: 120_000,
  });
}

export function useGatePasses() {
  return useQuery({
    queryKey: teacherKeys.gatePasses,
    queryFn: () => api.get("/api/teacher/early-departures", { schema: GatePassesResponse }).then((d) => d.requests),
    refetchInterval: 60_000,
  });
}

export function useDecideGatePass() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { requestId: string; status: "APPROVED" | "REJECTED"; remarks: string }) => api.patch<{ status: string }>("/api/teacher/early-departures", b),
    onSuccess: () => void qc.invalidateQueries({ queryKey: teacherKeys.gatePasses }),
  });
}

export function useRideSettings() {
  return useQuery({ queryKey: teacherKeys.rideSettings, queryFn: () => api.get("/api/teacher/ride-settings", { schema: RideSettingsResponse }) });
}

export function useSaveRideSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { routeId: string; stopId: string; incomingShiftId: string | null; outgoingShiftId: string | null; days: string[]; isActive: boolean }) =>
      api.put<{ message?: string }>("/api/teacher/ride-settings", b),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: teacherKeys.rideSettings });
      void qc.invalidateQueries({ queryKey: ["ride", "teacher"] });
    },
  });
}

/** today-arrivals can label an unknown bus "Trip ab12cd" (a trip id fragment): never show that to a teacher. */
export function safeBusLabel(label: string | null | undefined): string | null {
  if (!label || label === "—") return null;
  if (/^trip\b/i.test(label.trim())) return "Bus not recorded";
  return label;
}
