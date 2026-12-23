const { withAppBuildGradle } = require("expo/config-plugins");

const MARKER = "// CampusFleet: release signing from env (plugins/withReleaseSigning.js)";

/**
 * Signs release builds with the CampusFleet release key when these env vars are set (CI: GitHub secrets):
 *   CF_RELEASE_STORE_FILE  absolute path to the keystore (.p12 / .jks)
 *   CF_RELEASE_STORE_PASSWORD, CF_RELEASE_KEY_ALIAS, CF_RELEASE_KEY_PASSWORD (defaults to the store password)
 * Without them the build falls back to the template debug key (local test builds only).
 * Both store apps (CampusFleet, CampusFleet Staff) use the same key.
 */
module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (src.includes(MARKER)) return cfg;
    src = src.replace(
      /signingConfigs\s*\{/,
      `signingConfigs {
        ${MARKER}
        release {
            def cfStore = System.getenv("CF_RELEASE_STORE_FILE")
            if (cfStore) {
                storeFile file(cfStore)
                storePassword System.getenv("CF_RELEASE_STORE_PASSWORD")
                keyAlias System.getenv("CF_RELEASE_KEY_ALIAS")
                keyPassword System.getenv("CF_RELEASE_KEY_PASSWORD") ?: System.getenv("CF_RELEASE_STORE_PASSWORD")
            }
        }`
    );
    src = src.replace(
      /(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/s,
      `$1signingConfig System.getenv("CF_RELEASE_STORE_FILE") ? signingConfigs.release : signingConfigs.debug`
    );
    if (!src.includes("signingConfigs.release : signingConfigs.debug")) {
      throw new Error("withReleaseSigning: could not find the release buildType signingConfig in app/build.gradle");
    }
    cfg.modResults.contents = src;
    return cfg;
  });
};
