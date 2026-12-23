/**
 * Razorpay payment links from the app (web: components/portal/payments/usePayments.ts, "payment links only").
 *
 * The link opens in the in-app browser. Razorpay sends the student back to the website page, which the app
 * cannot read, so when the browser closes the app asks the server to check the student's own unfinished links
 * (POST /api/students/payments/sync, the same check the web runs when a page opens). Nothing is lost if the
 * student closes the browser early: the next sync (on opening Plan, Wallet or My Commute) counts it.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import * as WebBrowser from "expo-web-browser";
import { api } from "@/api/client";
import { formatRupees } from "@/lib/format";
import { useRefreshAccess } from "./api";

export const MIN_TOPUP_RUPEES = 50;
export const MAX_TOPUP_RUPEES = 5000;

export type PaymentPurpose = "WALLET_TOPUP" | "RIDE_PAYMENT" | "PASS_TOPUP";

export interface SyncResult {
  purpose?: string;
  amountPaise?: number;
  activated?: boolean;
  ride?: string | null;
  passError?: string | null;
}

/** Message for a confirmed payment (same words as the web). */
export function paymentMessage(r: SyncResult): string {
  const amount = formatRupees(r.amountPaise || 0);
  if (r.purpose === "PASS_TOPUP") {
    return r.activated ? `Payment of ${amount} received. Your semester pass is active.` : `${amount} is in your wallet, but the pass was not bought. ${r.passError || "Try again from Plan."}`;
  }
  if (r.purpose === "WALLET_TOPUP") return `${amount} added to your wallet.`;
  if (r.purpose === "RIDE_PAYMENT") {
    if (r.ride === "PAID") return `Ride paid (${amount}). Your bus details are on My Commute.`;
    if (r.ride === "RELEASED") return `Booking had closed, so ${amount} is in your wallet for your next ride.`;
    return `${amount} is in your wallet.`;
  }
  return r.activated ? "Payment received. Your bus pass is active." : `Payment of ${amount} received.`;
}

/** Whole rupees within the top-up limits, else an error message. */
export function checkTopupRupees(value: string): { ok: true; rupees: number } | { ok: false; error: string } {
  const n = Number(value.trim());
  if (!Number.isInteger(n) || n < MIN_TOPUP_RUPEES || n > MAX_TOPUP_RUPEES) {
    return { ok: false, error: `Enter a whole amount from ₹${MIN_TOPUP_RUPEES} to ₹${MAX_TOPUP_RUPEES}.` };
  }
  return { ok: true, rupees: n };
}

export function topupPrefillRupees(shortPaise: number | null | undefined): number {
  const r = Math.ceil((Number(shortPaise) || 0) / 100);
  return Math.min(MAX_TOPUP_RUPEES, Math.max(MIN_TOPUP_RUPEES, r));
}

async function syncPayments(): Promise<SyncResult[]> {
  try {
    const d = await api.post<{ results?: SyncResult[] }>("/api/students/payments/sync");
    return d.results || [];
  } catch {
    return [];
  }
}

/**
 * `pay(body)` opens a Razorpay link and checks the result when the browser closes; `notices` are the confirmed
 * payments to show. On mount it runs one quiet check (like the web's usePaymentSync).
 */
export function usePayments() {
  const refresh = useRefreshAccess();
  const [notices, setNotices] = useState<string[]>([]);
  const [paying, setPaying] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  const check = useCallback(async () => {
    setChecking(true);
    const results = await syncPayments();
    if (!mounted.current) return;
    setChecking(false);
    if (results.length) {
      setNotices(results.map(paymentMessage));
      await refresh();
    }
  }, [refresh]);

  useEffect(() => {
    mounted.current = true;
    void check();
    return () => {
      mounted.current = false;
    };
  }, [check]);

  const pay = useCallback(
    async (tag: string, body: { purpose?: PaymentPurpose; amountRupees?: number; callbackPath: string }) => {
      setPaying(tag);
      setError(null);
      try {
        const d = await api.post<{ short_url?: string }>("/api/payments/razorpay/create-link", body);
        if (!d.short_url) throw new Error("Could not start the payment.");
        await WebBrowser.openBrowserAsync(d.short_url);
        const results = await syncPayments();
        if (results.length) setNotices(results.map(paymentMessage));
        else {
          setNotices(["We are checking your payment. If you paid, it shows here within a few minutes. Check before paying twice."]);
          // The server checks at most once every 30 s per student: look again once that window has passed.
          setTimeout(() => mounted.current && void check(), 31_000);
        }
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not start the payment.");
      } finally {
        if (mounted.current) setPaying(null);
      }
    },
    [refresh, check]
  );

  return { pay, paying, checking, check, notices, error, clearNotices: () => setNotices([]) };
}
