/// <reference types="jest" />
jest.mock("react-native-nitro-google-signin", () => {
  const state: any = { res: null, err: null };
  return {
    __state: state,
    statusCodes: { SIGN_IN_CANCELLED: "SIGN_IN_CANCELLED", DEVELOPER_ERROR: "DEVELOPER_ERROR" },
    GoogleOneTapSignIn: {
      configure: jest.fn(),
      checkPlayServices: jest.fn(() => Promise.resolve()),
      presentExplicitSignIn: jest.fn(() => (state.err ? Promise.reject(state.err) : Promise.resolve(state.res))),
      signOut: jest.fn(() => Promise.resolve()),
    },
    isCancelledResponse: (r: any) => r?.type === "cancelled",
    isSuccessResponse: (r: any) => r?.type === "success",
    isErrorWithCode: (e: any) => Boolean(e?.code),
  };
});
jest.mock("react-native", () => ({ Platform: { OS: "android" } }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { extra: { googleWebClientId: "1-web.apps.googleusercontent.com" } } } }));
import { nativeGoogleSignIn } from "@/lib/google-signin";
const g = require("react-native-nitro-google-signin");

describe("native Google sign-in pipeline", () => {
  beforeEach(() => { g.__state.res = null; g.__state.err = null; });
  it("returns the session when the server accepts the token", async () => {
    g.__state.res = { type: "success", data: { idToken: "tok" } };
    const ex = jest.fn(async () => ({ session: { ok: 1 } }));
    expect(await nativeGoogleSignIn(ex)).toEqual({ kind: "session", session: { ok: 1 } });
    expect(ex).toHaveBeenCalledWith("tok");
    expect(g.GoogleOneTapSignIn.configure).toHaveBeenCalledWith({ webClientId: "1-web.apps.googleusercontent.com" });
  });
  it("never falls back to the browser after the picker: errors are returned", async () => {
    g.__state.err = { code: "DEVELOPER_ERROR" };
    const r = await nativeGoogleSignIn(async () => ({ session: 1 }));
    expect(r).toMatchObject({ kind: "error", code: "DEVELOPER_ERROR" });
    g.__state.err = null;
    g.__state.res = { type: "success", data: { idToken: "tok" } };
    expect(await nativeGoogleSignIn(async () => ({ code: "wrong_audience" }))).toMatchObject({ kind: "error", code: "wrong_audience" });
  });
  it("treats cancel as cancel", async () => {
    g.__state.res = { type: "cancelled" };
    expect(await nativeGoogleSignIn(async () => ({ session: 1 }))).toEqual({ kind: "cancelled" });
  });
  it("uses the browser only when the picker cannot start", async () => {
    g.GoogleOneTapSignIn.checkPlayServices.mockImplementationOnce(() => Promise.reject(new Error("no play")));
    expect(await nativeGoogleSignIn(async () => ({ session: 1 }))).toMatchObject({ kind: "unavailable" });
  });
});
