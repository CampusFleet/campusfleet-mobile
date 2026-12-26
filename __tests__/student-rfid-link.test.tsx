/// <reference types="jest" />
/**
 * Student "Link RFID card" (platform docs/DEVICE_SETUP_SPLIT.md, "Student self-link API"): hidden unless eligible
 * (nothing while loading or on errors), "Link RFID card" → POST → "Tap your new card on Bus N's reader now" with a
 * 2-minute countdown and Cancel (DELETE), polling GET every 2 s until linked / expired / CARD_TAKEN; BUS_BUSY and
 * RATE_LIMITED from the POST. The API is mocked at `apiFetch`; no ids are sent.
 */
import type { ReactElement } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { apiFetch } from "@/lib/auth";
import {
  RFID_LINK_INITIAL,
  RFID_LINK_NOTICE_TEXT,
  formatCountdown,
  rfidLinkReducer,
  rfidLinkStatusSchema,
  secondsLeft,
  startErrorCode,
  type RfidLinkState,
} from "@/features/student/rfidLink";

jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, name) => (name === "__esModule" ? true : () => null) }));
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});
jest.mock("@/lib/auth", () => ({ ...jest.requireActual("@/lib/auth"), apiFetch: jest.fn() }));
jest.mock("expo-haptics", () => ({ notificationAsync: jest.fn(() => Promise.resolve()), NotificationFeedbackType: { Success: "success", Error: "error" } }));
jest.mock("expo-location", () => ({ Accuracy: { Balanced: 3 } }));

import { RfidLinkCard, RfidLinkView } from "@/features/student/components/RfidLinkCard";

const fetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;
const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: () => Promise.resolve(body) }) as unknown as Response;
const inTwoMin = () => new Date(Date.now() + 120_000).toISOString();

/** GET answers in order (the last one repeats); POST and DELETE answers fixed per test. */
function server(opts: { gets: (() => Response)[]; post?: () => Response; del?: () => Response }) {
  const calls: { method: string; url: string; body?: unknown }[] = [];
  let i = 0;
  fetchMock.mockImplementation(async (url, init) => {
    const method = (init?.method ?? "GET").toUpperCase();
    calls.push({ method, url: String(url), body: init?.body });
    if (String(url) !== "/api/students/rfid-link") return json({ error: "unexpected" }, 404);
    if (method === "POST") return opts.post ? opts.post() : json({ error: "no" }, 500);
    if (method === "DELETE") return opts.del ? opts.del() : json({ ok: true, cancelled: true });
    const g = opts.gets[Math.min(i++, opts.gets.length - 1)];
    return g();
  });
  return calls;
}

const mount = async (ui: ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return await render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
};

const eligible = (claim: unknown = null) => () => json({ eligible: true, busNumber: "12", claim });

beforeEach(() => fetchMock.mockReset());

describe("rfid link rules", () => {
  it("parses the GET body; anything but eligible true hides the card", () => {
    expect(rfidLinkStatusSchema.parse({ eligible: false })).toEqual({ eligible: false });
    expect(rfidLinkStatusSchema.parse({ eligible: true, busNumber: 12, claim: null })).toEqual({ eligible: true, busNumber: "12", claim: null });
    expect(rfidLinkStatusSchema.parse({ eligible: true, busNumber: "" })).toEqual({ eligible: false });
    const c = rfidLinkStatusSchema.parse({ eligible: true, busNumber: "7", claim: { state: "failed", expiresAt: "x", reason: "CARD_TAKEN" } });
    expect(c).toMatchObject({ claim: { state: "failed", reason: "CARD_TAKEN" } });
  });

  it("maps POST refusals by status", () => {
    expect(startErrorCode(409)).toBe("BUS_BUSY");
    expect(startErrorCode(429)).toBe("RATE_LIMITED");
    expect(startErrorCode(403)).toBe("NOT_ELIGIBLE");
    expect(startErrorCode(0)).toBe("ERROR");
  });

  it("moves through the states like the website", () => {
    const status = (s: unknown) => ({ type: "status" as const, status: { ok: true as const, ...(s as { eligible: false }) } });
    let st: RfidLinkState = rfidLinkReducer(RFID_LINK_INITIAL, { type: "status", status: { ok: false } });
    expect(st.kind).toBe("hidden");
    st = rfidLinkReducer(st, status({ eligible: true, busNumber: "12", claim: null }));
    expect(st).toEqual({ kind: "idle", busNumber: "12", notice: null });
    st = rfidLinkReducer(st, { type: "started", busNumber: "12", expiresAt: "2030-01-01T00:00:00Z" });
    expect(st.kind).toBe("waiting");
    // A failed poll keeps the wait.
    expect(rfidLinkReducer(st, { type: "status", status: { ok: false } }).kind).toBe("waiting");
    // The card was saved, so the student is no longer eligible: linked.
    expect(rfidLinkReducer(st, status({ eligible: false }))).toEqual({ kind: "linked", busNumber: "12" });
    expect(rfidLinkReducer(st, status({ eligible: true, busNumber: "12", claim: { state: "expired", expiresAt: "x" } }))).toMatchObject({ notice: "expired" });
    expect(rfidLinkReducer(st, { type: "timedOut" })).toMatchObject({ kind: "idle", notice: "expired" });
    expect(rfidLinkReducer(st, { type: "cancelled" })).toEqual({ kind: "idle", busNumber: "12", notice: null });
    expect(rfidLinkReducer({ kind: "idle", busNumber: "12", notice: null }, { type: "startFailed", code: "NOT_ELIGIBLE" }).kind).toBe("hidden");
  });

  it("counts down from 2:00", () => {
    const now = Date.parse("2030-01-01T00:00:00Z");
    expect(formatCountdown(secondsLeft("2030-01-01T00:02:00Z", now))).toBe("2:00");
    expect(formatCountdown(secondsLeft("2030-01-01T00:00:05Z", now))).toBe("0:05");
    expect(secondsLeft("2029-01-01T00:00:00Z", now)).toBe(0);
    expect(secondsLeft("bad", now)).toBe(0);
  });
});

describe("RfidLinkCard", () => {
  it("renders nothing while loading, when not eligible and on errors", async () => {
    let resolve: (r: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise<Response>((r) => (resolve = r)));
    const { toJSON, unmount } = await mount(<RfidLinkCard />);
    expect(toJSON()).toBeNull();
    await act(async () => resolve(json({ eligible: false })));
    expect(toJSON()).toBeNull();
    await unmount();

    fetchMock.mockReset();
    server({ gets: [() => json({ error: "Students only." }, 403)] });
    const second = await mount(<RfidLinkCard />);
    await act(async () => {});
    expect(second.toJSON()).toBeNull();
  });

  it("links a card: start, wait with countdown, poll every 2 s, then linked", async () => {
    const calls = server({
      gets: [eligible(), eligible({ state: "waiting", expiresAt: inTwoMin() }), eligible({ state: "linked", expiresAt: inTwoMin() })],
      post: () => json({ ok: true, busNumber: "12", expiresAt: inTwoMin() }),
    });
    await mount(<RfidLinkCard />);
    expect(await screen.findByText("Link your RFID card")).toBeTruthy();
    expect(screen.getByText("RFID is on for Bus 12. Link a new card to yourself.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Link RFID card" }));
    expect(await screen.findByText("Tap your new card on Bus 12's reader now")).toBeTruthy();
    expect(screen.getByLabelText(/^Time left (2:00|1:59)$/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel linking the card" })).toBeTruthy();
    // POST has no body: the student comes from the session.
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.body).toBeUndefined();
    await waitFor(() => expect(screen.getByText("Card linked. Tap it on the reader when you board.")).toBeTruthy(), { timeout: 6000 });
    expect(calls.filter((c) => c.method === "GET").length).toBeGreaterThanOrEqual(3);
  }, 15_000);

  it("cancels the wait", async () => {
    const calls = server({ gets: [eligible()], post: () => json({ ok: true, busNumber: "12", expiresAt: inTwoMin() }) });
    await mount(<RfidLinkCard />);
    await fireEvent.press(await screen.findByRole("button", { name: "Link RFID card" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Cancel linking the card" }));
    expect(await screen.findByRole("button", { name: "Link RFID card" })).toBeTruthy();
    expect(calls.some((c) => c.method === "DELETE")).toBe(true);
  });

  it.each([
    [409, { error: "busy", code: "BUS_BUSY" }, RFID_LINK_NOTICE_TEXT.BUS_BUSY],
    [429, { error: "slow down", code: "RATE_LIMITED" }, RFID_LINK_NOTICE_TEXT.RATE_LIMITED],
  ])("shows a refused start (%s)", async (status, body, text) => {
    server({ gets: [eligible()], post: () => json(body, status) });
    await mount(<RfidLinkCard />);
    await fireEvent.press(await screen.findByRole("button", { name: "Link RFID card" }));
    expect(await screen.findByText(text)).toBeTruthy();
    const retry = screen.getByRole("button", { name: "Try linking the card again" });
    expect(Boolean(retry.props.accessibilityState?.disabled)).toBe(status === 429);
  });

  it("shows an expired claim with Try again", async () => {
    server({ gets: [eligible({ state: "expired", expiresAt: inTwoMin() })] });
    await mount(<RfidLinkCard />);
    expect(await screen.findByText("No card was tapped. Try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try linking the card again" })).toBeTruthy();
  });

  it("renders the CARD_TAKEN notice", async () => {
    await render(<RfidLinkView state={{ kind: "idle", busNumber: "12", notice: "CARD_TAKEN" }} />);
    expect(screen.getByText("Card not linked")).toBeTruthy();
    expect(screen.getByText(RFID_LINK_NOTICE_TEXT.CARD_TAKEN)).toBeTruthy();
  });
});
