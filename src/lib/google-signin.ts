/**
 * "Continue with Google" for the phone apps. One pipeline, explicit outcomes, no silent switching.
 *
 *   Android native:  account picker (Credential Manager, react-native-nitro-google-signin)
 *                    → Google ID token → POST /api/mobile/auth/google/native → CampusFleet session.
 *   Browser:         secure browser sheet → /api/auth/google?mode=mobile|staff → one-time code
 *                    → POST /api/mobile/auth/google/exchange → CampusFleet session (iOS, or when native is missing).
 *
 * Rule: once the user has seen Google's account picker, we never open the browser on our own. A failure after
 * the picker is a setup or server problem; we show the exact reason and let the user choose "Use browser instead".
 * The browser is used automatically only when the native picker cannot run at all (iOS, no native module in this
 * build, no Google Play services).
 */
import Constants from "expo-constants";
import { Platform } from "react-native";
import { API_BASE_URL } from "./config";

export type GoogleOutcome<S> =
  | { kind: "session"; session: S }
  | { kind: "cancelled" }
  /** Native picker cannot run here: the caller should use the browser flow. */
  | { kind: "unavailable"; reason: string }
  /** Something went wrong after the picker; show `message`, offer the browser as a choice. */
  | { kind: "error"; message: string; code: string };

type NativeModule = typeof import("react-native-nitro-google-signin");

let configuredFor: string | null = null;

function loadNative(): NativeModule | null {
  if (Platform.OS !== "android") return null;
  try {
    return require("react-native-nitro-google-signin") as NativeModule;
  } catch {
    return null;
  }
}

/** The web OAuth client the server verifies against (public). Set at build time; else read from google-services.json. */
export function googleWebClientId(): string {
  const v = Constants.expoConfig?.extra?.googleWebClientId;
  return typeof v === "string" && /\.apps\.googleusercontent\.com$/.test(v) ? v : "autoDetect";
}

/** User-facing text for native error codes (the code is kept for support). */
export function describeNativeError(code: string): string {
  switch (code) {
    case "DEVELOPER_ERROR":
      return "Google sign-in is not set up for this app yet (Google Cloud: Android client, package name or SHA-1 does not match). Use the browser or an email code for now.";
    case "ONE_TAP_START_FAILED":
      return "Google could not start sign-in on this phone. Try again, or use the browser.";
    case "IN_PROGRESS":
      return "Google sign-in is already open. Finish or close it, then try again.";
    default:
      return "Google sign-in failed on this phone. Try again, or use the browser.";
  }
}

/** Server reason codes from /api/mobile/auth/google/native → text. */
export function describeServerError(code: string | undefined, fallback?: string): string {
  switch (code) {
    case "wrong_audience":
      return "This app's Google client does not match the server (EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ≠ GOOGLE_CLIENT_ID). Use the browser or an email code for now.";
    case "not_configured":
      return "Google sign-in is not set up on the server yet. Use the browser or an email code.";
    case "email_not_verified":
      return "Your Google account email is not verified with Google.";
    case "expired":
      return "Google sign-in took too long. Please try again.";
    default:
      return fallback || "Google sign-in could not be verified. Please try again.";
  }
}

/**
 * Native sign-in. `exchange` turns the ID token into a session (server call); it returns either a session or
 * a server error `{ code, message }`.
 */
export async function nativeGoogleSignIn<S>(
  exchange: (idToken: string) => Promise<{ session: S } | { code?: string; message?: string }>
): Promise<GoogleOutcome<S>> {
  const g = loadNative();
  if (!g) return { kind: "unavailable", reason: Platform.OS === "android" ? "no_native_module" : "ios" };

  const webClientId = googleWebClientId();
  try {
    if (configuredFor !== webClientId) {
      g.GoogleOneTapSignIn.configure({ webClientId });
      configuredFor = webClientId;
    }
    await g.GoogleOneTapSignIn.checkPlayServices(false);
  } catch {
    // Before any Google UI: no Play services or no client id. The browser can still work.
    return { kind: "unavailable", reason: "play_services_or_config" };
  }

  let idToken: string;
  try {
    const res = await g.GoogleOneTapSignIn.presentExplicitSignIn();
    if (g.isCancelledResponse(res)) return { kind: "cancelled" };
    if (!g.isSuccessResponse(res) || !res.data.idToken) {
      return { kind: "error", code: "NO_ID_TOKEN", message: describeNativeError("NO_ID_TOKEN") };
    }
    idToken = res.data.idToken;
  } catch (e) {
    const code = g.isErrorWithCode(e) ? String(e.code) : "UNKNOWN";
    if (code === g.statusCodes.SIGN_IN_CANCELLED) return { kind: "cancelled" };
    return { kind: "error", code, message: describeNativeError(code) };
  } finally {
    // Our own tokens are used from here; clear Google's local session so the picker shows next time.
    void g.GoogleOneTapSignIn.signOut().catch(() => {});
  }

  const result = await exchange(idToken);
  if ("session" in result) return { kind: "session", session: result.session };
  return { kind: "error", code: result.code || "SERVER", message: describeServerError(result.code, result.message) };
}

/** POST the ID token; maps the response to a session or a coded error. */
export async function postNativeIdToken(idToken: string, deviceLabel: string): Promise<{ data: any } | { code?: string; message?: string }> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/mobile/auth/google/native`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken, deviceLabel }),
    });
  } catch {
    return { code: "OFFLINE", message: "You are offline. Check your connection and try again." };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success || !data.accessToken || !data.refreshToken) {
    return { code: typeof data.code === "string" ? data.code : undefined, message: data.error };
  }
  return { data };
}
