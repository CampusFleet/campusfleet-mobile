/**
 * Zod schemas for the student trust APIs (platform docs/STUDENT_TRUST.md "API"). Staff only: transport manager,
 * transport admin (super admin read). Students never get these screens or endpoints.
 */
import { z } from "zod";

export const TRUST_KINDS = ["RFID_REPEAT_TAP", "WRONG_BUS", "FAKE_GPS", "DOOR_CODE_FAR", "ID_MISMATCH", "FACE_SPOOF"] as const;
export type TrustKind = (typeof TRUST_KINDS)[number];

export const TRUST_LIMITS = { windowDays: { min: 7, max: 365 }, points: { min: 0, max: 100 }, threshold: { max: 100 } } as const;

export const DEFAULT_TRUST_SETTINGS: TrustSettings = {
  windowDays: 90,
  watchBelow: 80,
  contactBelow: 50,
  points: { RFID_REPEAT_TAP: 5, WRONG_BUS: 5, FAKE_GPS: 15, DOOR_CODE_FAR: 15, ID_MISMATCH: 20, FACE_SPOOF: 25 },
};

const int = z.number().int();
export const TrustSettingsSchema = z.object({
  windowDays: int,
  watchBelow: int,
  contactBelow: int,
  points: z.object({
    RFID_REPEAT_TAP: int,
    WRONG_BUS: int,
    FAKE_GPS: int,
    DOOR_CODE_FAR: int,
    ID_MISMATCH: int,
    FACE_SPOOF: int,
  }),
});
export type TrustSettings = z.infer<typeof TrustSettingsSchema>;

/** GET/PATCH /api/transport-admin/trust-settings: `TrustSettings` (a `{ settings }` wrapper is accepted too). */
export const TrustSettingsResponseSchema = z.union([TrustSettingsSchema, z.object({ settings: TrustSettingsSchema }).transform((r) => r.settings)]);

export const TrustBandSchema = z.enum(["good", "watch", "contact"]);
export type TrustBand = z.infer<typeof TrustBandSchema>;

const optText = z.string().nullish().transform((v) => v ?? null);
const optNumberText = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v == null || v === "" ? null : String(v)));

export const TrustStudentRowSchema = z.object({
  studentId: z.string(),
  fullName: optText,
  studentIdCode: optText,
  phone: optText,
  photoUrl: optText,
  busNumber: optNumberText,
  score: z.number(),
  band: TrustBandSchema,
  openCount: z.number().int().nonnegative().catch(0),
  lastIncidentAt: optText,
});
export type TrustStudentRow = z.infer<typeof TrustStudentRowSchema>;

export const TrustStudentsResponseSchema = z.object({ settings: TrustSettingsSchema, students: z.array(TrustStudentRowSchema) });
export type TrustStudentsResponse = z.infer<typeof TrustStudentsResponseSchema>;

export const ReviewStatusSchema = z.enum(["OPEN", "CHECKED", "EXCUSED", "CONFIRMED"]);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const TrustFlagSchema = z.object({
  id: z.string(),
  /** Kept as a string so a kind added on the server later still renders. */
  kind: z.string(),
  points: z.number(),
  createdAt: z.string(),
  busNumber: optNumberText,
  details: z.record(z.string(), z.unknown()).nullish().transform((v) => v ?? {}),
  reviewStatus: ReviewStatusSchema,
  reviewedBy: optText,
  reviewedAt: optText,
  note: optText,
});
export type TrustFlag = z.infer<typeof TrustFlagSchema>;

export const TrustStudentDetailSchema = z.object({ student: TrustStudentRowSchema, flags: z.array(TrustFlagSchema) });
export type TrustStudentDetail = z.infer<typeof TrustStudentDetailSchema>;

export const ReviewResponseSchema = z.object({ ok: z.literal(true), score: z.number(), band: TrustBandSchema });
export type ReviewResponse = z.infer<typeof ReviewResponseSchema>;
