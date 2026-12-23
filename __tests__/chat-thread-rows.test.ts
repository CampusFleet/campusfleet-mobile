/// <reference types="jest" />
import { buildRows, dayLabel, istDay } from "@/features/shared/chat/thread-rows";

const msg = (id: string, createdAt: string, senderId: string, mine = false) =>
  ({ id, createdAt, senderId, mine, conversationId: "c", senderName: senderId, text: id }) as any;
const NOW = Date.parse("2026-12-23T12:00:00+05:30");

describe("chat thread rows", () => {
  it("labels days in India time", () => {
    expect(istDay("2026-12-22T20:00:00Z")).toBe("2026-12-23"); // 01:30 IST next day
    expect(dayLabel("2026-12-23", NOW)).toBe("Today");
    expect(dayLabel("2026-12-22", NOW)).toBe("Yesterday");
    expect(dayLabel("2026-12-01", NOW)).toMatch(/1 Dec 2026/);
  });
  it("is newest first with day separators and sender runs", () => {
    const rows = buildRows(
      [
        msg("a", "2026-12-22T10:00:00+05:30", "u1"),
        msg("b", "2026-12-23T10:00:00+05:30", "u1"),
        msg("c", "2026-12-23T10:02:00+05:30", "u1"),
        msg("d", "2026-12-23T10:30:00+05:30", "u1"),
        msg("e", "2026-12-23T10:31:00+05:30", "me", true),
      ],
      [],
      NOW
    );
    expect(rows.map((r) => (r.type === "msg" ? `${r.m.id}${r.first ? "*" : ""}` : r.type === "day" ? r.label : "p"))).toEqual([
      "e*", "d*", "c", "b*", "Today", "a*", "Yesterday",
    ]);
  });
  it("puts messages being sent at the bottom (first row), under Today", () => {
    const rows = buildRows([msg("a", "2026-12-20T10:00:00+05:30", "u1")], [{ key: "p1", text: "hi", failed: false }], NOW);
    expect(rows[0]).toMatchObject({ type: "pending", key: "p1" });
    expect(rows[1]).toMatchObject({ type: "day", label: "Today" });
  });
});
