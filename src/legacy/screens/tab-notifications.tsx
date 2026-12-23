import { useCallback, useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Bell, CheckCheck } from "lucide-react-native";
import { OfflineBanner } from "@/components/OfflineBanner";
import { Button, EmptyState } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { useResponsiveLayout } from "@/lib/layout";
import { readCache, writeCache } from "@/lib/offline-store";
import { isLikelyOfflineError } from "@/lib/sync";
import { useTheme } from "@/lib/theme-context";
import type { NotificationItem } from "@/lib/types";

export default function NotificationsScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);

  const hydrate = useCallback(async () => {
    if (!user?.id) return;
    const cached = await readCache<NotificationItem[]>(user.id, "notifications");
    if (cached) {
      setItems(cached.data);
      setSavedAt(cached.savedAt);
    }
  }, [user?.id]);

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const res = await apiFetch("/api/notifications?audience=all");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        const list = Array.isArray(data.notifications)
          ? data.notifications
          : Array.isArray(data.items)
            ? data.items
            : [];
        setItems(list);
        setOffline(false);
        setSavedAt(await writeCache(user.id, "notifications", list));
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) setOffline(true);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void hydrate().then(() => load());
  }, [hydrate, load]);

  const markAll = async () => {
    if (!user?.id) return;
    const res = await apiFetch("/api/notifications", {
      method: "PATCH",
      body: JSON.stringify({ all: true, audience: "all" }),
    }).catch(() => null);
    if (!res?.ok) {
      setOffline(true);
      return;
    }
    const next = items.map((x) => ({ ...x, isRead: true }));
    setItems(next);
    await writeCache(user.id, "notifications", next);
  };

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: colors.background },
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
    >
      <View style={styles.bannerPad}>
        <OfflineBanner offline={offline} savedAt={savedAt} onSync={() => void load()} syncing={loading} />
      </View>

      {items.some((x) => !x.isRead) && !offline ? (
        <View style={styles.topAction}>
          <Button
            variant="ghost"
            label="Mark all read"
            icon={<CheckCheck size={16} color={colors.primary} />}
            onPress={() => void markAll()}
          />
        </View>
      ) : null}

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.primary} />
        }
        ListEmptyComponent={
          <EmptyState
            icon={<Bell size={26} color={colors.mutedForeground} />}
            title="No alerts yet"
            description="Bus changes, seat reminders, and updates appear here."
          />
        }
        renderItem={({ item }) => (
          <View
            style={[
              styles.card,
              {
                backgroundColor: item.isRead ? colors.card : colors.brandSoft,
                borderColor: item.isRead ? colors.border : colors.brandBorder,
              },
            ]}
          >
            <View style={styles.row}>
              {!item.isRead ? <View style={[styles.unreadDot, { backgroundColor: colors.primary }]} /> : null}
              <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{item.title}</Text>
            </View>
            <Text style={[TYPE.body, { fontSize: 13, color: colors.mutedForeground }]}>{item.message}</Text>
            {item.createdAt ? (
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                {new Date(item.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
              </Text>
            ) : null}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bannerPad: { paddingHorizontal: 16, paddingTop: 12 },
  topAction: { alignItems: "flex-end", paddingHorizontal: 12, paddingTop: 4 },
  list: { padding: 16, gap: 10 },
  card: {
    borderRadius: RADII.card,
    padding: 14,
    borderWidth: 1,
    gap: 4,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
});
