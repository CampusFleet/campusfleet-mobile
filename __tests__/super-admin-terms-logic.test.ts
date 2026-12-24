/// <reference types="jest" />
import { draftError, earliestEffectiveDay, effectiveAtFor, fromDraft, pickVersions, toDraft } from "@/features/super-admin/terms/logic";

const NOW = new Date("2027-02-01T06:00:00Z");
const v = (version: string, effectiveAt: string, cancelledAt: string | null = null) => ({ version, effectiveAt, cancelledAt });

describe("super admin terms editor", () => {
  it("picks the version in force and the scheduled one, ignoring cancelled", () => {
    const { current, upcoming } = pickVersions([v("A", "2026-12-01T00:00:00Z"), v("B", "2027-01-10T00:00:00Z"), v("C", "2027-03-01T00:00:00Z", "2027-01-20T00:00:00Z")], NOW);
    expect(current?.version).toBe("B");
    expect(upcoming).toBeNull();
  });
  it("round-trips sections through the one-point-per-line editor", () => {
    const sections = [{ title: "Fees", points: ["One.", "Two."] }];
    expect(fromDraft(toDraft(sections))).toEqual(sections);
    expect(fromDraft([{ title: " Fees ", points: "One.\n\n  Two.  \n" }, { title: "", points: "" }])).toEqual(sections);
  });
  it("needs 7 days' notice, a summary and complete sections", () => {
    const ok = [{ title: "Fees", points: "New rule." }];
    expect(earliestEffectiveDay(NOW)).toBe("2027-02-08");
    expect(draftError("2027-02-07", "Fees section rewritten.", ok, NOW)).toMatch(/7 days/);
    expect(draftError("2027-02-08", "short", ok, NOW)).toMatch(/Describe what changed/);
    expect(draftError("2027-02-08", "Fees section rewritten.", [{ title: "Fees", points: "" }], NOW)).toMatch(/Every section/);
    expect(draftError("2027-02-08", "Fees section rewritten.", ok, NOW)).toBeNull();
    expect(effectiveAtFor("2027-02-08")).toBe("2027-02-08T00:00:00+05:30");
  });
});
