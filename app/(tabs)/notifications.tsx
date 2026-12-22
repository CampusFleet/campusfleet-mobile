import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  isRead?: boolean;
  createdAt?: string;
}

export default function NotificationsScreen() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/notifications?audience=all");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setItems(Array.isArray(data.notifications) ? data.notifications : Array.isArray(data.items) ? data.items : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markAll = async () => {
    await apiFetch("/api/notifications", {
      method: "PATCH",
      body: JSON.stringify({ all: true, audience: "all" }),
    });
    setItems((prev) => prev.map((x) => ({ ...x, isRead: true })));
  };

  return (
    <View style={styles.root}>
      {items.some((x) => !x.isRead) ? (
        <Pressable onPress={() => void markAll()} style={styles.markAllBtn}>
          <Text style={styles.markAllText}>Mark all read</Text>
        </Pressable>
      ) : null}
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={BRAND_COLOR} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No alerts yet</Text>
            <Text style={styles.emptyText}>Bus changes, seat reminders, and updates appear here.</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={[styles.card, !item.isRead && styles.unread]}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.body}>{item.message}</Text>
            {item.createdAt ? (
              <Text style={styles.time}>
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
  markAllBtn: { alignSelf: "flex-end", paddingHorizontal: 16, paddingVertical: 10 },
  markAllText: { color: BRAND_COLOR, fontWeight: "700", fontSize: 13 },
  list: { padding: 16, gap: 10 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    gap: 4,
  },
  unread: { borderColor: "#c4b5fd", backgroundColor: "#faf5ff" },
  title: { fontSize: 14, fontWeight: "700", color: "#111827" },
  body: { fontSize: 13, color: "#4b5563", lineHeight: 18 },
  time: { fontSize: 11, color: "#9ca3af", marginTop: 2 },
  empty: { alignItems: "center", paddingTop: 60, gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: "#111827" },
  emptyText: { fontSize: 13, color: "#6b7280", textAlign: "center" },
});
