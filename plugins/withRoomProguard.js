const fs = require("fs");
const path = require("path");
const { withDangerousMod } = require("expo/config-plugins");

const MARKER = "# CampusFleet: R8 full-mode keep rules for WorkManager / Room (react-native-maps)";
const RULES = `${MARKER}
-keep class * extends androidx.room.RoomDatabase {
    <init>();
}
-keep class * extends androidx.work.InputMerger {
    <init>();
}
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
`;

/**
 * Added when react-native-maps pulled in androidx.work:work-runtime:2.9.1 -> Room 2.5.0,
 * whose consumer ProGuard rules omit `<init>()`. Under AGP 9 / R8 full mode
 * (Expo SDK 58 release builds), WorkDatabase_Impl's no-arg constructor gets
 * stripped and WorkManagerInitializer crashes immediately at app startup.
 * react-native-maps is gone (maps are MapLibre on every platform); the rules only
 * keep classes that exist, so they stay as a guard for any library that brings WorkManager back.
 */
module.exports = function withRoomProguard(config) {
  return withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const proguardPath = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app",
        "proguard-rules.pro"
      );
      const current = fs.existsSync(proguardPath)
        ? fs.readFileSync(proguardPath, "utf8")
        : "";
      if (!current.includes(MARKER)) {
        const sep = current.length > 0 && !current.endsWith("\n") ? "\n" : "";
        fs.writeFileSync(proguardPath, `${current}${sep}\n${RULES}`, "utf8");
      }
      return modConfig;
    },
  ]);
};
