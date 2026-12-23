import * as SecureStore from "expo-secure-store";
import * as Device from "expo-device";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { API_BASE_URL } from "./config";
import Constants from "expo-constants";
import { appVariant } from "./app-variant";

WebBrowser.maybeCompleteAuthSession();

// Each store app has its own scheme so neither catches the other's sign-in (server: NATIVE_CALLBACK).
const oauthRedirect = () => (appVariant() === "staff" ? "campusfleet-staff://auth/callback" : "campusfleet://auth/callback");
const oauthMode = () => (appVariant() === "staff" ? "staff" : "mobile");

const KEY_ACCESS = "cf_access_token";
const KEY_REFRESH = "cf_refresh_token";
const KEY_USER = "cf_user";
const KEY_PUSH = "cf_expo_push_token";

export interface MobileUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  campusId: string;
  photoUrl: string | null;
}

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  user: MobileUser;
}

const deviceLabel = () =>
  [Platform.OS, Device.modelName || "device"].filter(Boolean).join(" ").slice(0, 120);

export async function loadStoredSession(): Promise<StoredSession | null> {
  const [accessToken, refreshToken, rawUser] = await Promise.all([
    SecureStore.getItemAsync(KEY_ACCESS),
    SecureStore.getItemAsync(KEY_REFRESH),
    SecureStore.getItemAsync(KEY_USER),
  ]);
  if (!accessToken || !refreshToken || !rawUser) return null;
  try {
    return { accessToken, refreshToken, user: JSON.parse(rawUser) as MobileUser };
  } catch {
    return null;
  }
}

// Readable after the first unlock since boot, so the driver's background GPS can send pings while the iPhone is
// locked; never copied to another device from a backup.
const TOKEN_STORE: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
export async function saveStoredSession(session: StoredSession): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(KEY_ACCESS, session.accessToken, TOKEN_STORE),
    SecureStore.setItemAsync(KEY_REFRESH, session.refreshToken, TOKEN_STORE),
    SecureStore.setItemAsync(KEY_USER, JSON.stringify(session.user), TOKEN_STORE),
  ]);
}

export async function clearStoredSession(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEY_ACCESS),
    SecureStore.deleteItemAsync(KEY_REFRESH),
    SecureStore.deleteItemAsync(KEY_USER),
  ]);
}

export async function savePushToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(KEY_PUSH, token);
}

export async function loadPushToken(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY_PUSH);
}

export async function sendEmailOtp(email: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/auth/send-otp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new Error(data.error || data.message || "Could not send verification code.");
  }
}

export async function verifyEmailOtp(email: string, otp: string): Promise<StoredSession> {
  const res = await fetch(`${API_BASE_URL}/api/mobile/auth/verify-otp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      otp: otp.trim(),
      deviceLabel: deviceLabel(),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success || !data.accessToken || !data.refreshToken) {
    throw new Error(data.error || "Invalid or expired code.");
  }
  const session: StoredSession = {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    user: data.user,
  };
  await saveStoredSession(session);
  return session;
}

const OAUTH_ERROR_TEXT: Record<string, string> = {
  oauth_not_configured: "Google sign-in is not configured on the server yet.",
  oauth_state_expired: "Google sign-in timed out. Please try again.",
  csrf_validation_failed: "Security check failed. Please try signing in again.",
  csrf_state_mismatch: "Security check failed. Please try signing in again.",
  oauth_store_unavailable: "Sign-in is temporarily unavailable. Use an email code.",
  token_exchange_failed: "Could not finish Google sign-in. Please try again.",
  no_email: "Your Google account did not share an email address.",
};

/**
 * Starts Google OAuth via the platform's existing /api/auth/google?mode=mobile endpoint.
 * The server stores a single-use 60 s handoff code in Redis and redirects to
 * campusfleet://auth/callback?code=... (no JWT ever passes through the URL).
 */
/**
 * "Continue with Google". Android: Google's own account picker (Credential Manager, no browser) via
 * react-native-nitro-google-signin, verified on the server (/api/mobile/auth/google/native). iOS, phones without
 * Google Play services, or a native setup error: the secure browser sheet (below), same result.
 * Returns null when the user cancels.
 */
export async function signInWithGoogle(): Promise<StoredSession | null> {
  const native = await signInWithGoogleNative();
  if (native.kind === "session") return native.session;
  if (native.kind === "cancelled") return null;
  return signInWithGoogleBrowser();
}

type NativeResult = { kind: "session"; session: StoredSession } | { kind: "cancelled" } | { kind: "unavailable" };

async function signInWithGoogleNative(): Promise<NativeResult> {
  if (Platform.OS !== "android") return { kind: "unavailable" };
  let g: typeof import("react-native-nitro-google-signin");
  try {
    g = require("react-native-nitro-google-signin");
  } catch {
    return { kind: "unavailable" }; // build without the native module
  }
  let idToken: string;
  try {
    const webClientId = (Constants.expoConfig?.extra?.googleWebClientId as string | undefined) || "autoDetect";
    g.GoogleOneTapSignIn.configure({ webClientId });
    await g.GoogleOneTapSignIn.checkPlayServices(false);
    const res = await g.GoogleOneTapSignIn.presentExplicitSignIn();
    if (g.isCancelledResponse(res)) return { kind: "cancelled" };
    if (!g.isSuccessResponse(res) || !res.data.idToken) return { kind: "unavailable" };
    idToken = res.data.idToken;
  } catch (e) {
    if (g.isErrorWithCode(e) && e.code === g.statusCodes.SIGN_IN_CANCELLED) return { kind: "cancelled" };
    // PLAY_SERVICES_NOT_AVAILABLE, DEVELOPER_ERROR (OAuth client / SHA-1 not set up yet), …: use the browser.
    return { kind: "unavailable" };
  }
  const res = await fetch(`${API_BASE_URL}/api/mobile/auth/google/native`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ idToken, deviceLabel: deviceLabel() }),
  }).catch(() => null);
  if (!res) throw new Error("You are offline. Check your connection and try again.");
  const data = await res.json().catch(() => ({}));
  // Server not set up for native sign-in yet: the browser flow still works.
  if (res.status === 503 && /not set up/i.test(String(data.error || ""))) return { kind: "unavailable" };
  if (!res.ok || !data.success || !data.accessToken || !data.refreshToken) {
    throw new Error(data.error || "Could not complete Google sign-in.");
  }
  // Native Google session is not needed after this (our own tokens are used); next time the picker shows again.
  void g.GoogleOneTapSignIn.signOut().catch(() => {});
  const session: StoredSession = { accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user };
  await saveStoredSession(session);
  return { kind: "session", session };
}

async function signInWithGoogleBrowser(): Promise<StoredSession | null> {
  const startUrl = `${API_BASE_URL}/api/auth/google?mode=${oauthMode()}`;
  const result = await WebBrowser.openAuthSessionAsync(startUrl, oauthRedirect());
  if (result.type !== "success" || !result.url) {
    return null; // User cancelled or dismissed the browser sheet
  }
  const queryStart = result.url.indexOf("?");
  const params = new URLSearchParams(queryStart >= 0 ? result.url.slice(queryStart + 1) : "");
  const errCode = params.get("error");
  if (errCode) {
    throw new Error(OAUTH_ERROR_TEXT[errCode] || "Google sign-in could not be completed.");
  }
  const code = params.get("code");
  if (!code) {
    throw new Error("Google sign-in did not return a verification code.");
  }
  const res = await fetch(`${API_BASE_URL}/api/mobile/auth/google/exchange`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, deviceLabel: deviceLabel() }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success || !data.accessToken || !data.refreshToken) {
    throw new Error(data.error || "Could not complete Google sign-in.");
  }
  const session: StoredSession = {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    user: data.user,
  };
  await saveStoredSession(session);
  return session;
}

let inFlightRefresh: Promise<StoredSession | null> | null = null;

/** Single-flight refresh rotation so parallel 401s never replay the same refresh token. */
export async function refreshMobileSession(): Promise<StoredSession | null> {
  if (inFlightRefresh) return inFlightRefresh;
  inFlightRefresh = (async () => {
    try {
      const refreshToken = await SecureStore.getItemAsync(KEY_REFRESH);
      if (!refreshToken) return null;
      const res = await fetch(`${API_BASE_URL}/api/mobile/auth/refresh`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken, deviceLabel: deviceLabel() }),
      });
      // Only clear stored credentials when the server explicitly rejects the token.
      // Offline/5xx errors must preserve the session so cached commute/duty screens stay readable.
      if (res.status === 401 || res.status === 403) {
        await clearStoredSession();
        return null;
      }
      if (!res.ok) return null;
      const data = await res.json().catch(() => ({}));
      if (!data.success || !data.accessToken || !data.refreshToken) {
        if (data.error) await clearStoredSession();
        return null;
      }
      const next: StoredSession = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      };
      await saveStoredSession(next);
      return next;
    } catch {
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();
  return inFlightRefresh;
}

export async function logoutMobileSession(): Promise<void> {
  const [refreshToken, expoPushToken] = await Promise.all([
    SecureStore.getItemAsync(KEY_REFRESH),
    loadPushToken(),
  ]);
  await fetch(`${API_BASE_URL}/api/mobile/auth/logout`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ...(refreshToken ? { refreshToken } : {}),
      ...(expoPushToken ? { expoPushToken } : {}),
    }),
  }).catch(() => {});
  await clearStoredSession();
}

/** Authenticated fetch against CampusFleet APIs; auto-refreshes once on 401. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await SecureStore.getItemAsync(KEY_ACCESS);
  const doCall = (bearer: string | null) =>
    fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        ...(init.body && !(init.body instanceof FormData) ? { "content-type": "application/json" } : {}),
        ...(init.headers || {}),
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
    });
  let res = await doCall(token);
  if (res.status === 401) {
    const refreshed = await refreshMobileSession();
    if (refreshed?.accessToken) {
      res = await doCall(refreshed.accessToken);
    }
  }
  return res;
}
