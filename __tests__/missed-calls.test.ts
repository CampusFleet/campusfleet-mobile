/// <reference types="jest" />
jest.mock("../modules/cf-call", () => ({ receivedRings: () => [] }));
jest.mock("@/api/client", () => ({ api: { get: jest.fn() } }));
import { missedRings } from "@/lib/missed-calls";

const NOW = Date.parse("2026-12-24T10:00:00Z");
const got = (tag: string, minsAgo: number, background = true) => ({ tag, at: NOW - minsAgo * 60_000, background });
const r = (tag: string, minsAgo: number) => ({ tag, kind: "ROLL_CALL", at: new Date(NOW - minsAgo * 60_000).toISOString() });

describe("missed bus calls", () => {
  it("is a call that was sent and never reached this phone", () => {
    const sent = [r("rollcall-a", 10), r("rollcall-b", 20)];
    expect(missedRings(sent, [got("rollcall-a", 25)], 0, 0, NOW).map((x) => x.tag)).toEqual(["rollcall-b"]);
  });
  it("waits 2 minutes (push can be slow) and ignores calls before tracking started or dismissed ones", () => {
    expect(missedRings([r("rollcall-new", 1)], [], 0, 0, NOW)).toEqual([]);
    expect(missedRings([r("rollcall-old", 60)], [], NOW - 30 * 60_000, 0, NOW)).toEqual([]);
    expect(missedRings([r("rollcall-x", 60)], [], 0, NOW - 10 * 60_000, NOW)).toEqual([]);
  });
  it("does not count when a later ring reached this phone (it rings now; the miss had another cause)", () => {
    const sent = [r("rollcall-test-1", 5), r("rollcall-x", 30)];
    expect(missedRings(sent, [got("rollcall-test-1", 5)], 0, 0, NOW)).toEqual([]);
    expect(missedRings([r("rollcall-x", 30)], [got("busstop-y", 40)], 0, 0, NOW).map((x) => x.tag)).toEqual(["rollcall-x"]);
  });
  it("a later ring that arrived with the app open does not cancel a miss (it says nothing about sleep)", () => {
    const sent = [r("rollcall-open", 5), r("rollcall-x", 30)];
    expect(missedRings(sent, [got("rollcall-open", 5, false)], 0, 0, NOW).map((x) => x.tag)).toEqual(["rollcall-x"]);
  });
});
