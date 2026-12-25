/**
 * Response checks at the trust boundary for the shapes the transport admin screens depend on. Loose objects:
 * extra fields are kept, missing required fields fail with "update the app" instead of half-rendered data.
 */
import { z } from "zod";

const busSchema = z.looseObject({ id: z.number(), busNumber: z.number(), capacity: z.number() });
const routeSchema = z.looseObject({ id: z.string(), name: z.string(), stops: z.array(z.looseObject({ stopId: z.string() })) });
const stopSchema = z.looseObject({ id: z.string(), name: z.string(), latitude: z.number(), longitude: z.number() });
const campusSchema = z.looseObject({ id: z.string(), name: z.string() });

export const clientStateSchema = z.looseObject({
  data: z.looseObject({
    campuses: z.array(campusSchema),
    stops: z.array(stopSchema),
    routes: z.array(routeSchema),
    shifts: z.array(z.looseObject({ id: z.string(), name: z.string() })),
    transitZones: z.array(z.looseObject({ code: z.string() })),
    buses: z.array(busSchema),
    students: z.array(z.looseObject({ id: z.string() })),
    staff: z.array(z.looseObject({ id: z.string() })),
    users: z.array(z.looseObject({ id: z.string() })),
    trips: z.array(z.looseObject({ id: z.string() })),
    bookings: z.array(z.looseObject({ id: z.string() })),
  }),
});

export const shiftsResponseSchema = z.looseObject({
  shifts: z.array(
    z.looseObject({
      id: z.string(),
      name: z.string(),
      startTime: z.string(),
      endTime: z.string(),
      bookingCutoffMins: z.number(),
      direction: z.string(),
    })
  ),
});

/** GET /api/transport-admin/shifts/cutoff-advice?campusId= (rule in lib/cutoff.ts). */
export const cutoffAdviceSchema = z.looseObject({
  recommendedMinutes: z.number(),
  longestDriveMin: z.number(),
});
export const fleetPlanSchema = z.looseObject({
  ready: z.boolean(),
  buses: z.array(z.looseObject({ id: z.number(), number: z.number() })),
  staff: z.array(z.looseObject({ id: z.string(), name: z.string(), role: z.string() })),
  routes: z.array(z.looseObject({ id: z.string(), name: z.string(), riders: z.number() })),
});
// ── Fuel (web /transport-admin/fuel; platform src/lib/fuel/server.ts) ─────────
const nnum = z.number().nullable().catch(null);
const nstr = z.string().nullable().catch(null);
export const fuelEventSchema = z.looseObject({
  id: z.string(),
  busId: z.number(),
  busNumber: nnum,
  at: z.string(),
  kind: z.enum(["REFUEL", "DROP"]),
  litres: nnum,
  fuelBefore: nnum,
  fuelAfter: nnum,
  latitude: nnum,
  longitude: nnum,
  source: z.enum(["ALARM", "LEVEL"]).catch("LEVEL"),
  billPaise: nnum,
  costPaise: nnum,
  costSource: z.enum(["BILL", "PRICE"]).nullable().catch(null),
  hasReceipt: z.boolean().catch(false),
  note: nstr,
  reviewedAt: nstr,
  reviewedByName: nstr,
});
export type FuelEvent = z.infer<typeof fuelEventSchema>;
export const fuelEventsResponseSchema = z.looseObject({ canEdit: z.boolean().catch(false), events: z.array(fuelEventSchema) });
export const fuelPriceSchema = z.looseObject({
  id: z.string(),
  campusId: z.string(),
  fuelType: z.string(),
  pricePaisePerL: z.number(),
  effectiveFrom: z.string(),
  setByName: nstr,
});
export type FuelPrice = z.infer<typeof fuelPriceSchema>;
export const fuelPricesResponseSchema = z.looseObject({
  canEdit: z.boolean().catch(false),
  campuses: z.array(z.looseObject({ id: z.string(), name: z.string() })),
  prices: z.array(fuelPriceSchema),
  today: z.string(),
});
export type FuelPricesResponse = z.infer<typeof fuelPricesResponseSchema>;
export const fuelBusSchema = z.looseObject({
  id: z.number(),
  busNumber: z.number(),
  registrationNo: z.string().catch(""),
  fuelType: nstr,
  expectedKmpl: nnum,
  sensor: z.boolean().catch(false),
  level: z.object({ at: z.string(), fuelL: z.number() }).nullable().catch(null),
  odometerKm: nnum,
  km: nnum,
  kmEstimated: z.boolean().catch(false),
  litres: nnum,
  kmpl: nnum,
  costPaise: nnum,
  anomalyDays: z.number().catch(0),
  lastAnomaly: nstr,
});
export type FuelBus = z.infer<typeof fuelBusSchema>;
const splitRow = z.looseObject({ name: z.string(), costPaise: z.number() });
export const fuelSummarySchema = z.looseObject({
  month: z.string(),
  today: z.string(),
  canEdit: z.boolean().catch(false),
  overview: z.looseObject({
    costPaise: nnum,
    daysWithoutPrice: z.number().catch(0),
    refuelSpendPaise: nnum,
    refuelsWithoutPrice: z.number().catch(0),
    forecastPaise: nnum,
    forecastNote: nstr,
    avgKmpl: nnum,
    km: nnum,
    kmEstimated: z.boolean().catch(false),
    litres: nnum,
    anomalyCount: z.number().catch(0),
    unreviewedEvents: z.number().catch(0),
    rides: nnum,
    costPerRidePaise: nnum,
  }),
  buses: z.array(fuelBusSchema),
  byRoute: z.array(splitRow).catch([]),
  byZone: z.array(splitRow).catch([]),
});
export type FuelSummary = z.infer<typeof fuelSummarySchema>;
