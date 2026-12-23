/**
 * Chat home for any role (web /chat, left column). Groups come from the server and follow the person's bus,
 * class and campus automatically (GET /api/chat/conversations); nobody creates or deletes groups here.
 * Tapping a group opens its thread (`chat/<conversationId>` in the same tab).
 */
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { MessageSquare, Settings2 } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Screen, Skeleton } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { formatSavedAgo, initialsOf } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useConversations } from "../api";
import type { ChatConversation } from "../schemas";
import { ChatSettingsSheet } from "./ChatSettingsSheet";

function sortConversations(list: ChatConversation[]): ChatConversation[] {
  const t = (c: ChatConversation) => Date.parse(c.lastMessage?.createdAt || c.updatedAt || "") || 0;
  return [...list].sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || t(b) - t(a));
}

export function ChatListScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const conversations = useConversations();
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <Screen onRefresh={() => conversations.refetch()}>
      <Button
        variant="secondary"
        label="Chat settings"
        icon={<Settings2 size={16} color={colors.foreground} />}
        onPress={() => setSettingsOpen(true)}
      />
      <QueryState query={conversations} skeleton={<Skeleton lines={5} height={64} />}>
        {(data) => {
          const list = sortConversations(data.conversations);
          return (
            <>
              {data.busNotice && (data.busNotice.joined.length > 0 || data.busNotice.left.length > 0) ? (
                <Alert tone="info" title="Your bus group changed">
                  {[
                    data.busNotice.joined.length ? `You now ride Bus ${data.busNotice.joined.join(", ")}.` : "",
                    data.busNotice.left.length ? `You left the Bus ${data.busNotice.left.join(", ")} group.` : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </Alert>
              ) : null}
              {list.length === 0 ? (
                <Card>
                  <EmptyState
                    icon={<MessageSquare size={24} color={colors.mutedForeground} />}
                    title="No chats yet"
                    description="Your bus, class and campus groups appear here once you are assigned to them."
                  />
                </Card>
              ) : (
                <View style={{ gap: SPACING.sm }}>
                  {list.map((c) => (
                    <ConversationRow key={c.id} c={c} onPress={() => router.push(to(`chat/${encodeURIComponent(c.id)}`))} />
                  ))}
                </View>
              )}
            </>
          );
        }}
      </QueryState>
      <ChatSettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </Screen>
  );
}

function ConversationRow({ c, onPress }: { c: ChatConversation; onPress: () => void }) {
  const { colors } = useTheme();
  const unread = c.unreadCount ?? 0;
  const last = c.lastMessage;
  const preview = last?.text ? `${last.senderName ? `${last.senderName}: ` : ""}${last.text}` : c.description || "No messages yet";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${c.name}. ${unread ? `${unread} unread. ` : ""}${preview}`}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.subtle : colors.card, borderColor: colors.border }]}
    >
      <View style={[styles.avatar, { backgroundColor: colors.brandSoft }]}>
        <Text style={[TYPE.labelStrong, { color: colors.brandText, fontSize: 14 }]}>{initialsOf(c.name)}</Text>
      </View>
      <View style={styles.flex}>
        <View style={styles.rowTop}>
          <Text style={[TYPE.bodyStrong, styles.flex, { color: colors.foreground }]} numberOfLines={1}>
            {c.name}
          </Text>
          {last?.createdAt ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{formatSavedAgo(last.createdAt)}</Text> : null}
        </View>
        <View style={styles.rowTop}>
          <Text style={[TYPE.label, styles.flex, { color: colors.mutedForeground }]} numberOfLines={1}>
            {preview}
          </Text>
          {unread > 0 ? <Badge tone="brand">{unread > 99 ? "99+" : String(unread)}</Badge> : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.md, borderRadius: 16, borderWidth: 1 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  avatar: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
