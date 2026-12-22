import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import type { File } from "expo-file-system";
import {
  checkForUpdate,
  currentVersion,
  downloadApk,
  isApkAlreadyDownloaded,
  launchApkInstaller,
} from "./updates";

export type UpdateState =
  | { phase: "idle" }
  | { phase: "checking" }
  | { phase: "latest" }
  | {
      phase: "downloading";
      version: string;
      apkUrl: string;
      sizeBytes: number | null;
      bytesWritten: number;
      totalBytes: number;
      progress: number | null; // 0..1 when totalBytes known
    }
  | {
      phase: "ready";
      version: string;
      apkUrl: string;
      sizeBytes: number | null;
      file: File;
    }
  | {
      phase: "error";
      message: string;
      version?: string;
      apkUrl?: string;
      sizeBytes?: number | null;
    };

interface UpdateContextValue {
  state: UpdateState;
  currentVersion: string;
  bannerDismissed: boolean;
  dismissBanner: () => void;
  checkNow: (manual?: boolean) => Promise<void>;
  retryDownload: () => Promise<void>;
  installReady: () => Promise<void>;
}

const UpdateContext = createContext<UpdateContextValue | null>(null);
const AUTO_CHECK_COOLDOWN_MS = 10 * 60 * 1000;

export function UpdateProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<UpdateState>({ phase: "idle" });
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const inFlightCheck = useRef(false);
  const inFlightDownload = useRef(false);
  const lastCheckAt = useRef(0);

  const runDownload = useCallback(
    async (version: string, apkUrl: string, sizeBytes: number | null) => {
      if (inFlightDownload.current || Platform.OS !== "android") return;
      inFlightDownload.current = true;
      setBannerDismissed(false);
      setState({
        phase: "downloading",
        version,
        apkUrl,
        sizeBytes,
        bytesWritten: 0,
        totalBytes: sizeBytes ?? -1,
        progress: sizeBytes ? 0 : null,
      });

      try {
        const file = await downloadApk(apkUrl, version, sizeBytes, (bytesWritten, totalBytes) => {
          const progress = totalBytes > 0 ? Math.min(1, bytesWritten / totalBytes) : null;
          setState({
            phase: "downloading",
            version,
            apkUrl,
            sizeBytes,
            bytesWritten,
            totalBytes,
            progress,
          });
        });
        setBannerDismissed(false);
        setState({ phase: "ready", version, apkUrl, sizeBytes, file });
      } catch (err) {
        setState({
          phase: "error",
          version,
          apkUrl,
          sizeBytes,
          message: err instanceof Error ? err.message : "Download failed. Check your connection.",
        });
      } finally {
        inFlightDownload.current = false;
      }
    },
    []
  );

  const checkNow = useCallback(
    async (manual = false) => {
      if (Platform.OS !== "android") return;
      if (inFlightCheck.current || inFlightDownload.current) return;
      if (!manual && Date.now() - lastCheckAt.current < AUTO_CHECK_COOLDOWN_MS) return;

      inFlightCheck.current = true;
      lastCheckAt.current = Date.now();
      if (manual) setState({ phase: "checking" });

      try {
        const res = await checkForUpdate();
        if (res.status === "latest") {
          setState({ phase: "latest" });
          return;
        }
        if (res.status === "error") {
          if (manual) setState({ phase: "error", message: res.message });
          return;
        }

        const cached = isApkAlreadyDownloaded(res.version, res.sizeBytes);
        if (cached) {
          setBannerDismissed(false);
          setState({
            phase: "ready",
            version: res.version,
            apkUrl: res.apkUrl,
            sizeBytes: res.sizeBytes,
            file: cached,
          });
          return;
        }

        // Automatically start downloading in the background so tapping Install opens instantly.
        void runDownload(res.version, res.apkUrl, res.sizeBytes);
      } finally {
        inFlightCheck.current = false;
      }
    },
    [runDownload]
  );

  const retryDownload = useCallback(async () => {
    if (state.phase === "error" && state.version && state.apkUrl) {
      await runDownload(state.version, state.apkUrl, state.sizeBytes ?? null);
      return;
    }
    await checkNow(true);
  }, [state, runDownload, checkNow]);

  const installReady = useCallback(async () => {
    if (state.phase !== "ready") return;
    try {
      await launchApkInstaller(state.file);
    } catch (err) {
      setState({
        phase: "error",
        version: state.version,
        apkUrl: state.apkUrl,
        sizeBytes: state.sizeBytes,
        message: err instanceof Error ? err.message : "Could not open Android installer.",
      });
    }
  }, [state]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    void checkNow(false);

    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        void checkNow(false);
      }
    });
    return () => sub.remove();
  }, [checkNow]);

  return (
    <UpdateContext.Provider
      value={{
        state,
        currentVersion,
        bannerDismissed,
        dismissBanner: () => setBannerDismissed(true),
        checkNow,
        retryDownload,
        installReady,
      }}
    >
      {children}
    </UpdateContext.Provider>
  );
}

export function useAppUpdate(): UpdateContextValue {
  const ctx = useContext(UpdateContext);
  if (!ctx) throw new Error("useAppUpdate must be used inside UpdateProvider");
  return ctx;
}
