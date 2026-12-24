/**
 * Guard: visible subtitles/descriptions stay at most one short line (≤ 90 characters). Longer explanations go
 * behind an ⓘ (`info={{ text }}` on CardHeader / Toggle / ToggleRow / SwitchRow / SectionHead / Title, or
 * `InfoTip`). Scans string-literal `subtitle="…"` / `description="…"` (and `{"…"}` forms) in src/**\/*.tsx.
 * `EmptyState` descriptions are exempt: empty-state text is never hidden. Scanner: scripts/short-descriptions.mjs.
 *
 * ALLOW_LIST = offenders when the guard was added (file → number of long props). Shorten them and lower or
 * remove the entry; the test also fails when an entry is larger than needed. Regenerate the list with
 * `node scripts/short-descriptions.mjs`.
 */
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const ALLOW_LIST: Record<string, number> = {
  "src/features/engineer/TransitSettingsScreen.tsx": 1,
  "src/features/shared/AccountScreen.tsx": 1,
  "src/features/student/SettingsSections.tsx": 1,
  "src/features/transport-admin/components/BusCamerasSheet.tsx": 1,
  "src/features/transport-admin/screens/BillingScreen.tsx": 1,
  "src/features/transport-admin/screens/LocationsScreen.tsx": 1,
};

interface Hit {
  file: string;
  line: number;
  prop: string;
  length: number;
  tag: string | null;
}

const root = join(__dirname, "..");
const hits: Hit[] = JSON.parse(
  execFileSync(process.execPath, [join(root, "scripts/short-descriptions.mjs"), "--json"], { cwd: root, encoding: "utf8" }),
);

const byFile = new Map<string, Hit[]>();
for (const h of hits) byFile.set(h.file, [...(byFile.get(h.file) ?? []), h]);

describe("short subtitles and descriptions (≤ 90 chars)", () => {
  it("reports only long props and never EmptyState text", () => {
    for (const h of hits) {
      expect(h.length).toBeGreaterThan(90);
      expect(h.tag).not.toBe("EmptyState");
    }
  });

  it("has no new long subtitle/description props", () => {
    const over = [...byFile].filter(([file, list]) => list.length > (ALLOW_LIST[file] ?? 0));
    const message = over
      .flatMap(([, list]) => list.map((h) => `${h.file}:${h.line} <${h.tag ?? "?"} ${h.prop}> ${h.length} chars`))
      .join("\n");
    expect(message).toBe("");
  });

  it("allow list is not larger than needed", () => {
    const stale = Object.entries(ALLOW_LIST)
      .filter(([file, n]) => (byFile.get(file)?.length ?? 0) < n)
      .map(([file, n]) => `${file}: allowed ${n}, found ${byFile.get(file)?.length ?? 0} (lower or remove the entry)`);
    expect(stale.join("\n")).toBe("");
  });
});
