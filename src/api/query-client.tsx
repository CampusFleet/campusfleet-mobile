/**
 * Server state for every screen: TanStack Query with an on-device cache.
 *
 * - Cache is persisted to SQLite (`expo-sqlite/kv-store`) per signed-in user, so the pass, today's ride and the
 *   crew manifest open instantly and stay readable offline. Signing out drops it (`clearQueryCache`).
 * - Online state comes from expo-network; app focus comes from AppState, so data refetches when the phone
 *   reconnects or the app returns to the foreground (like the web's visibilitychange refresh).
 * - 4xx errors are not retried (the server said no); network errors and 5xx retry twice.
 */
import React, { useEffect, useMemo } from "react";
import { AppState, Platform } from "react-native";
import { QueryClient, focusManager, onlineManager } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { addNetworkStateListener } from "expo-network";
import Storage from "expo-sqlite/kv-store";
import { isApiError } from "./client";

const CACHE_VERSION = "v1";
const cacheKey = (userId: string) => `cf-query-cache-${CACHE_VERSION}-${userId}`;
const DAY = 24 * 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: DAY,
      networkMode: "offlineFirst",
      retry: (count, error) => !(isApiError(error) && error.status >= 400 && error.status < 500) && count < 2,
    },
    mutations: { networkMode: "online", retry: false },
  },
});

// Phones only. On web (and when the release build evaluates routes in Node for the server manifest) TanStack Query
// keeps its default browser online/offline listener; expo-network's web module touches `window` at subscribe time.
if (Platform.OS !== "web") {
  onlineManager.setEventListener((setOnline) => {
    const sub = addNetworkStateListener((s) => setOnline(s.isConnected !== false && s.isInternetReachable !== false));
    return () => sub.remove();
  });
}

function useAppFocus() {
  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = AppState.addEventListener("change", (s) => focusManager.setFocused(s === "active"));
    return () => sub.remove();
  }, []);
}

export function QueryProvider({ userId, children }: { userId: string | null; children: React.ReactNode }) {
  useAppFocus();
  const persister = useMemo(
    () =>
      userId && Platform.OS !== "web"
        ? createAsyncStoragePersister({ storage: Storage, key: cacheKey(userId), throttleTime: 1000 })
        : null,
    [userId]
  );
  if (!persister) {
    return <PersistQueryClientProvider client={queryClient} persistOptions={{ persister: noopPersister, maxAge: 0 }}>{children}</PersistQueryClientProvider>;
  }
  return (
    <PersistQueryClientProvider
      key={userId ?? "anon"}
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: 7 * DAY,
        buster: CACHE_VERSION,
        // Only cache successful reads; never persist errors or in-flight state.
        dehydrateOptions: { shouldDehydrateQuery: (q) => q.state.status === "success" && q.meta?.persist !== false },
      }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}

const noopPersister = {
  persistClient: async () => {},
  restoreClient: async () => undefined,
  removeClient: async () => {},
};

/** Drop all cached server data (memory and disk). Call on sign-out. */
export async function clearQueryCache(userId: string | null | undefined) {
  queryClient.clear();
  if (userId && Platform.OS !== "web") await Storage.removeItem(cacheKey(userId)).catch(() => {});
}
