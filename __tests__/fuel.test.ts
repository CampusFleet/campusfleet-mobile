/// <reference types="jest" />
/** Transport admin Fuel screen: response schemas, words, checks and the fuel-drop push link. */
jest.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: null }) }));
import { currentPrices, eventLine, fuelLine, kmplText, monthLabel, parseRupees, rupees, shiftMonth } from "@/features/transport-admin/lib/fuel";
import { fuelEventsResponseSchema, fuelPricesResponseSchema, fuelSummarySchema } from "@/features/transport-admin/schemas";
import { pushTargetUrl } from "@/lib/push-targets";
import { appHref } from "@/navigation/hrefs";

const event = {
  id: "0b6c7b7e-6c1f-4d55-9a57-1f0b2b3c4d5e",
  busId: 4,
  busNumber: 4,
  at: "2027-01-20T05:00:00.000Z",
  kind: "REFUEL",
  litres: 50.5,
  fuelBefore: 30,
  fuelAfter: 80.5,
  latitude: null,
  longitude: null,
  source: "LEVEL",
  billPaise: null,
  costPaise: 467125,
  costSource: "PRICE",
  hasReceipt: false,
  note: null,
  reviewedAt: null,
  reviewedByName: null,
};

describe("fuel schemas", () => {
  it("accepts the events reply and fills missing optional fields with null", () => {
    const { reviewedByName, note, ...partial } = event;
    const r = fuelEventsResponseSchema.parse({ success: true, canEdit: true, events: [partial] });
    expect(r.events[0]).toMatchObject({ id: event.id, kind: "REFUEL", note: null, reviewedByName: null });
    expect(reviewedByName).toBeNull();
    expect(note).toBeNull();
  });
  it("rejects an event without a kind or id (update the app instead of half data)", () => {
    expect(fuelEventsResponseSchema.safeParse({ events: [{ ...event, kind: "SPILL" }] }).success).toBe(false);
    expect(fuelEventsResponseSchema.safeParse({ events: [{ ...event, id: undefined }] }).success).toBe(false);
  });
  it("summary: empty month with a bus without a sensor", () => {
    const s = fuelSummarySchema.parse({
      month: "2027-01",
      today: "2027-01-20",
      canEdit: true,
      overview: { costPaise: null, forecastPaise: null, forecastNote: "Not enough data yet", avgKmpl: null, km: null, litres: null, anomalyCount: 0, unreviewedEvents: 0 },
      buses: [{ id: 1, busNumber: 4, registrationNo: "UK04", sensor: false, level: null }],
    });
    expect(s.buses[0]).toMatchObject({ sensor: false, level: null, kmpl: null, costPaise: null });
    expect(s.byRoute).toEqual([]);
    expect(s.overview.daysWithoutPrice).toBe(0);
  });
  it("prices reply", () => {
    const p = fuelPricesResponseSchema.parse({ canEdit: false, campuses: [{ id: "A", name: "Bhimtal" }], prices: [{ id: "p1", campusId: "A", fuelType: "DIESEL", pricePaisePerL: 9250, effectiveFrom: "2027-01-15" }], today: "2027-01-20" });
    expect(p.prices[0].setByName).toBeNull();
  });
});

describe("fuel words and checks", () => {
  it("never shows a made-up value", () => {
    expect(fuelLine(null)).toBe("Fuel: No fuel sensor fitted");
    expect(fuelLine({ fuelL: 104.44, odometerKm: 161446.2 })).toBe("Fuel: 104.4 L · odometer 1,61,446 km");
    expect(kmplText(null)).toBe("No km/L yet");
    expect(rupees(null)).toBeNull();
    expect(rupees(467125)).toBe("₹4,671.25");
    expect(eventLine({ ...event, kind: "REFUEL" } as any)).toBe("50.5 L · 30.0 → 80.5 L · ₹4,671.25 (from price)");
    expect(eventLine({ ...event, kind: "REFUEL", costPaise: null, costSource: null } as any)).toContain("Price not set");
    expect(eventLine({ ...event, kind: "DROP", litres: null, fuelBefore: null } as any)).toBe("Amount not known");
  });
  it("bill and price entry", () => {
    expect(parseRupees("")).toBeNull();
    expect(parseRupees("4,700")).toBe(4700);
    expect(parseRupees("92.50")).toBe(92.5);
    expect(parseRupees("92.505")).toBeUndefined();
    expect(parseRupees("0")).toBeUndefined();
    expect(parseRupees("abc")).toBeUndefined();
  });
  it("price in force per campus and fuel type", () => {
    const list = [
      { id: "1", campusId: "A", fuelType: "DIESEL", effectiveFrom: "2027-01-01" },
      { id: "2", campusId: "A", fuelType: "DIESEL", effectiveFrom: "2027-01-15" },
      { id: "3", campusId: "A", fuelType: "DIESEL", effectiveFrom: "2027-02-01" },
      { id: "4", campusId: "A", fuelType: "CNG", effectiveFrom: "2027-01-01" },
    ];
    expect(currentPrices(list, "2027-01-20").map((p) => p.id).sort()).toEqual(["2", "4"]);
  });
  it("months", () => {
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(monthLabel("2027-01")).toMatch(/January.*2027/);
  });
});

describe("fuel-drop push", () => {
  it("opens the event on the Fuel screen", () => {
    const url = "/transport-admin/fuel?tab=events&event=abc";
    expect(pushTargetUrl({ kind: "FUEL_DROP", eventId: "abc", url })).toBe(url);
    expect(pushTargetUrl({ kind: "FUEL_DROP", eventId: "abc", url: "/" })).toBe(url);
    expect(appHref(url, "transport_admin")).toBe(url);
    expect(appHref(url, "transport_manager")).toBe("/transport-manager");
  });
  it("other pushes keep their url", () => {
    expect(pushTargetUrl({ url: "/portal/qr" })).toBe("/portal/qr");
    expect(pushTargetUrl({ url: "/" })).toBe("/");
    expect(pushTargetUrl({})).toBeNull();
    expect(pushTargetUrl(undefined)).toBeNull();
  });
});
