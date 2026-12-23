/**
 * Hide the bottom tab bar while a screen is focused (chat threads, like WhatsApp: the composer sits on the bottom
 * edge). Several screens may ask at once, so it is a counter. Read by PortalTabs.
 */
import { useCallback, useSyncExternalStore } from "react";
import { useFocusEffect } from "expo-router";

let hiders = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useTabBarHidden(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => hiders > 0,
    () => false
  );
}

/** Call in a screen: the tab bar is hidden while this screen is focused. */
export function useHideTabBar() {
  useFocusEffect(
    useCallback(() => {
      hiders += 1;
      emit();
      return () => {
        hiders = Math.max(0, hiders - 1);
        emit();
      };
    }, [])
  );
}
