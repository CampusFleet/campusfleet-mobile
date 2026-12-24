/**
 * Links that arrive from outside the app (push notifications, emails, the website) carry web paths.
 * The app's routes use the same paths, so most open as-is. `appHref` keeps the user inside their own portal
 * (same rule as the web's `canOpenPath`) and falls back to their home when the path is foreign or unknown.
 */
import { useCallback } from "react";
import type { Href } from "expo-router";
import { canOpenPath, homeForRoleName } from "@/core/roles";
import { useAuth } from "@/lib/auth-context";

/** Shared pages that exist in the app outside a portal. */
const SHARED = ["/login", "/auth/callback"];

export function appHref(rawUrl: string | null | undefined, role: string | null | undefined): Href {
  return resolve(rawUrl, role) as Href;
}

function resolve(rawUrl: string | null | undefined, role: string | null | undefined): string {
  const home = homeForRoleName(role);
  if (!rawUrl || typeof rawUrl !== "string") return home;
  let path = rawUrl.trim();
  // Accept absolute links to the website or the app scheme, keep only the path.
  const scheme = path.match(/^campusfleet:\/\/\/?(.*)$/i);
  if (scheme) path = `/${scheme[1]}`;
  const web = path.match(/^https?:\/\/[^/]+(\/.*)?$/i);
  if (web) path = web[1] || "/";
  if (!path.startsWith("/") || path.startsWith("//")) return home;
  if (path === "/") return home;
  const pathname = path.split(/[?#]/)[0];
  if (SHARED.includes(pathname)) return path;
  if (pathname === "/chat") return `${home}/chat`;
  return canOpenPath(role, pathname) && pathname !== "/" ? path : home;
}

/** Path of a screen inside the signed-in user's portal, e.g. portalHref("teacher", "schedule") → "/teacher/schedule". */
export function portalHref(role: string | null | undefined, screen = "", params?: Record<string, string>): Href {
  const home = homeForRoleName(role);
  if (screen === "users" && role === "super_admin") screen = "accounts"; // web: /super-admin/accounts vs /admin/users
  const path = screen ? `${home}/${screen.replace(/^\//, "")}` : home;
  const qs = params ? new URLSearchParams(params).toString() : "";
  return (qs ? `${path}?${qs}` : path) as Href;
}

/** `portalHref` bound to the signed-in user: `const to = usePortalHref(); router.push(to("wallet"))`. */
export function usePortalHref(): (screen?: string, params?: Record<string, string>) => Href {
  const { user } = useAuth();
  const role = user?.role;
  return useCallback((screen?: string, params?: Record<string, string>) => portalHref(role, screen, params), [role]);
}

/** The signed-in user's "How it works" screen (`/<portal>/help`); null when nobody is signed in. */
export function useHelpHref(): Href | null {
  const { user } = useAuth();
  const role = user?.role;
  return role ? portalHref(role, "help") : null;
}
