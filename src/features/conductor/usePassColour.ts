/**
 * The bus pass colour of this second (platform src/lib/boarding/use-pass-colour.ts). Every student's pass and the
 * conductor's Scan button show the same shade in the same second: a quick visual check (the signed QR is the real
 * check). The feed covers the next 180 s and is refreshed every minute; without it the colour is null ("check off").
 */
import { useEffect, useState } from "react";
import { useIsFocused } from "expo-router";
import { usePassColourFeed } from "@/features/crew/api";
import type { PassColourFeed } from "@/features/crew/schemas";

/** Dark text on every pass shade (contrast >= 4.5:1, platform pass-colour-shared PASS_TEXT). */
export const PASS_TEXT = "#111827";

export function clockOffsetMs(serverNow: number, sentAt: number, receivedAt: number): number {
  return sentAt + (receivedAt - sentAt) / 2 - serverNow;
}

export function colourAt(feed: PassColourFeed | null | undefined, phoneNowMs: number, offsetMs: number): string | null {
  if (!feed) return null;
  const i = Math.floor((phoneNowMs - offsetMs) / 1000) - feed.from;
  return i >= 0 && i < feed.colours.length ? feed.colours[i] : null;
}

export function usePassColour(): string | null {
  const focused = useIsFocused();
  const q = usePassColourFeed(focused);
  const [colour, setColour] = useState<string | null>(null);
  useEffect(() => {
    if (!focused || !q.data) {
      setColour(null);
      return;
    }
    const { feed, sentAt, receivedAt } = q.data;
    const offset = clockOffsetMs(feed.serverNow, sentAt, receivedAt);
    const tick = () => setColour(colourAt(feed, Date.now(), offset));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [focused, q.data]);
  return colour;
}
