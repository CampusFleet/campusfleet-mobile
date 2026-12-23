/// <reference types="jest" />
jest.mock("../modules/cf-call", () => ({ receivedRingTags: () => new Set() }));
jest.mock("@/api/client", () => ({ api: { get: jest.fn() } }));
import { missedRings } from "@/lib/missed-calls";

const NOW = Date.parse("2026-12-24T10:00:00Z");
const r = (tag: string, minsAgo: number) => ({ tag, kind: "ROLL_CALL", at: new Date(NOW - minsAgo * 60_000).toISOString() });

describe("missed bus calls", () => {
  it("is a call that was sent and never reached this phone", () => {
    const sent = [r("rollcall-a", 10), r("rollcall-b", 20)];
    expect(missedRings(sent, new Set(["rollcall-a"]), 0, 0, NOW).map((x) => x.tag)).toEqual(["rollcall-b"]);
  });
  it("waits 2 minutes (push can be slow) and ignores calls before tracking started or dismissed ones", () => {
    expect(missedRings([r("rollcall-new", 1)], new Set(), 0, 0, NOW)).toEqual([]);
    expect(missedRings([r("rollcall-old", 60)], new Set(), NOW - 30 * 60_000, 0, NOW)).toEqual([]);
    expect(missedRings([r("rollcall-x", 60)], new Set(), 0, NOW - 10 * 60_000, NOW)).toEqual([]);
  });
});
