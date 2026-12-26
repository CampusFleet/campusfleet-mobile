/**
 * Developer shapes: the error inbox (platform/src/lib/errors/inbox.ts, GET/PATCH /api/developer/errors) and the bus
 * devices (GET /api/developer/devices and the door display setup routes).
 */
import { z } from "zod";
import type { CheckResponse, ConfirmResponse, ProvisionResponse } from "@/core/bus-display/api-types";
import { busDisplayInfoSchema, firmwareReleaseSchema, readerInfoSchema } from "@/features/engineer/schemas";

export const errorGroupSchema = z.object({
  fingerprint: z.string(),
  kind: z.enum(["server", "client"]).catch("server"),
  message: z.string(),
  path: z.string().nullable(),
  firstSeen: z.string(),
  lastSeen: z.string(),
  count: z.number(),
  status: z.enum(["open", "fixed", "ignored"]).catch("open"),
  lastDeployment: z.string().nullable().optional(),
});
export type ErrorGroup = z.infer<typeof errorGroupSchema>;

export const errorEventSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  message: z.string(),
  stack: z.string().nullable(),
  method: z.string().nullable(),
  path: z.string().nullable(),
  query: z.string().nullable(),
  status: z.number().nullable(),
  requestId: z.string().nullable(),
  region: z.string().nullable(),
  deployment: z.string().nullable(),
  userId: z.string().nullable(),
  userName: z.string().nullable(),
  role: z.string().nullable(),
  campusId: z.string().nullable(),
  userAgent: z.string().nullable(),
  logs: z.array(z.string()).catch([]),
  extra: z.record(z.string(), z.unknown()).nullable(),
});
export type ErrorEvent = z.infer<typeof errorEventSchema>;

export const inboxSchema = z.object({
  ready: z.boolean(),
  groups: z.array(errorGroupSchema),
  roles: z.record(z.string(), z.array(z.string())),
});
export type Inbox = z.infer<typeof inboxSchema>;

export const detailSchema = z.object({
  group: errorGroupSchema,
  events: z.array(errorEventSchema),
  usersHit: z.number(),
});
export type ErrorDetail = z.infer<typeof detailSchema>;

/** Same check as the server and the web page (?fp=). */
export const FINGERPRINT_RE = /^[a-z]+-[0-9a-f]{8}$/;

export type StatusFilter = "open" | "fixed" | "ignored" | "all";
export type KindFilter = "all" | "server" | "client";

// ─── Bus devices (GET /api/developer/devices, setup routes /api/developer/devices/*) ───
// Contract: platform docs/DEVICE_SETUP_SPLIT.md. Row shapes are the engineer lists' (same schemas).

export const deviceBusRowSchema = z.object({
  busId: z.number(),
  busNumber: z.number(),
  registrationNo: z.string().nullable(),
  reader: readerInfoSchema.nullable(),
  display: busDisplayInfoSchema.nullable(),
});
export type DeviceBusRow = z.infer<typeof deviceBusRowSchema>;

const videoSchema = z.object({ url: z.string(), posterUrl: z.string().nullable(), durationSec: z.number() });

export const devicesResponseSchema = z.object({
  campuses: z.array(z.object({ id: z.string(), name: z.string() })),
  campusId: z.string().nullable(),
  buses: z.array(deviceBusRowSchema),
  // Only the reader release's version is shown here (readers are set up on the website).
  readerFirmware: z.object({ version: z.string() }).passthrough().nullable().optional().default(null),
  displayFirmware: firmwareReleaseSchema.nullable().optional().default(null),
  readerVideo: videoSchema.passthrough().nullable().optional().default(null),
  displayVideo: videoSchema.nullable().optional().default(null),
  ready: z.object({ readers: z.boolean(), displays: z.boolean() }),
  /** Not in the contract yet: days without a clock check before "Check the clock" (engineer list: 30). */
  checkAfterDays: z.number().optional().default(30),
});
export type DevicesResponse = z.infer<typeof devicesResponseSchema>;

export const provisionResponseSchema: z.ZodType<ProvisionResponse> = z.object({
  success: z.literal(true),
  provisionId: z.string(),
  envelope: z.string(),
  busNumber: z.number(),
  keyVersion: z.number(),
  serverTimeMs: z.number(),
});

export const confirmResponseSchema: z.ZodType<ConfirmResponse> = z.object({
  success: z.literal(true),
  display: busDisplayInfoSchema,
  busNumber: z.number(),
  replacedOldDisplay: z.boolean(),
});

/** A code that does not check out is HTTP 200 with `success: false` and the message to show. */
export const checkResponseSchema: z.ZodType<CheckResponse> = z.union([
  z.object({ success: z.literal(true), busNumber: z.number(), clockOffsetMs: z.number(), display: busDisplayInfoSchema }),
  z.object({
    success: z.literal(false),
    code: z.enum(["INVALID_CODE", "NO_DISPLAY", "WRONG_KEY", "CLOCK_OFF"]),
    message: z.string(),
    busNumber: z.number().optional(),
    clockOffsetMs: z.number().optional(),
  }),
]);
