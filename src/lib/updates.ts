/**
 * Android sideload updater: checks GitHub Releases for a newer APK, downloads it in the
 * background with byte-level progress tracking, verifies completeness against the release
 * asset size, and opens Android's package installer only when the user taps Install.
 */
import * as Application from "expo-application";
import Constants from "expo-constants";
import { Directory, File, Paths } from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import { Platform } from "react-native";
import { RELEASES_URL } from "./config";
import { apkAssetName } from "./app-variant";

const ALLOWED_APK_RE =
  /^https:\/\/github\.com\/CampusFleet\/campusfleet-mobile\/releases\/download\/[^\s"'<>]+\.apk$/i;

export type UpdateCheck =
  | { status: "latest" }
  | { status: "available"; version: string; apkUrl: string; sizeBytes: number | null }
  | { status: "error"; message: string };

/**
 * Version of the installed APK. Not Constants.expoConfig: after an over-the-air update that config comes from the
 * update, so comparing it with the latest APK release would offer the APK the phone already has.
 */
export const currentVersion = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? "0.0.0";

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

export function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function safeFileName(version: string): string {
  const clean = version.replace(/[^A-Za-z0-9._-]/g, "_");
  return `${apkAssetName().replace(/\.apk$/, "")}-${clean}.apk`;
}

export function getApkFile(version: string): File {
  return new File(Paths.cache, safeFileName(version));
}

export function cleanupOldApks(keepFileName?: string): void {
  if (Platform.OS !== "android") return;
  try {
    const cacheDir = new Directory(Paths.cache);
    if (!cacheDir.exists) return;
    for (const entry of cacheDir.list()) {
      if (
        entry instanceof File &&
        entry.name.startsWith("CampusFleet-") &&
        entry.name.endsWith(".apk") &&
        entry.name !== keepFileName
      ) {
        try {
          entry.delete();
        } catch {
          // ignore locked files
        }
      }
    }
  } catch {
    // non-fatal cleanup
  }
}

export function isApkAlreadyDownloaded(version: string, expectedSize: number | null): File | null {
  if (Platform.OS !== "android") return null;
  try {
    const target = getApkFile(version);
    if (!target.exists) return null;
    if (expectedSize && expectedSize > 0 && target.size !== expectedSize) return null;
    if (!expectedSize && target.size < 1_000_000) return null;
    return target;
  } catch {
    return null;
  }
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
      (a: { name?: unknown }) => a.name === apkAssetName() // each release carries both apps' APKs
    );
    if (!data.tag_name || !apk || !isNewerVersion(String(data.tag_name), currentVersion)) {
      cleanupOldApks();
      return { status: "latest" };
    }
    const url = String(apk.browser_download_url || "");
    if (!ALLOWED_APK_RE.test(url)) {
      return { status: "error", message: "Unexpected download URL." };
    }
    const sizeBytes =
      typeof apk.size === "number" && Number.isFinite(apk.size) && apk.size > 0
        ? apk.size
        : null;
    return { status: "available", version: String(data.tag_name), apkUrl: url, sizeBytes };
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "Update check failed" };
  }
}

export async function downloadApk(
  apkUrl: string,
  version: string,
  expectedSize: number | null,
  onProgress?: (bytesWritten: number, totalBytes: number) => void
): Promise<File> {
  if (!ALLOWED_APK_RE.test(apkUrl)) {
    throw new Error("Unexpected download URL.");
  }
  const target = getApkFile(version);
  cleanupOldApks(target.name);

  const already = isApkAlreadyDownloaded(version, expectedSize);
  if (already) {
    if (expectedSize) onProgress?.(expectedSize, expectedSize);
    return already;
  }

  let lastEmit = 0;
  const file = await File.downloadFileAsync(apkUrl, target, {
    idempotent: true,
    onProgress: ({ bytesWritten, totalBytes }) => {
      const now = Date.now();
      const effectiveTotal = totalBytes > 0 ? totalBytes : expectedSize ?? -1;
      if (now - lastEmit >= 120 || (effectiveTotal > 0 && bytesWritten >= effectiveTotal)) {
        lastEmit = now;
        onProgress?.(bytesWritten, effectiveTotal);
      }
    },
  });

  if (expectedSize && expectedSize > 0 && file.size !== expectedSize) {
    try {
      file.delete();
    } catch {
      // ignore
    }
    throw new Error("Downloaded update was incomplete. Please retry.");
  }
  return file;
}

export async function launchApkInstaller(file: File): Promise<void> {
  await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
    data: file.contentUri,
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    type: "application/vnd.android.package-archive",
  });
}
