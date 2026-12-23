/**
 * Screen-level building blocks for rebuilt screens (Phase 1+).
 *
 * - `Screen`: the scroll container. Content insets follow the native header and tab bar (iOS 26 glass header),
 *   pull-to-refresh wires to TanStack Query, and content is capped at 720 pt so tablets and desktop windows read
 *   like a page, not a stretched phone.
 * - `QueryState`: one pattern for loading / error / offline on every screen. Cached data stays visible offline with
 *   "Last updated" instead of an error.
 * - `ListRow`: 44 pt+ tappable row with label, hint and chevron, for menus and lists.
 */
import { useCallback, useState, type ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { ChevronRight, CloudOff, RefreshCw } from "lucide-react-native";
import type { UseQueryResult } from "@tanstack/react-query";
import { isApiError } from "@/api/client";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { Alert, Button } from "./index";

export const CONTENT_MAX_WIDTH = 720;

export function Screen({
  children,
  onRefresh,
  contentStyle,
  scroll = true,
}: {
  children: ReactNode;
  /** Pull-to-refresh. Pass `() => query.refetch()` (or several with Promise.all). */
  onRefresh?: () => Promise<unknown>;
  contentStyle?: StyleProp<ViewStyle>;
  scroll?: boolean;
}) {
  const { colors } = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);
  const inner = <View style={[styles.content, contentStyle]}>{children}</View>;
  if (!scroll) return <View style={[styles.fill, { backgroundColor: colors.background }]}>{inner}</View>;
  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined}
    >
      {inner}
    </ScrollView>
  );
}

/** Grey placeholder blocks shaped like the content, shown on first load (never a bare spinner). */
export function Skeleton({ lines = 3, height = 72 }: { lines?: number; height?: number }) {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar" style={{ gap: SPACING.md }}>
      {Array.from({ length: lines }).map((_, i) => (
        <View key={i} style={{ height, borderRadius: RADII.card, backgroundColor: colors.subtle }} />
      ))}
    </View>
  );
}

function formatUpdated(ts: number): string {
  if (!ts) return "";
  const mins = Math.round((Date.now() - ts) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  return new Date(ts).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/**
 * Renders `children(data)` when the query has data; otherwise a skeleton, or the server's error with "Try again".
 * When a refetch fails but cached data exists, the data stays and a small "offline, last updated" note shows.
 */
export function QueryState<T>({
  query,
  children,
  skeleton,
  empty,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
  skeleton?: ReactNode;
  /** Shown when this returns a node for the loaded data (e.g. an EmptyState for an empty list). */
  empty?: (data: T) => ReactNode | null;
}) {
  const { colors } = useTheme();
  if (query.data !== undefined) {
    const stale = query.isError || (query.fetchStatus === "paused" && query.isStale);
    const emptyNode = empty?.(query.data) ?? null;
    return (
      <>
        {stale ? (
          <View style={styles.staleRow} accessibilityRole="text">
            <CloudOff size={14} color={colors.mutedForeground} />
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
              Offline. Last updated {formatUpdated(query.dataUpdatedAt)}.
            </Text>
          </View>
        ) : null}
        {emptyNode ?? children(query.data)}
      </>
    );
  }
  if (query.isError) {
    const offline = isApiError(query.error) && query.error.offline;
    return (
      <View style={{ gap: SPACING.md }}>
        <Alert tone={offline ? "warning" : "danger"} title={offline ? "You are offline" : "Could not load"}>
          {query.error instanceof Error ? query.error.message : "Something went wrong."}
        </Alert>
        <Button variant="secondary" label="Try again" icon={<RefreshCw size={16} color={colors.primary} />} onPress={() => void query.refetch()} />
      </View>
    );
  }
  return <>{skeleton ?? <Skeleton />}</>;
}

export function ListRow({
  label,
  hint,
  icon,
  right,
  onPress,
  accessibilityHint,
}: {
  label: string;
  hint?: string;
  icon?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  accessibilityHint?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.subtle : colors.card, borderColor: colors.border }]}
    >
      {icon ? <View style={[styles.rowIcon, { backgroundColor: colors.brandSoft }]}>{icon}</View> : null}
      <View style={styles.rowText}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
          {label}
        </Text>
        {hint ? (
          <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={2}>
            {hint}
          </Text>
        ) : null}
      </View>
      {right}
      {onPress ? <ChevronRight size={18} color={colors.mutedForeground} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { width: "100%", maxWidth: CONTENT_MAX_WIDTH, alignSelf: "center", padding: SPACING.lg, gap: SPACING.lg, paddingBottom: 32 },
  staleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: SPACING.md, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, borderRadius: RADII.card, borderWidth: 1 },
  rowIcon: { width: 36, height: 36, borderRadius: RADII.control, alignItems: "center", justifyContent: "center" },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
});
