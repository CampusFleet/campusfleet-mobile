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

export const fleetPlanSchema = z.looseObject({
  ready: z.boolean(),
  buses: z.array(z.looseObject({ id: z.number(), number: z.number() })),
  staff: z.array(z.looseObject({ id: z.string(), name: z.string(), role: z.string() })),
  routes: z.array(z.looseObject({ id: z.string(), name: z.string(), riders: z.number() })),
});
