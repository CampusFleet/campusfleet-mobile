/** Developer error inbox shapes (platform/src/lib/errors/inbox.ts, GET/PATCH /api/developer/errors). */
import { z } from "zod";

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
