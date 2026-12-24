#!/usr/bin/env bash
# Did native code change? Compares each app's native fingerprint (the OTA runtime version) with the one recorded
# on the latest APK release (runtime-<app>.txt). Same answer for Verify (branches, PRs) and Build (main):
#   native=false -> JavaScript-only change, ships as an over-the-air update
#   native=true  -> needs a new APK
# Writes fp_student, fp_staff and native to $GITHUB_OUTPUT. Env: GH_TOKEN, GITHUB_REPOSITORY, the native-config
# secrets (they are part of the fingerprint), FORCE_NATIVE=true to force an APK.
set -euo pipefail

out="${GITHUB_OUTPUT:-/dev/stdout}"
native="${FORCE_NATIVE:-false}"
latest="$(mktemp -d)"
gh release download --repo "$GITHUB_REPOSITORY" --pattern 'runtime-*.txt' --dir "$latest" 2>/dev/null \
  || echo "No runtime files on the latest release yet."

for v in student staff; do
  git checkout -- app.json
  APP_VARIANT=$v node scripts/ci-native-config.mjs > /dev/null
  fp=$(APP_VARIANT=$v npx expo-updates fingerprint:generate --platform android \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).hash))')
  echo "fp_$v=$fp" >> "$out"
  old=$(cat "$latest/runtime-$v.txt" 2>/dev/null || true)
  echo "$v: fingerprint $fp, latest APK ${old:-none}"
  [ "$fp" = "$old" ] || native=true
done
git checkout -- app.json

echo "native=$native" >> "$out"
echo "Native code changed: $native"
