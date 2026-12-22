import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Location from "expo-location";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";
import type { ChatConversation, ChatMessage } from "@/lib/types";

export default function ChatScreen() {
  const { contentMaxWidth } = useResponsiveLayout();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [active, setActive] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busNotice, setBusNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const loadConversations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/chat/conversations");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setConversations(Array.isArray(data.conversations) ? data.conversations : []);
        if (typeof data.busNotice === "string" && data.busNotice) setBusNotice(data.busNotice);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMessages = useCallback(async (conversationId: string) => {
    const res = await apiFetch(`/api/chat/messages?conversationId=${encodeURIComponent(conversationId)}`);
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      setMessages(Array.isArray(data.messages) ? data.messages : []);
    }
  }, []);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!active) return;
    void loadMessages(active.id);
    const t = setInterval(() => void loadMessages(active.id), 10_000);
    return () => clearInterval(t);
  }, [active, loadMessages]);

  const sendMessage = async () => {
    if (!active || !draft.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiFetch("/api/chat/messages", {
        method: "POST",
        body: JSON.stringify({ conversationId: active.id, text: draft.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.message) {
        setDraft("");
        setMessages((prev) => [...prev, data.message as ChatMessage]);
      }
    } finally {
      setSending(false);
    }
  };

  const shareLocation = async () => {
    if (!active || sending) return;
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return;
    setSending(true);
    try {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const res = await apiFetch("/api/chat/messages", {
        method: "POST",
        body: JSON.stringify({
          conversationId: active.id,
          location: {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyM: pos.coords.accuracy ?? undefined,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.message) {
        setMessages((prev) => [...prev, data.message as ChatMessage]);
      }
    } finally {
      setSending(false);
    }
  };

  if (active) {
    const title = active.name || active.title || "Chat";
    return (
      <KeyboardAvoidingView
        style={[styles.root, contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={90}
      >
        <View style={styles.threadHeader}>
          <Pressable onPress={() => setActive(null)} style={styles.backBtn}>
            <Text style={styles.backText}>← Chats</Text>
          </Pressable>
          <Text style={styles.threadTitle} numberOfLines={1}>
            {title}
          </Text>
        </View>

        <FlatList
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.msgList}
          renderItem={({ item }) => (
            <View style={[styles.bubble, item.mine ? styles.bubbleMine : styles.bubbleOther]}>
              {!item.mine ? <Text style={styles.sender}>{item.senderName}</Text> : null}
              <Text style={[styles.msgText, item.mine && styles.msgTextMine]}>{item.text}</Text>
              {item.poll?.options?.length ? (
                <View style={styles.pollBox}>
                  {item.poll.options.map((opt) => (
                    <Text key={opt.id} style={[styles.pollOpt, item.mine && styles.msgTextMine]}>
                      • {opt.text} ({opt.votes ?? 0})
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
          )}
          ListEmptyComponent={<Text style={styles.emptyText}>No messages yet.</Text>}
        />

        <View style={styles.composer}>
          <Pressable onPress={() => void shareLocation()} style={styles.locBtn}>
            <Text style={styles.locText}>Pin</Text>
          </Pressable>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Write a message…"
            placeholderTextColor="#9ca3af"
            style={styles.input}
          />
          <Pressable onPress={() => void sendMessage()} disabled={sending} style={styles.sendBtn}>
            {sending ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.sendText}>Send</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={[styles.root, contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null]}>
      {busNotice ? (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{busNotice}</Text>
        </View>
      ) : null}
      <FlatList
        data={conversations}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadConversations()} tintColor={BRAND_COLOR} />}
        ListEmptyComponent={<Text style={styles.emptyText}>No transit chat groups yet.</Text>}
        renderItem={({ item }) => (
          <Pressable onPress={() => setActive(item)} style={styles.convCard}>
            <View style={styles.convTop}>
              <Text style={styles.convName} numberOfLines={1}>
                {item.name || item.title || "Group chat"}
              </Text>
              {item.unreadCount ? (
                <View style={styles.unreadPill}>
                  <Text style={styles.unreadText}>{item.unreadCount}</Text>
                </View>
              ) : null}
            </View>
            {item.lastMessageText ? (
              <Text style={styles.convPreview} numberOfLines={1}>
                {item.lastMessageText}
              </Text>
            ) : null}
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { padding: 16, gap: 10 },
  noticeBox: { marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: "#ede9fe" },
  noticeText: { color: "#5b21b6", fontSize: 12, fontWeight: "700" },
  convCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    gap: 4,
  },
  convTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  convName: { flex: 1, fontSize: 15, fontWeight: "700", color: "#111827" },
  convPreview: { fontSize: 13, color: "#6b7280" },
  unreadPill: { backgroundColor: BRAND_COLOR, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  unreadText: { color: "#ffffff", fontSize: 11, fontWeight: "800" },
  threadHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  backBtn: { paddingVertical: 4, paddingRight: 6 },
  backText: { color: BRAND_COLOR, fontWeight: "700", fontSize: 14 },
  threadTitle: { flex: 1, fontSize: 16, fontWeight: "800", color: "#111827" },
  msgList: { padding: 14, gap: 8 },
  bubble: { maxWidth: "82%", borderRadius: 14, padding: 11, gap: 2 },
  bubbleMine: { alignSelf: "flex-end", backgroundColor: BRAND_COLOR },
  bubbleOther: { alignSelf: "flex-start", backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e5e7eb" },
  sender: { fontSize: 11, fontWeight: "700", color: BRAND_COLOR },
  msgText: { fontSize: 14, color: "#111827", lineHeight: 19 },
  msgTextMine: { color: "#ffffff" },
  pollBox: { marginTop: 4, gap: 2 },
  pollOpt: { fontSize: 12, color: "#374151" },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
  },
  locBtn: { paddingHorizontal: 10, paddingVertical: 9, borderRadius: 10, backgroundColor: "#ede9fe" },
  locText: { color: BRAND_COLOR, fontWeight: "700", fontSize: 12 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: "#111827",
    backgroundColor: "#f9fafb",
  },
  sendBtn: { backgroundColor: BRAND_COLOR, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  sendText: { color: "#ffffff", fontWeight: "700", fontSize: 13 },
  emptyText: { textAlign: "center", color: "#6b7280", paddingTop: 40, fontSize: 13 },
});
