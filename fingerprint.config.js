/**
 * Runtime version = fingerprint of everything native (libraries, config plugins, app config).
 * An OTA update only reaches APKs with the same fingerprint, so JavaScript never runs on a native build it does
 * not match. Version numbers are skipped: CI bumps them on every APK and they do not change native code.
 */
/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  sourceSkips: ["ExpoConfigVersions", "ExpoConfigRuntimeVersionIfString", "PackageJsonScriptsAll", "GitIgnore"],
};
