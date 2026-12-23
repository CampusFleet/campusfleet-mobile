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
import { existsSync, readFileSync } from "node:fs";
import type { ConfigContext, ExpoConfig } from "expo/config";

type Variant = "student" | "staff";
const variant: Variant = process.env.APP_VARIANT === "staff" ? "staff" : "student";
const STAFF_PACKAGE = "app.campusfleet.staff";

/**
 * Firebase file for the Staff app: GOOGLE_SERVICES_FILE_STAFF if set, otherwise the shared google-services.json when
 * it lists the Staff package (one Firebase project, both Android apps registered). Without a matching file the
 * build skips Firebase and the Staff app has no push.
 */
function staffGoogleServicesFile(shared: string | undefined): string | undefined {
  if (process.env.GOOGLE_SERVICES_FILE_STAFF) return process.env.GOOGLE_SERVICES_FILE_STAFF;
  if (!shared || !existsSync(shared)) return undefined;
  try {
    const clients: any[] = JSON.parse(readFileSync(shared, "utf8")).client ?? [];
    return clients.some((c) => c?.client_info?.android_client_info?.package_name === STAFF_PACKAGE) ? shared : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Native Google sign-in (Android account picker): the web OAuth client id (public, not a secret) the server also
 * uses (GOOGLE_CLIENT_ID). Set EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in .env / CI; without it the library reads it from
 * google-services.json ("autoDetect"), and if that fails the app falls back to the browser sign-in.
 */
// No config plugin: on Android it only adds the Google Services Gradle setup, which Expo already applies from
// android.googleServicesFile; the library is Android-only here (react-native.config.js), iOS keeps the browser sheet.
/**
 * Over-the-air JavaScript updates from our own server (platform /api/ota/manifest, files on GitHub Releases).
 * The app checks on launch, downloads in the background and uses the new version on the next launch.
 * Code signing turns on when certs/certificate.pem exists (then unsigned updates are refused).
 */
function withUpdates(cfg: ExpoConfig, app: "student" | "staff"): ExpoConfig {
  const cert = "./certs/certificate.pem";
  const signed = existsSync(cert);
  return {
    ...cfg,
    runtimeVersion: { policy: "fingerprint" },
    updates: {
      url: `https://campusfleet.vercel.app/api/ota/manifest?app=${app}`,
      enabled: true,
      checkAutomatically: "ON_LOAD",
      fallbackToCacheTimeout: 0,
      ...(signed ? { codeSigningCertificate: cert, codeSigningMetadata: { keyid: "main", alg: "rsa-v1_5-sha256" } } : {}),
    },
  };
}

function withGoogleSignIn(cfg: ExpoConfig): ExpoConfig {
  const raw = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "").trim();
  // Only a real Google OAuth client id; anything else (e.g. a placeholder) is ignored and "autoDetect" is used.
  const googleWebClientId = /^[\w-]+\.apps\.googleusercontent\.com$/.test(raw) ? raw : undefined;
  return { ...cfg, extra: { ...cfg.extra, googleWebClientId } };
}

export default (ctx: ConfigContext): ExpoConfig => withUpdates(withGoogleSignIn(buildConfig(ctx)), variant);

function buildConfig({ config }: ConfigContext): ExpoConfig {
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
  // Own icon set (deep indigo, amber stripe) so crew can tell the two apps apart on one phone.
  const plugins2 = plugins.map((p) =>
    Array.isArray(p) && p[0] === "expo-splash-screen"
      ? (["expo-splash-screen", { ...(p[1] as object), image: "./assets/images/splash-icon-staff.png", backgroundColor: "#1e1b4b" }] as [string, Record<string, unknown>])
      : p
  );
  return {
    ...base,
    name: "CampusFleet Staff",
    icon: "./assets/images/icon-staff.png",
    slug: base.slug,
    scheme: "campusfleet-staff",
    ios: {
      ...base.ios,
      bundleIdentifier: "app.campusfleet.staff",
      infoPlist: { ...base.ios?.infoPlist, UIBackgroundModes: ["location", "remote-notification"] },
    },
    android: {
      ...base.android,
      package: STAFF_PACKAGE,
      // Crew on duty (driver GPS, conductor alarms): the one-tap system "Allow" dialog to skip battery optimisation.
      // Not in the student app (Play allows it only when background work is the app's core job).
      permissions: [...(base.android?.permissions ?? []), "REQUEST_IGNORE_BATTERY_OPTIMIZATIONS"],
      adaptiveIcon: {
        backgroundColor: "#1e1b4b",
        foregroundImage: "./assets/images/android-icon-foreground-staff.png",
        backgroundImage: "./assets/images/android-icon-background-staff.png",
        monochromeImage: "./assets/images/android-icon-monochrome-staff.png",
      },
      // Firebase needs an Android app registered for this package; without its file, push is off for this build.
      googleServicesFile: staffGoogleServicesFile(base.android?.googleServicesFile),
    },
    plugins: plugins2,
    extra: { ...base.extra, appVariant: variant },
  };
}
