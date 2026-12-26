/**
 * Query keys and hooks for the developer portal: the error inbox (/api/developer/errors) and bus devices
 * (/api/developer/devices, door display setup over USB). Contract: platform docs/DEVICE_SETUP_SPLIT.md.
 */
import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { ApiError, api } from "@/api/client";
import { apiFetch } from "@/lib/auth";
import type { CheckRequest, CheckResponse } from "@/core/bus-display/api-types";
import type { SetupApi } from "@/core/bus-display/setup-flow";
import {
  checkResponseSchema,
  confirmResponseSchema,
  detailSchema,
  devicesResponseSchema,
  inboxSchema,
  provisionResponseSchema,
  type KindFilter,
  type StatusFilter,
} from "./schemas";

export const developerKeys = {
  all: ["developer", "errors"] as const,
  list: (status: StatusFilter, kind: KindFilter, q: string) => ["developer", "errors", "list", status, kind, q] as const,
  detail: (fp: string) => ["developer", "errors", "detail", fp] as const,
};

/** Error groups of the last 30 days (same window as the web inbox after its first load). */
export function useErrorInbox(status: StatusFilter, kind: KindFilter, q: string) {
  return useQuery({
    queryKey: developerKeys.list(status, kind, q),
    queryFn: () => api.get("/api/developer/errors", { query: { status, kind, days: 30, q: q || undefined }, schema: inboxSchema }),
    placeholderData: keepPreviousData,
  });
}

export function useErrorDetail(fp: string) {
  return useQuery({
    queryKey: developerKeys.detail(fp),
    queryFn: () => api.get("/api/developer/errors", { query: { fp }, schema: detailSchema }),
    enabled: Boolean(fp),
  });
}

export function useSetErrorStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { fingerprint: string; status: "open" | "fixed" | "ignored" }) => api.patch("/api/developer/errors", v),
    onSuccess: () => qc.invalidateQueries({ queryKey: developerKeys.all }),
  });
}

// ─── Bus devices ───────────────────────────────────────────────────────────

export const deviceKeys = {
  all: ["developer", "devices"] as const,
  /** null = the server picks the developer's first campus (and says which in `campusId`). */
  list: (campusId: string | null) => ["developer", "devices", campusId ?? "default"] as const,
};

const DEVICES_URL = "/api/developer/devices";
const DISPLAYS_URL = "/api/developer/devices/bus-displays";
const CHECK_URL = `${DISPLAYS_URL}/check`;
/** Only the pinned firmware files of this route are downloaded (with the session token); never another URL. */
const FIRMWARE_PATH = /^\/api\/developer\/devices\/bus-displays\/firmware\/(?!\.\.?$)[A-Za-z0-9._~%-]+$/;
const OFFLINE_TEXT = "You are offline. Check your connection and try again.";

/** Buses of one campus with their RFID reader and door display, the pinned firmware and the wiring videos. */
export function useDevices(campusId: string | null) {
  return useQuery({
    queryKey: deviceKeys.list(campusId),
    queryFn: () => api.get(DEVICES_URL, { query: { campusId: campusId ?? undefined }, schema: devicesResponseSchema }),
  });
}

/** The lists change after a setup, a check (clock) and a removal. */
export function useRefreshDevices() {
  const qc = useQueryClient();
  return useCallback(() => qc.invalidateQueries({ queryKey: deviceKeys.all }), [qc]);
}

/** DELETE: the display's codes stop working at once. */
export function useRemoveBusDisplay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (displayId: string) => api.delete(`${DISPLAYS_URL}/${encodeURIComponent(displayId)}`),
    onSettled: () => qc.invalidateQueries({ queryKey: deviceKeys.all }),
  });
}

/**
 * POST /api/developer/devices/bus-displays/check. A code that does not check out is a 200 with `{ success: false,
 * code, message }`, which `api.*` would throw away, so this goes through `apiFetch` (same token and refresh) and
 * resolves it. HTTP errors (403, 503 NOT_CONFIGURED, …) throw ApiError with the server's message.
 */
export async function checkDisplayCode(body: CheckRequest): Promise<CheckResponse> {
  let res: Response;
  try {
    res = await apiFetch(CHECK_URL, { method: "POST", headers: { accept: "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError(OFFLINE_TEXT, 0, true);
  }
  const data: any = await res.json().catch(() => null);
  if (res.ok && data) {
    const parsed = checkResponseSchema.safeParse(data);
    if (parsed.success) return parsed.data;
    throw new ApiError("The server sent data this app version does not understand. Update the app.", res.status);
  }
  throw new ApiError(String(data?.error || data?.message || "Could not check the display."), res.status);
}

/** A scanned door screen code (camera). Refreshes the list: the check stores the display's clock. */
export function useCheckDisplayCode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => checkDisplayCode({ code: code.trim(), source: "camera" }),
    onSettled: () => qc.invalidateQueries({ queryKey: deviceKeys.all }),
  });
}

/** One firmware file as bytes (the server checks its size and SHA-256 against the pinned release first). */
export async function fetchFirmwareFile(url: string): Promise<Uint8Array> {
  if (!FIRMWARE_PATH.test(url)) throw new Error("This firmware file is not from CampusFleet.");
  let res: Response;
  try {
    res = await apiFetch(url, { method: "GET" });
  } catch {
    throw new ApiError(OFFLINE_TEXT, 0, true);
  }
  if (!res.ok) {
    const data: any = await res.json().catch(() => null);
    throw new ApiError(String(data?.error || "Could not download the firmware. Try again."), res.status);
  }
  return new Uint8Array(await res.arrayBuffer());
}

/** The SetupApi that runDisplaySetup / checkDisplayOverUsb call, on the app's session (src/core/bus-display/setup-flow.ts). */
export function createSetupApi(): SetupApi {
  return {
    provision: (body) => api.post(`${DISPLAYS_URL}/provision`, body, { schema: provisionResponseSchema }),
    confirm: (provisionId, body) => api.post(`${DISPLAYS_URL}/${encodeURIComponent(provisionId)}/confirm`, body, { schema: confirmResponseSchema }),
    check: checkDisplayCode,
    firmwareFile: fetchFirmwareFile,
  };
}
