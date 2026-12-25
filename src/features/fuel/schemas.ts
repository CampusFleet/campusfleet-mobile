/**
 * Fuel bill API shapes (contract in platform docs/FUEL_BILLS.md "API"). Checked at the trust boundary; optional
 * fields default to null so a missing value never shows as invented data.
 */
import { z } from "zod";

const id = z.union([z.number(), z.string()]);
const nnum = z.number().nullable().optional().transform((v) => v ?? null);
const nstr = z.string().nullable().optional().transform((v) => v ?? null);
const flags = z.array(z.string()).nullable().optional().transform((v) => v ?? []);

export const BillContextSchema = z.object({
  success: z.boolean().optional(),
  bus: z.object({
    id,
    busNumber: id,
    fuelType: nstr,
    tankCapacityL: nnum,
  }),
  odometerKm: nnum,
  listPricePerL: nnum,
  pumps: z
    .array(z.object({ id: z.string(), name: z.string(), latitude: z.number(), longitude: z.number(), radiusM: z.number().nullable().optional() }))
    .nullable()
    .optional()
    .transform((v) => v ?? []),
});
export type BillContext = z.infer<typeof BillContextSchema>;

export const SavedBillSchema = z.object({
  id: z.string(),
  busNumber: id,
  placeName: nstr,
  pumpName: nstr,
  distanceToBusM: nnum,
  pricePerL: nnum,
  kmSinceLast: nnum,
  kmplSinceLast: nnum,
  flags,
});
export type SavedBill = z.infer<typeof SavedBillSchema>;

export const BillSavedResponse = z.object({ success: z.literal(true).optional(), bill: SavedBillSchema });

export const BillRefusalResponse = z.object({
  code: nstr,
  message: nstr,
  error: nstr,
});

export const FuelBillItemSchema = z.object({
  id: z.string(),
  busNumber: id,
  at: z.string(),
  placeName: nstr,
  pumpName: nstr,
  latitude: nnum,
  longitude: nnum,
  distanceToBusM: nnum,
  litres: z.number(),
  amountRupees: z.number(),
  pricePerL: nnum,
  odometerKm: nnum,
  kmSinceLast: nnum,
  kmplSinceLast: nnum,
  flags,
  capturedBy: z
    .object({ name: z.string().nullable().optional(), role: z.string().nullable().optional() })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  reviewed: z.boolean().optional().default(false),
  sensorLitres: nnum,
});
export type FuelBillItem = z.infer<typeof FuelBillItemSchema>;

export const FuelBillsResponse = z.object({ items: z.array(FuelBillItemSchema).default([]) });
