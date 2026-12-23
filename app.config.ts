/**
 * Two store apps from one codebase (docs/CODEMAP.md "App variants").
 *
 *   APP_VARIANT=student (default)  CampusFleet        app.campusfleet.mobile  students, teachers
 *   APP_VARIANT=staff              CampusFleet Staff  app.campusfleet.staff   drivers, conductors, transport and admin roles
 *
 * Each app asks only for the permissions its users need. Background location (driver GPS broadcast) is in the
 * Staff app only, which keeps the student app clear of Play's background-location review.
 * Static values stay in app.json; this file only changes what differs per app.
 */
import type { ConfigContext, ExpoConfig } from "expo/config";

type Variant = "student" | "staff";
const variant: Variant = process.env.APP_VARIANT === "staff" ? "staff" : "student";

export default ({ config }: ConfigContext): ExpoConfig => {
  const base = config as ExpoConfig;
  if (variant === "student") {
    return { ...base, extra: { ...base.extra, appVariant: variant } };
  }
  const plugins = (base.plugins ?? []).map((p) => {
    const name = Array.isArray(p) ? p[0] : p;
    if (name !== "expo-location") return p;
    return [
      "expo-location",
      {
        locationWhenInUsePermission: "Allow CampusFleet Staff to show your bus on the live map while you are on duty.",
        locationAlwaysAndWhenInUsePermission:
          "Allow CampusFleet Staff to keep sharing your bus location with students while the screen is off during a run.",
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true, // adds ACCESS_BACKGROUND_LOCATION + FOREGROUND_SERVICE_LOCATION
        isIosBackgroundLocationEnabled: true,
      },
    ] as [string, Record<string, unknown>];
  });
  const staffGoogleServices = process.env.GOOGLE_SERVICES_FILE_STAFF;
  return {
    ...base,
    name: "CampusFleet Staff",
    slug: base.slug,
    scheme: "campusfleet-staff",
    ios: {
      ...base.ios,
      bundleIdentifier: "app.campusfleet.staff",
      infoPlist: { ...base.ios?.infoPlist, UIBackgroundModes: ["location", "remote-notification"] },
    },
    android: {
      ...base.android,
      package: "app.campusfleet.staff",
      // Firebase needs an Android app registered for this package; without its file, push is off for this build.
      googleServicesFile: staffGoogleServices || undefined,
    },
    plugins,
    extra: { ...base.extra, appVariant: variant },
  };
};
