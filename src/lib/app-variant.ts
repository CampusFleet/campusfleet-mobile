/**
 * Which store app this build is (set by APP_VARIANT in app.config.ts) and which roles it serves.
 * A user whose role belongs to the other app sees the "wrong app" screen with a link to the right one.
 */
import Constants from "expo-constants";
import type { AppRole } from "@/core/roles";
import { API_BASE_URL } from "./config";

export type AppVariant = "student" | "staff";

/** This build's app. A function (not a constant) so tests can switch it. */
export const appVariant = (): AppVariant => (Constants.expoConfig?.extra?.appVariant === "staff" ? "staff" : "student");

export const VARIANT_ROLES: Record<AppVariant, readonly AppRole[]> = {
  student: ["student", "teacher"],
  staff: ["driver", "conductor", "transport_manager", "transport_admin", "admin", "super_admin", "transport_engineer", "developer"],
};

export const APP_NAMES: Record<AppVariant, string> = { student: "CampusFleet", staff: "CampusFleet Staff" };

/** The app a role belongs in. Unknown roles are students (same as the website). */
export function variantForRole(role: string | null | undefined): AppVariant {
  return (VARIANT_ROLES.staff as readonly string[]).includes(role ?? "") ? "staff" : "student";
}

export const roleFitsThisApp = (role: string | null | undefined, variant: AppVariant = appVariant()) => variantForRole(role) === variant;

/** Where to get the other app (the website's download page lists both). */
export const downloadUrlFor = (variant: AppVariant) => `${API_BASE_URL}/download?app=${variant}`;

/** GitHub release asset of this app for the Android sideload updater. */
export const apkAssetName = () => (appVariant() === "staff" ? "CampusFleet-Staff.apk" : "CampusFleet.apk");
