/**
 * Fuel bill data (platform docs/FUEL_BILLS.md):
 * - GET /api/fuel/bill-context?busId= (driver of that bus today, transport admin of its campus).
 * - POST /api/fuel/bills through `apiFetch`, not `api.post`: `api.*` throws on `success: false` and drops the
 *   refusal `code` the screen needs (same reason as the student boarding POSTs).
 * - GET /api/transport-admin/fuel/bills (transport admin "Refuels" list, read only here) and
 *   GET /api/transport-manager/fuel/bills (transport manager, own campus, same item shape).
 * Keys live under ["ta", "fuel"] so the Fuel screen's existing invalidation also refreshes the bills.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Location from "expo-location";
import { api, ApiError } from "@/api/client";
import { apiFetch } from "@/lib/auth";
import type { CaptureFix, FuelBillBody } from "./logic";
import { BillContextSchema, BillRefusalResponse, BillSavedResponse, FuelBillsResponse, type SavedBill } from "./schemas";

export const fuelBillKeys = {
  all: ["ta", "fuel"] as const,
  context: (busId: string) => ["ta", "fuel", "bill-context", busId] as const,
  bills: (filters: string) => ["ta", "fuel", "bills", filters] as const,
};

export function useBillContext(busId: number | string | null | undefined) {
  const key = busId == null ? "" : String(busId);
  return useQuery({
    queryKey: fuelBillKeys.context(key),
    queryFn: () => api.get("/api/fuel/bill-context", { query: { busId: key }, schema: BillContextSchema }),
    enabled: key !== "",
    staleTime: 30_000,
  });
}

export type SaveBillOutcome = { ok: true; bill: SavedBill } | { ok: false; code: string | null; message: string | null };

/** POST /api/fuel/bills. A refusal resolves as `{ ok: false, code }`; only "offline" and an unreadable success throw. */
export async function saveFuelBill(body: FuelBillBody): Promise<SaveBillOutcome> {
  let res: Response;
  try {
    res = await apiFetch("/api/fuel/bills", { method: "POST", headers: { accept: "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError("You are offline. Check your connection and try again.", 0, true);
  }
  const data: unknown = await res.json().catch(() => null);
  const obj = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  if (!res.ok || obj.success === false) {
    const r = BillRefusalResponse.safeParse(obj);
    const v = r.success ? r.data : { code: null, message: null, error: null };
    const message = v.message || v.error || (res.status === 401 ? "Your session ended. Sign in again." : res.status === 403 ? "You do not have access to this." : null);
    return { ok: false, code: v.code, message };
  }
  const ok = BillSavedResponse.safeParse(obj);
  if (!ok.success) throw new ApiError("The server sent data this app version does not understand. Update the app.", res.status);
  return { ok: true, bill: ok.data.bill };
}

export function useSaveFuelBill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: saveFuelBill,
    onSuccess: (r) => {
      if (r.ok) void qc.invalidateQueries({ queryKey: fuelBillKeys.all });
    },
  });
}

export type LocationOutcome = { ok: true; fix: CaptureFix } | { ok: false; canAskAgain: boolean };

/** Foreground permission (asked when needed). Called when the bill flow opens, before the camera. */
export async function ensureLocationPermission(): Promise<{ granted: boolean; canAskAgain: boolean }> {
  const perm = await Location.requestForegroundPermissionsAsync().catch(() => null);
  return { granted: Boolean(perm?.granted), canAskAgain: perm?.canAskAgain ?? true };
}

/**
 * One High-accuracy fix at capture. `mocked` is the top-level `LocationObject.mocked` (Android mock provider,
 * iOS simulated location); the server refuses it (MOCK_LOCATION). No permission or no fix → not ok.
 */
export async function captureFix(): Promise<LocationOutcome> {
  const perm = await ensureLocationPermission();
  if (!perm.granted) return { ok: false, canAskAgain: perm.canAskAgain };
  try {
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return {
      ok: true,
      fix: {
        latitude: p.coords.latitude,
        longitude: p.coords.longitude,
        accuracyM: Math.round(p.coords.accuracy ?? 9999),
        ...(typeof p.mocked === "boolean" ? { mocked: p.mocked } : {}),
      },
    };
  } catch {
    return { ok: false, canAskAgain: true };
  }
}

export interface FuelBillFilters {
  busId?: string;
  from?: string;
  to?: string;
  flagged?: boolean;
}

export const ADMIN_BILLS_PATH = "/api/transport-admin/fuel/bills";
export const MANAGER_BILLS_PATH = "/api/transport-manager/fuel/bills";
/** Photo of one bill under a list path, e.g. /api/transport-manager/fuel/bills/<id>/photo (JPEG, Bearer token). */
export function billPhotoPath(listPath: string, id: string): string {
  return `${listPath}/${encodeURIComponent(id)}/photo`;
}

/**
 * Refuels list (transport admin by default, `path` = MANAGER_BILLS_PATH for the transport manager). Loaded on open
 * and by pull to refresh (no polling), like the rest of Fuel.
 */
export function useFuelBills(f: FuelBillFilters = {}, path: string = ADMIN_BILLS_PATH) {
  const query = { busId: f.busId, from: f.from, to: f.to, flagged: f.flagged ? 1 : undefined };
  return useQuery({
    queryKey: fuelBillKeys.bills(path === ADMIN_BILLS_PATH ? JSON.stringify(query) : `${path} ${JSON.stringify(query)}`),
    queryFn: () => api.get(path, { query, schema: FuelBillsResponse }),
  });
}
