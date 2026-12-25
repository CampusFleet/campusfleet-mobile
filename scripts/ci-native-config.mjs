#!/usr/bin/env node
/**
 * CI only: writes secrets into the native config the same way for the APK build and the OTA update build.
 * Both must produce the same app config, because the runtime version is a fingerprint of it: an OTA update
 * only reaches APKs whose fingerprint matches.
 *
 * Env: GOOGLE_SERVICES_JSON, GOOGLE_SERVICES_JSON_STAFF (optional), APP_VARIANT, GITHUB_ENV (to export
 * GOOGLE_SERVICES_FILE_STAFF). Maps need no key: every platform uses MapLibre with OpenFreeMap / Carto tiles.
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const env = process.env;
const cfg = JSON.parse(readFileSync("app.json", "utf8"));
cfg.expo.android ||= {};

if (env.GOOGLE_SERVICES_JSON) {
  writeFileSync("google-services.json", env.GOOGLE_SERVICES_JSON);
  console.log("google-services.json written from secret.");
} else {
  console.log("::warning::GOOGLE_SERVICES_JSON not set; building without Firebase (no push).");
  delete cfg.expo.android.googleServicesFile;
}

if (env.APP_VARIANT === "staff" && env.GOOGLE_SERVICES_JSON_STAFF) {
  writeFileSync("google-services-staff.json", env.GOOGLE_SERVICES_JSON_STAFF);
  if (env.GITHUB_ENV) appendFileSync(env.GITHUB_ENV, "GOOGLE_SERVICES_FILE_STAFF=./google-services-staff.json\n");
  process.env.GOOGLE_SERVICES_FILE_STAFF = "./google-services-staff.json";
}

writeFileSync("app.json", JSON.stringify(cfg, null, 2) + "\n");
