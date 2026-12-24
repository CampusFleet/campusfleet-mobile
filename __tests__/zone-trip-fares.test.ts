import { ZoneSchema } from "@/features/admin/schemas";
import { PlanSchema } from "@/features/student/schemas";
import {
  campusHasZoneFare,
  fareEachWayText,
  faresFormError,
  parseTripFareField,
  perTripFareRupeesSchema,
  perTripState,
  tripFareFieldFromPaise,
  zoneFareText,
  zoneNoFareText,
} from "@/lib/zone-fare";

describe("per-trip fare input (same rule as the server)", () => {
  it("accepts null and ₹0.01 to ₹10,000", () => {
    expect(perTripFareRupeesSchema.safeParse(null).success).toBe(true);
    expect(perTripFareRupeesSchema.safeParse(40).success).toBe(true);
    expect(perTripFareRupeesSchema.safeParse(10_000).success).toBe(true);
  });
  it("refuses 0, negative, too large and NaN", () => {
    for (const v of [0, -1, 10_000.5, Number.NaN, 0.001]) expect(perTripFareRupeesSchema.safeParse(v).success).toBe(false);
  });
  it("form text: empty = not set", () => {
    expect(parseTripFareField("")).toEqual({ ok: true, rupees: null });
    expect(parseTripFareField(" 40 ")).toEqual({ ok: true, rupees: 40 });
    expect(parseTripFareField("0").ok).toBe(false);
    expect(parseTripFareField("abc").ok).toBe(false);
    expect(tripFareFieldFromPaise(4050)).toBe("40.5");
    expect(tripFareFieldFromPaise(null)).toBe("");
  });
});

describe("labels", () => {
  it("admin: fare or Not set", () => {
    expect(zoneFareText(4000)).toBe("₹40");
    expect(zoneFareText(null)).toBe("Not set");
  });
  it("student: Fare each way ₹40 (Zone B)", () => {
    expect(fareEachWayText(4000, "Zone B")).toBe("₹40 (Zone B)");
    expect(fareEachWayText(4000, null)).toBe("₹40");
    expect(fareEachWayText(null, "Zone B")).toBeNull();
  });
  it("student: unavailable text names the zone", () => {
    expect(zoneNoFareText("Zone B")).toContain("not available for Zone B");
    expect(zoneNoFareText(null)).toContain("your zone");
  });
});

describe("perTripState", () => {
  it("open, zone without a fare, or campus off", () => {
    expect(perTripState({ perTripEnabled: true, campusPerTripEnabled: true })).toBe("OPEN");
    expect(perTripState({ perTripEnabled: false, campusPerTripEnabled: true })).toBe("ZONE_NO_FARE");
    expect(perTripState({ perTripEnabled: false, campusPerTripEnabled: false })).toBe("CAMPUS_OFF");
  });
  it("a server before Jan 2027 (no campusPerTripEnabled) still reads as before", () => {
    const p = PlanSchema.parse({ perTripEnabled: true, farePaise: 4000 });
    expect(p.campusPerTripEnabled).toBe(false);
    expect(perTripState(p)).toBe("OPEN");
  });
});

describe("Fares and plans form", () => {
  const withFare = [{ isActive: true, perTripFarePaise: 4000 }];
  it("needs one way to pay", () => expect(faresFormError({ sub: false, trip: false }, withFare)).toBe("Keep at least one way to pay on."));
  it("pay per trip needs an active zone with a fare", () => {
    expect(faresFormError({ sub: true, trip: true }, withFare)).toBeNull();
    expect(faresFormError({ sub: true, trip: true }, [])).toMatch(/per-trip fare/);
    expect(faresFormError({ sub: true, trip: true }, [{ isActive: false, perTripFarePaise: 4000 }])).toMatch(/per-trip fare/);
    expect(faresFormError({ sub: true, trip: false }, [])).toBeNull();
    expect(campusHasZoneFare([{ isActive: true, perTripFarePaise: null }])).toBe(false);
  });
});

describe("zone response", () => {
  it("reads perTripFarePaise, null or missing as not set", () => {
    const base = { id: "z1", code: "ZONE_B", name: "Zone B", semesterFee: 12000 };
    expect(ZoneSchema.parse({ ...base, perTripFarePaise: 4000 }).perTripFarePaise).toBe(4000);
    expect(ZoneSchema.parse({ ...base, perTripFarePaise: null }).perTripFarePaise).toBeNull();
    expect(ZoneSchema.parse(base).perTripFarePaise).toBeNull();
  });
});
