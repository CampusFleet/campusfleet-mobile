#!/usr/bin/env node
/**
 * Copies pure TypeScript shared with the web platform into src/core/ so the app and the website use the same
 * rules (roles, portals). Run after the web changes them:
 *
 *   node scripts/sync-core.mjs            # web repo at ../platform (CampusFleet/platform)
 *   CAMPUSFLEET_WEB=/path/to/web node scripts/sync-core.mjs
 *
 * Only files with no Node, DOM or Next.js imports may be listed here.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const web = resolve(process.env.CAMPUSFLEET_WEB || join(root, "..", "platform"));
const FILES = [
  ["src/lib/security/roles.ts", "src/core/roles.ts"],
  ["src/lib/database.types.ts", "src/core/database.types.ts"],
  // Door display setup (protocol, serial link, esptool-js flasher, setup flow, wiring, API types).
  ...["bytes", "protocol", "serial", "link", "flasher", "setup-flow", "api-types", "wiring"].map((f) => [
    `src/lib/bus-display/shared/${f}.ts`,
    `src/core/bus-display/${f}.ts`,
  ]),
  ["src/lib/bus-display/shared/esptool-js.d.ts", "src/core/bus-display/esptool-js.d.ts"],
];

if (!existsSync(join(web, "package.json"))) {
  console.error(`Web repo not found at ${web}. Set CAMPUSFLEET_WEB.`);
  process.exit(1);
}
for (const [from, to] of FILES) {
  const src = readFileSync(join(web, from), "utf8");
  if (/from\s+["'](next|node:|fs|path)/.test(src)) {
    console.error(`${from} imports Node or Next.js; it cannot be shared.`);
    process.exit(1);
  }
  const header = `// Synced from platform/${from} by scripts/sync-core.mjs. Do not edit here; edit the web file and re-run.\n`;
  mkdirSync(dirname(join(root, to)), { recursive: true });
  writeFileSync(join(root, to), header + src);
  console.log(`synced ${from} -> ${to}`);
}
