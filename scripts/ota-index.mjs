#!/usr/bin/env node
/**
 * Maintains the OTA index (GitHub Release "ota-index", asset index.json) read by platform /api/ota/manifest.
 *
 *   node scripts/ota-index.mjs add <index.json> <update.json>...      add new updates (newest first)
 *   node scripts/ota-index.mjs rollback <index.json> <app>            disable that app's newest update
 *
 * Index: { version: 1, updates: [ { id, app, platform, runtimeVersion, createdAt, releaseTag, manifest, signature,
 * disabled } ] }. Keeps the 15 newest updates per app. The server serves the newest enabled update matching the
 * app, platform and runtime version, and tells phones to drop a disabled update (rollBackToEmbedded) when no
 * enabled one is left for their runtime.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const [cmd, indexPath, ...rest] = process.argv.slice(2);
const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, "utf8")) : { version: 1, updates: [] };
index.updates ||= [];

if (cmd === "add") {
  for (const f of rest) index.updates.unshift({ ...JSON.parse(readFileSync(f, "utf8")), disabled: false });
} else if (cmd === "rollback") {
  const app = rest[0];
  const u = index.updates.find((x) => x.app === app && !x.disabled);
  if (!u) {
    console.error(`No enabled update for ${app}.`);
    process.exit(1);
  }
  u.disabled = true;
  u.disabledAt = new Date().toISOString();
  console.log(`Disabled ${u.id} (${app}, ${u.createdAt}).`);
} else {
  console.error("usage: ota-index.mjs add|rollback ...");
  process.exit(1);
}

index.updates.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
const perApp = {};
index.updates = index.updates.filter((u) => (perApp[u.app] = (perApp[u.app] || 0) + 1) <= 15);
index.updatedAt = new Date().toISOString();
writeFileSync(indexPath, JSON.stringify(index));
console.log(`index: ${index.updates.length} updates`);
