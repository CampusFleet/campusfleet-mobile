// Lists string-literal `subtitle` / `description` props longer than 90 characters in src/**/*.tsx.
// Used by __tests__/short-descriptions.test.ts (`--json`). Run `node scripts/short-descriptions.mjs` to print the
// current offenders in ALLOW_LIST format.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

export const MAX_CHARS = 90;
/** Components whose `description` must stay visible (empty states explain why a list is empty). */
export const EXEMPT_TAGS = new Set(["EmptyState"]);

// subtitle="…" | description='…' | subtitle={"…"} | description={`…`} (no ${} interpolation)
const PROP = /\b(subtitle|description)=(?:"([^"]*)"|'([^']*)'|\{\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`$]*)`)\s*\})/g;

function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (p.endsWith(".tsx")) out.push(p);
  }
  return out;
}

/** Name of the JSX element the prop belongs to (skips nested JSX inside `{…}` attribute values). */
function enclosingTag(src, index) {
  let depth = 0;
  for (let i = index - 1; i >= 0; i--) {
    const c = src[i];
    if (c === "}") depth++;
    else if (c === "{") depth = Math.max(0, depth - 1);
    else if (c === "<" && depth === 0) {
      const m = /^<([A-Za-z][\w.]*)/.exec(src.slice(i, i + 64));
      if (m) return m[1];
    }
  }
  return null;
}

/** [{ file: "src/…", line, prop, length, tag }] sorted by file and line. */
export function findLongDescriptions(root) {
  const hits = [];
  for (const abs of files(join(root, "src"))) {
    const src = readFileSync(abs, "utf8");
    const file = relative(root, abs).split(sep).join("/");
    for (const m of src.matchAll(PROP)) {
      const text = m[2] ?? m[3] ?? m[4] ?? m[5] ?? m[6] ?? "";
      if (text.length <= MAX_CHARS) continue;
      const tag = enclosingTag(src, m.index);
      if (tag && EXEMPT_TAGS.has(tag)) continue;
      const line = src.slice(0, m.index).split("\n").length;
      hits.push({ file, line, prop: m[1], length: text.length, tag });
    }
  }
  return hits.sort((a, b) => (a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const hits = findLongDescriptions(process.cwd());
  if (process.argv.includes("--json")) {
    process.stdout.write(JSON.stringify(hits));
    process.exit(0);
  }
  const counts = new Map();
  for (const h of hits) counts.set(h.file, (counts.get(h.file) ?? 0) + 1);
  for (const [file, n] of counts) console.log(`  ["${file}", ${n}],`);
  console.error(`${hits.length} props in ${counts.size} files`);
}
