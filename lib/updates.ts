/**
 * Android sideload updater inspired by FunPrinting/partner-mobile: checks GitHub Releases
 * for a newer APK and opens Android's package installer. iOS updates go via the App Store.
 */
import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import { Platform } from "react-native";
import { RELEASES_URL } from "./config";

export type UpdateCheck =
  | { status: "latest" }
  | { status: "available"; version: string; apkUrl: string }
  | { status: "error"; message: string };

export const currentVersion = Constants.expoConfig?.version ?? "0.0.0";

export function isNewerVersion(remoteTag: string, local: string): boolean {
  const parse = (v: string) =>
    v
      .replace(/^v/i, "")
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
  const a = parse(remoteTag);
  const b = parse(local);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) > (b[i] ?? 0)) return true;
    if ((a[i] ?? 0) < (b[i] ?? 0)) return false;
  }
  return false;
}

export async function checkForUpdate(): Promise<UpdateCheck> {
  if (Platform.OS !== "android") return { status: "latest" };
  try {
    const res = await fetch(RELEASES_URL, {
      headers: { Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { status: "error", message: `GitHub answered ${res.status}` };
    const data = await res.json();
    const apk = (data.assets ?? []).find(
      (a: { name?: unknown }) => typeof a.name === "string" && a.name.endsWith(".apk")
    );
    if (!data.tag_name || !apk || !isNewerVersion(String(data.tag_name), currentVersion)) {
      return { status: "latest" };
    }
    const url = String(apk.browser_download_url || "");
    if (!/^https:\/\/github\.com\//.test(url)) {
      return { status: "error", message: "Unexpected download URL." };
    }
    return { status: "available", version: String(data.tag_name), apkUrl: url };
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "Update check failed" };
  }
}

export async function installUpdate(apkUrl: string): Promise<void> {
  if (!/^https:\/\/github\.com\//.test(apkUrl)) {
    throw new Error("Unexpected download URL.");
  }
  const target = new File(Paths.cache, "CampusFleet-update.apk");
  const file = await File.downloadFileAsync(apkUrl, target, { idempotent: true });
  await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
    data: file.contentUri,
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    type: "application/vnd.android.package-archive",
  });
}
