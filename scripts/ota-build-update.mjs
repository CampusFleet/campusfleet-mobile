#!/usr/bin/env node
/**
 * Builds one OTA update (Expo Updates protocol v1) from `npx expo export --platform android --output-dir dist`.
 *
 *   node scripts/ota-build-update.mjs <app> <runtimeVersion> <releaseTag> <distDir> <outDir>
 *
 * Writes to <outDir>:
 *   files/<key>          every asset and the JS bundle, named by key (uploaded to GitHub Release <releaseTag>)
 *   update.json          { id, app, platform, runtimeVersion, createdAt, manifest (exact string), signature? }
 * Asset URLs point at https://github.com/CampusFleet/campusfleet-mobile/releases/download/<releaseTag>/<key>.
 * When OTA_SIGNING_KEY (PEM) is set, the manifest string is signed (RSA SHA-256), matching
 * updates.codeSigningMetadata { keyid: "main", alg: "rsa-v1_5-sha256" } in app.config.ts.
 * `extra.expoClient` carries the public app config so Constants.expoConfig works inside the update.
 */
import { createHash, createSign, randomUUID } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const [app, runtimeVersion, releaseTag, dist, out] = process.argv.slice(2);
if (!app || !runtimeVersion || !releaseTag || !dist || !out) {
  console.error("usage: ota-build-update.mjs <app> <runtimeVersion> <releaseTag> <distDir> <outDir>");
  process.exit(1);
}
const REPO = "CampusFleet/campusfleet-mobile";
const urlOf = (key) => `https://github.com/${REPO}/releases/download/${encodeURIComponent(releaseTag)}/${encodeURIComponent(key)}`;
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", ttf: "font/ttf", otf: "font/otf", wav: "audio/wav", mp3: "audio/mpeg", json: "application/json" };

const sha256 = (buf) => createHash("sha256").update(buf).digest("base64url");
const md5 = (buf) => createHash("md5").update(buf).digest("hex");

const meta = JSON.parse(readFileSync(join(dist, "metadata.json"), "utf8")).fileMetadata.android;
mkdirSync(join(out, "files"), { recursive: true });

function asset(path, ext, isLaunch = false) {
  const buf = readFileSync(join(dist, path));
  const key = isLaunch ? `bundle-${md5(buf)}.hbc` : `${md5(buf)}${ext ? "." + ext : ""}`;
  copyFileSync(join(dist, path), join(out, "files", key));
  return {
    hash: sha256(buf),
    key: md5(buf),
    contentType: isLaunch ? "application/javascript" : MIME[ext] || "application/octet-stream",
    ...(isLaunch ? {} : { fileExtension: `.${ext}` }),
    url: urlOf(key),
  };
}

const expoClient = JSON.parse(execFileSync("npx", ["expo", "config", "--type", "public", "--json"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }));
const id = randomUUID();
const createdAt = new Date().toISOString();
const manifest = {
  id,
  createdAt,
  runtimeVersion,
  launchAsset: asset(meta.bundle, "", true),
  assets: meta.assets.map((a) => asset(a.path, a.ext)),
  metadata: { app },
  extra: { expoClient },
};
const manifestString = JSON.stringify(manifest);

let signature = null;
if (process.env.OTA_SIGNING_KEY) {
  const s = createSign("RSA-SHA256");
  s.update(manifestString, "utf8");
  signature = s.sign(process.env.OTA_SIGNING_KEY, "base64");
}

writeFileSync(join(out, "update.json"), JSON.stringify({ id, app, platform: "android", runtimeVersion, createdAt, releaseTag, manifest: manifestString, signature }));
console.log(`update ${id} for ${app} (runtime ${runtimeVersion}): ${manifest.assets.length + 1} files${signature ? ", signed" : ""}`);
