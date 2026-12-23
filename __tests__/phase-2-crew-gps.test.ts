/// <reference types="jest" />
import { arrivalAdvance, enqueueFix, fixFromLocation, pingBody, QUEUE_MAX, shouldSend, type GpsFix, type GpsSession } from "@/features/driver/gps-core";

const session: GpsSession = {
  tripId: "t1",
  busId: 7,
  busNumber: "12",
  driverName: "Dev",
  stops: [
    { stopId: "s1", name: "Gate", latitude: 12.9, longitude: 77.6 },
    { stopId: "s2", name: "Market", latitude: 12.91, longitude: 77.61 },
    { stopId: "s3", name: "Campus", latitude: 12.92, longitude: 77.62 },
  ],
  stopIndex: 0,
  lastAdvancedStopId: null,
};
const fix = (at: number, lat = 12.9, lng = 77.6): GpsFix => ({ latitude: lat, longitude: lng, speedKmh: 30, headingDeg: 90, accuracy: 8, at });

describe("driver GPS rules", () => {
  it("converts a location (m/s → km/h, no negative heading)", () => {
    const f = fixFromLocation({ coords: { latitude: 1, longitude: 2, speed: 10, heading: -1, accuracy: 4.6 }, timestamp: 1000 });
    expect(f).toEqual({ latitude: 1, longitude: 2, speedKmh: 36, headingDeg: 0, accuracy: 5, at: 1000 });
  });

  it("throttles to one ping per 5 s", () => {
    expect(shouldSend(0, 4_999)).toBe(false);
    expect(shouldSend(0, 5_000)).toBe(true);
  });

  it("queues offline fixes in order, thinned, capped and fresh", () => {
    const now = 20 * 60_000;
    let q: GpsFix[] = [];
    q = enqueueFix(q, fix(now - 16 * 60_000), now); // too old
    expect(q).toHaveLength(0);
    q = enqueueFix(q, fix(now - 10_000), now);
    q = enqueueFix(q, fix(now - 8_000), now); // same 5 s window: replaces
    q = enqueueFix(q, fix(now - 1_000), now);
    expect(q.map((f) => f.at)).toEqual([now - 8_000, now - 1_000]);
    let big: GpsFix[] = [];
    for (let i = 0; i < QUEUE_MAX + 20; i++) big = enqueueFix(big, fix(now - (QUEUE_MAX + 20 - i) * 6_000), now);
    expect(big).toHaveLength(QUEUE_MAX);
    expect(big[big.length - 1].at).toBe(now - 6_000);
  });

  it("builds the same ping body as the web console", () => {
    const b = pingBody({ ...session, stopIndex: 2 }, fix(Date.UTC(2026, 11, 1)));
    expect(b).toMatchObject({ busId: 7, busNumber: "12", tripId: "t1", driverName: "Dev", latitude: 12.9, speedKmh: 30, currentStopId: "s2", source: "driver_mobile_app" });
    expect(b.timestamp).toBe("2026-12-01T00:00:00.000Z");
  });

  it("moves on within 150 m of the next stop, once, never past the last", () => {
    expect(arrivalAdvance(session, fix(0, 12.9005, 77.6))).toBe(1); // ~55 m
    expect(arrivalAdvance(session, fix(0, 12.905, 77.6))).toBeNull(); // ~550 m
    expect(arrivalAdvance({ ...session, lastAdvancedStopId: "s1" }, fix(0))).toBeNull();
    expect(arrivalAdvance({ ...session, stopIndex: 2 }, fix(0, 12.92, 77.62))).toBeNull();
  });
});
