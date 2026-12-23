import { useCallback, useEffect, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Location from "expo-location";
import { ArrowLeft, MapPin, MessageSquare, Send } from "lucide-react-native";
import * as Haptics from "expo-haptics";
import { Alert, Badge, EmptyState, IconButton, Input } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";
import type { ChatConversation, ChatMessage } from "@/lib/types";

export default function ChatScreen() {
  const { colors } = useTheme();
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

  const votePoll = async (messageId: string, optionId: string) => {
    try {
      const res = await apiFetch("/api/chat/polls", {
        method: "POST",
        body: JSON.stringify({ messageId, optionId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.poll) {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, poll: data.poll } : m))
        );
      }
    } catch {
      // ignore blip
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
        style={[
          styles.root,
          { backgroundColor: colors.background },
          contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
        ]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={90}
      >
        <View style={[styles.threadHeader, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <IconButton
            label="Back to chats"
            variant="ghost"
            onPress={() => setActive(null)}
            icon={<ArrowLeft size={20} color={colors.foreground} />}
          />
          <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]} numberOfLines={1}>
            {title}
          </Text>
        </View>

        <FlatList
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.msgList}
          renderItem={({ item }) => (
            <View
              style={[
                styles.bubble,
                item.mine
                  ? { alignSelf: "flex-end", backgroundColor: colors.primary }
                  : {
                      alignSelf: "flex-start",
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                      borderWidth: 1,
                    },
              ]}
            >
              {!item.mine ? (
                <Text style={[TYPE.labelStrong, { color: colors.primary }]}>{item.senderName}</Text>
              ) : null}
              <Text
                style={[
                  TYPE.body,
                  { color: item.mine ? colors.primaryForeground : colors.foreground },
                ]}
              >
                {item.text}
              </Text>
              {item.poll?.options?.length ? (
                <View style={styles.pollBox}>
                  {item.poll.question ? (
                    <Text
                      style={[
                        TYPE.labelStrong,
                        { color: item.mine ? colors.primaryForeground : colors.foreground, marginBottom: 2 },
                      ]}
                    >
                      {item.poll.question}
                    </Text>
                  ) : null}
                  {item.poll.options.map((opt) => {
                    const total = Math.max(
                      1,
                      item.poll?.totalVotes ??
                        item.poll!.options.reduce((sum, o) => sum + (o.votes ?? 0), 0)
                    );
                    const pct = Math.round(((opt.votes ?? 0) / total) * 100);
                    return (
                      <Pressable
                        key={opt.id}
                        accessibilityRole="button"
                        onPress={() => void votePoll(item.id, opt.id)}
                        style={[
                          styles.pollOptBtn,
                          {
                            borderColor: item.mine ? "rgba(255,255,255,0.4)" : colors.border,
                            backgroundColor: item.mine ? "rgba(255,255,255,0.14)" : colors.subtle,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            TYPE.labelStrong,
                            { flex: 1, color: item.mine ? colors.primaryForeground : colors.foreground },
                          ]}
                        >
                          {opt.text}
                        </Text>
                        <Text
                          style={[
                            TYPE.label,
                            {
                              color: item.mine ? colors.primaryForeground : colors.mutedForeground,
                              fontVariant: ["tabular-nums"],
                            },
                          ]}
                        >
                          {opt.votes ?? 0} ({pct}%)
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          )}
          ListEmptyComponent={
            <EmptyState
              icon={<MessageSquare size={24} color={colors.mutedForeground} />}
              title="No messages yet"
              description="Send a message or pin your location to start the conversation."
            />
          }
        />

        <View style={[styles.composer, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <IconButton
            label="Share location pin"
            variant="secondary"
            disabled={sending}
            onPress={() => void shareLocation()}
            icon={<MapPin size={20} color={colors.primary} />}
          />
          <Input
            value={draft}
            onChangeText={setDraft}
            placeholder="Write a message…"
            style={{ flex: 1, minHeight: 44 }}
            returnKeyType="send"
            onSubmitEditing={() => void sendMessage()}
          />
          <IconButton
            label="Send message"
            variant="primary"
            disabled={sending || !draft.trim()}
            onPress={() => void sendMessage()}
            icon={<Send size={19} color={colors.primaryForeground} />}
          />
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: colors.background },
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
    >
      {busNotice ? (
        <View style={styles.noticePad}>
          <Alert tone="info">{busNotice}</Alert>
        </View>
      ) : null}
      <FlatList
        data={conversations}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void loadConversations()} tintColor={colors.primary} />
        }
        ListEmptyComponent={
          <EmptyState
            icon={<MessageSquare size={26} color={colors.mutedForeground} />}
            title="No chat groups yet"
            description="Your bus group and campus announcements appear here."
          />
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => setActive(item)}
            style={({ pressed }) => [
              styles.convCard,
              {
                backgroundColor: pressed ? colors.subtle : colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.convTop}>
              <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]} numberOfLines={1}>
                {item.name || item.title || "Group chat"}
              </Text>
              {item.unreadCount ? <Badge tone="brand">{item.unreadCount}</Badge> : null}
            </View>
            {item.lastMessageText ? (
              <Text style={[TYPE.body, { fontSize: 13, color: colors.mutedForeground }]} numberOfLines={1}>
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
  noticePad: { paddingHorizontal: 16, paddingTop: 12 },
  list: { padding: 16, gap: 10 },
  convCard: {
    borderRadius: RADII.card,
    padding: 14,
    borderWidth: 1,
    gap: 4,
    minHeight: 60,
    justifyContent: "center",
  },
  convTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  threadHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
  },
  msgList: { padding: 14, gap: 8 },
  bubble: { maxWidth: "82%", borderRadius: 14, padding: 12, gap: 3 },
  pollBox: { marginTop: 6, gap: 6 },
  pollOptBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderTopWidth: 1,
  },
});
