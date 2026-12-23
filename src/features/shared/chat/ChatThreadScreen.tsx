/**
 * One chat thread (web /chat?c=<id>), laid out like WhatsApp:
 * - Newest message at the bottom (inverted list); the bottom tab bar is hidden on this screen.
 * - The composer sticks to the keyboard and messages lift with it (react-native-keyboard-controller
 *   KeyboardChatScrollView + KeyboardStickyView, Expo's recommended setup for chat). Android is edge-to-edge, so the
 *   plain KeyboardAvoidingView left the input under the keyboard.
 * - Pill input that grows to 6 lines, "+" for poll / location / template, round send button.
 * - Day separators, grouped bubbles from the same sender, "Sending" / "Not sent, tap to retry", jump to latest.
 * Features from the web: send, reply, react, edit and delete your own message, polls, share location, templates.
 * Messages refresh every 4 s while open. "Mine" comes from the server (session), never from names.
 */
import React, { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Linking, Pressable, StyleSheet, Text, TextInput, View, type ScrollViewProps } from "react-native";
import { Stack } from "expo-router";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { KeyboardChatScrollView, KeyboardStickyView, type KeyboardChatScrollViewProps } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AlertCircle, BarChart3, ChevronDown, Clock, CornerUpLeft, FileText, MapPin, Pencil, Plus, Send, Trash2, X } from "lucide-react-native";
import { Alert, Button, EmptyState, Field, IconButton, Input, ListRow, QueryState, Skeleton } from "@/components/ui";
import { CONTENT_MAX_WIDTH } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useHideTabBar } from "@/navigation/tab-bar";
import { useChatActions, useChatSettings, useConversations, useMessages } from "../api";
import type { ChatMessage } from "../schemas";
import { Sheet } from "../ui";
import { buildRows, type Row } from "./thread-rows";

const REACTIONS = ["👍", "❤️", "😂", "🙏", "😮", "👏"];

const timeOf = (iso: string) =>
  iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }) : "";

/** A message typed here that the server has not confirmed yet. */
interface Pending {
  key: string;
  text: string;
  replyTo?: { id: string; senderName: string; text: string };
  failed: boolean;
}

/** Scroll component for the inverted FlatList: lifts messages with the keyboard. */
const ChatScroll = forwardRef<any, ScrollViewProps & KeyboardChatScrollViewProps>((props, ref) => {
  const { bottom } = useSafeAreaInsets();
  return (
    <KeyboardChatScrollView
      ref={ref}
      automaticallyAdjustContentInsets={false}
      contentInsetAdjustmentBehavior="never"
      keyboardDismissMode="interactive"
      keyboardLiftBehavior="always"
      offset={bottom}
      {...props}
    />
  );
});
ChatScroll.displayName = "ChatScroll";

export function ChatThreadScreen({ conversationId }: { conversationId: string }) {
  useHideTabBar();
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const conversations = useConversations();
  const conv = conversations.data?.conversations.find((c) => c.id === conversationId) ?? null;
  // Not a member (e.g. an old bus group): the server would refuse, so do not ask.
  const member = Boolean(conv);
  const messages = useMessages(conversationId, member);
  const actions = useChatActions(conversationId);
  const templates = useChatSettings().data?.templates || [];

  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [menuFor, setMenuFor] = useState<ChatMessage | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const listRef = useRef<FlatList<Row>>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const renderScroll = useCallback((props: ScrollViewProps) => <ChatScroll {...props} />, []);
  const toLatest = () => listRef.current?.scrollToOffset({ offset: 0, animated: true });

  const sendText = (p: Pending) => {
    actions.send.mutate(
      { conversationId, text: p.text, ...(p.replyTo ? { replyTo: p.replyTo } : {}) },
      {
        onSuccess: () => setPending((cur) => cur.filter((x) => x.key !== p.key)),
        onError: (e) => {
          setPending((cur) => cur.map((x) => (x.key === p.key ? { ...x, failed: true } : x)));
          setError(e.message);
        },
      }
    );
  };

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    setError(null);
    if (editing) {
      actions.edit.mutate({ messageId: editing.id, text: body }, { onSuccess: () => { setEditing(null); setText(""); }, onError: (e) => setError(e.message) });
      return;
    }
    // Like WhatsApp: the bubble shows at once ("Sending"), the box clears, the server confirms.
    const p: Pending = {
      key: `p-${Date.now()}`,
      text: body,
      ...(replyTo ? { replyTo: { id: replyTo.id, senderName: replyTo.senderName.slice(0, 100), text: replyTo.text.slice(0, 300) } } : {}),
      failed: false,
    };
    setPending((cur) => [...cur, p]);
    setText("");
    setReplyTo(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    sendText(p);
    toLatest();
  };

  const retry = (p: Pending) => {
    setError(null);
    setPending((cur) => cur.map((x) => (x.key === p.key ? { ...x, failed: false } : x)));
    sendText({ ...p, failed: false });
  };

  const shareLocation = async () => {
    setAttachOpen(false);
    setError(null);
    setSharing(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error("Allow location to share where you are.");
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      await actions.send.mutateAsync({
        conversationId,
        location: { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracyM: pos.coords.accuracy ?? undefined },
      });
      toLatest();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not share your location.");
    } finally {
      setSharing(false);
    }
  };

  const canSend = Boolean(text.trim()) && !actions.edit.isPending;

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: conv?.name || "Chat" }} />
      <View style={styles.column}>
        {conversations.isSuccess && !member ? (
          <EmptyState
            icon={<X size={24} color={colors.mutedForeground} />}
            title="You are not in this chat"
            description="Groups follow your current bus, class and campus. This one is no longer yours."
          />
        ) : (
          <QueryState query={messages} skeleton={<View style={{ padding: SPACING.lg }}><Skeleton lines={6} height={52} /></View>}>
            {(list) => {
              const rows = buildRows(list, pending);
              return (
                <View style={styles.fill}>
                  <FlatList
                    ref={listRef}
                    inverted
                    data={rows}
                    keyExtractor={(r) => r.key}
                    renderScrollComponent={renderScroll}
                    contentContainerStyle={[styles.listContent, rows.length === 0 && styles.listEmpty]}
                    keyboardShouldPersistTaps="handled"
                    onScroll={(e) => setAwayFromLatest(e.nativeEvent.contentOffset.y > 400)}
                    scrollEventThrottle={100}
                    ListEmptyComponent={
                      // Inverted lists flip the empty view too; flip it back.
                      <View style={styles.flipBack}>
                        <EmptyState icon={<Send size={24} color={colors.mutedForeground} />} title="No messages yet" description="Say hello to your group." />
                      </View>
                    }
                    renderItem={({ item }) =>
                      item.type === "day" ? (
                        <View style={styles.dayWrap}>
                          <Text style={[TYPE.labelStrong, styles.dayChip, { backgroundColor: colors.subtle, color: colors.mutedForeground }]}>{item.label}</Text>
                        </View>
                      ) : item.type === "pending" ? (
                        <PendingBubble p={item.p} onRetry={() => retry(item.p)} />
                      ) : (
                        <Bubble
                          m={item.m}
                          first={item.first}
                          onLongPress={() => {
                            void Haptics.selectionAsync().catch(() => {});
                            setMenuFor(item.m);
                          }}
                          onVote={(optionId) => actions.vote.mutate({ messageId: item.m.id, optionId }, { onError: (e) => setError(e.message) })}
                          onReact={(emoji) => actions.react.mutate({ messageId: item.m.id, emoji })}
                        />
                      )
                    }
                  />
                  {awayFromLatest ? (
                    <Pressable
                      onPress={toLatest}
                      accessibilityRole="button"
                      accessibilityLabel="Jump to latest message"
                      style={[styles.jump, { backgroundColor: colors.card, borderColor: colors.border }]}
                    >
                      <ChevronDown size={22} color={colors.foreground} />
                    </Pressable>
                  ) : null}
                </View>
              );
            }}
          </QueryState>
        )}

        {member ? (
          <KeyboardStickyView offset={{ closed: 0, opened: bottom }}>
            <View style={[styles.composer, { paddingBottom: Math.max(bottom, SPACING.sm), backgroundColor: colors.background }]}>
              {error ? (
                <Pressable onPress={() => setError(null)} accessibilityRole="button" accessibilityHint="Dismiss">
                  <Alert tone="danger">{error}</Alert>
                </Pressable>
              ) : null}
              <View style={styles.inputRow}>
                <IconButton
                  variant="ghost"
                  label="Attach: poll, location or template"
                  disabled={sharing || Boolean(editing)}
                  icon={<Plus size={24} color={colors.foreground} />}
                  onPress={() => setAttachOpen(true)}
                />
                <View style={[styles.pill, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  {replyTo || editing ? (
                    <View style={[styles.replyBar, { backgroundColor: colors.subtle, borderLeftColor: colors.primary }]}>
                      <View style={styles.flex}>
                        <Text style={[TYPE.labelStrong, { color: colors.primary }]} numberOfLines={1}>
                          {editing ? "Edit message" : replyTo!.mine ? "You" : replyTo!.senderName || "Someone"}
                        </Text>
                        <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                          {(editing || replyTo)!.text}
                        </Text>
                      </View>
                      <Pressable
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={editing ? "Cancel editing" : "Cancel reply"}
                        onPress={() => {
                          setReplyTo(null);
                          if (editing) setText("");
                          setEditing(null);
                        }}
                        style={styles.replyClose}
                      >
                        <X size={18} color={colors.mutedForeground} />
                      </Pressable>
                    </View>
                  ) : null}
                  <TextInput
                    ref={inputRef}
                    value={text}
                    onChangeText={setText}
                    placeholder="Message"
                    placeholderTextColor={colors.mutedForeground}
                    multiline
                    maxLength={4000}
                    accessibilityLabel="Message"
                    textAlignVertical="center"
                    style={[styles.input, { color: colors.foreground }]}
                  />
                </View>
                <Pressable
                  onPress={submit}
                  disabled={!canSend}
                  accessibilityRole="button"
                  accessibilityLabel={editing ? "Save message" : "Send message"}
                  accessibilityState={{ disabled: !canSend }}
                  style={({ pressed }) => [styles.send, { backgroundColor: canSend ? (pressed ? colors.primaryPressed : colors.primary) : colors.subtle }]}
                >
                  <Send size={20} color={canSend ? colors.primaryForeground : colors.mutedForeground} />
                </Pressable>
              </View>
            </View>
          </KeyboardStickyView>
        ) : null}
      </View>

      <Sheet open={attachOpen} onClose={() => setAttachOpen(false)} title="Share">
        <ListRow
          label="Poll"
          hint="Ask the group a question with options"
          icon={<BarChart3 size={18} color={colors.primary} />}
          onPress={() => {
            setAttachOpen(false);
            setPollOpen(true);
          }}
        />
        <ListRow label="My location" hint="Send where you are now" icon={<MapPin size={18} color={colors.primary} />} onPress={() => void shareLocation()} />
        {templates.length ? (
          <ListRow
            label="Saved message"
            hint="Insert one of your templates"
            icon={<FileText size={18} color={colors.primary} />}
            onPress={() => {
              setAttachOpen(false);
              setTplOpen(true);
            }}
          />
        ) : null}
      </Sheet>

      <Sheet open={Boolean(menuFor)} onClose={() => setMenuFor(null)} title="Message">
        <View style={styles.reactRow}>
          {REACTIONS.map((e) => (
            <Pressable
              key={e}
              accessibilityRole="button"
              accessibilityLabel={`React ${e}`}
              onPress={() => {
                if (menuFor) actions.react.mutate({ messageId: menuFor.id, emoji: e });
                setMenuFor(null);
              }}
              style={[styles.reactBtn, { backgroundColor: colors.subtle }]}
            >
              <Text style={{ fontSize: 22 }}>{e}</Text>
            </Pressable>
          ))}
        </View>
        <Button
          variant="secondary"
          label="Reply"
          icon={<CornerUpLeft size={16} color={colors.foreground} />}
          onPress={() => {
            setReplyTo(menuFor);
            setEditing(null);
            setMenuFor(null);
            setTimeout(() => inputRef.current?.focus(), 250);
          }}
        />
        {menuFor?.mine && !menuFor.poll && !menuFor.attachments?.length ? (
          <Button
            variant="secondary"
            label="Edit"
            icon={<Pencil size={16} color={colors.foreground} />}
            onPress={() => {
              setEditing(menuFor);
              setReplyTo(null);
              setText(menuFor.text);
              setMenuFor(null);
              setTimeout(() => inputRef.current?.focus(), 250);
            }}
          />
        ) : null}
        {menuFor?.mine ? (
          <Button
            variant="danger"
            label="Delete"
            icon={<Trash2 size={16} color={colors.danger} />}
            onPress={() => {
              const id = menuFor.id;
              setMenuFor(null);
              actions.remove.mutate(id, { onError: (e) => setError(e.message) });
            }}
          />
        ) : null}
      </Sheet>

      <PollSheet
        open={pollOpen}
        onClose={() => setPollOpen(false)}
        busy={actions.send.isPending}
        onCreate={(poll) =>
          actions.send.mutate({ conversationId, poll }, { onSuccess: () => { setPollOpen(false); toLatest(); }, onError: (e) => setError(e.message) })
        }
      />

      <Sheet open={tplOpen} onClose={() => setTplOpen(false)} title="Saved messages">
        {templates.map((t) => (
          <Button
            key={t.id}
            variant="secondary"
            label={t.title}
            onPress={() => {
              setText((cur) => (cur ? `${cur} ${t.message}` : t.message));
              setTplOpen(false);
              setTimeout(() => inputRef.current?.focus(), 250);
            }}
          />
        ))}
      </Sheet>
    </View>
  );
}

function PendingBubble({ p, onRetry }: { p: Pending; onRetry: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.bubbleWrap, { alignItems: "flex-end", marginTop: 6 }]}>
      <Pressable
        disabled={!p.failed}
        onPress={onRetry}
        accessibilityRole={p.failed ? "button" : undefined}
        accessibilityLabel={p.failed ? `Not sent: ${p.text}. Tap to try again` : `Sending: ${p.text}`}
        style={[styles.bubble, styles.mineShape, { backgroundColor: colors.brandSoft, borderColor: p.failed ? colors.danger : colors.brandBorder, opacity: p.failed ? 1 : 0.85 }]}
      >
        <Text style={[TYPE.body, { color: colors.foreground }]}>{p.text}</Text>
        <View style={styles.meta}>
          {p.failed ? <AlertCircle size={13} color={colors.danger} /> : <Clock size={13} color={colors.mutedForeground} />}
          <Text style={[TYPE.label, { color: p.failed ? colors.danger : colors.mutedForeground }]}>{p.failed ? "Not sent. Tap to retry" : "Sending"}</Text>
        </View>
      </Pressable>
    </View>
  );
}

function Bubble({ m, first, onLongPress, onVote, onReact }: { m: ChatMessage; first: boolean; onLongPress: () => void; onVote: (optionId: string) => void; onReact: (emoji: string) => void }) {
  const { colors } = useTheme();
  const mine = Boolean(m.mine);
  const loc = m.attachments?.find((a) => a.type === "location");
  // Own messages: soft brand tint with normal text (readable, like WhatsApp's light green); others: card.
  const fg = colors.foreground;
  const sub = colors.mutedForeground;
  return (
    <View style={[styles.bubbleWrap, { alignItems: mine ? "flex-end" : "flex-start", marginTop: first ? 8 : 2 }]}>
      <Pressable
        onLongPress={onLongPress}
        delayLongPress={300}
        accessibilityRole="button"
        accessibilityHint="Long press for reply, reactions and more"
        accessibilityLabel={`${mine ? "You" : m.senderName}: ${m.text}`}
        style={({ pressed }) => [
          styles.bubble,
          first && (mine ? styles.mineShape : styles.theirShape),
          { backgroundColor: mine ? colors.brandSoft : colors.card, borderColor: mine ? colors.brandBorder : colors.border, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        {!mine && first ? <Text style={[TYPE.labelStrong, { color: colors.primary }]}>{m.senderName || "Someone"}</Text> : null}
        {m.replyTo ? (
          <View style={[styles.quote, { borderLeftColor: colors.primary, backgroundColor: colors.subtle }]}>
            <Text style={[TYPE.labelStrong, { color: sub }]}>{m.replyTo.senderName}</Text>
            <Text style={[TYPE.label, { color: sub }]} numberOfLines={2}>
              {m.replyTo.text}
            </Text>
          </View>
        ) : null}
        {loc && loc.latitude != null && loc.longitude != null ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Open shared location in maps"
            onPress={() => void Linking.openURL(loc.url || `https://www.google.com/maps?q=${loc.latitude},${loc.longitude}`)}
            style={styles.locRow}
          >
            <MapPin size={18} color={fg} />
            <Text style={[TYPE.bodyStrong, { color: fg, textDecorationLine: "underline" }]}>Shared location · open in Maps</Text>
          </Pressable>
        ) : m.poll ? (
          <View style={{ gap: SPACING.sm }}>
            <Text style={[TYPE.bodyStrong, { color: fg }]}>📊 {m.poll.question}</Text>
            {m.poll.options.map((o) => {
              const pct = m.poll!.totalVotes ? Math.round((o.votes / m.poll!.totalVotes) * 100) : 0;
              return (
                <Pressable
                  key={o.id}
                  disabled={Boolean(m.poll!.closed)}
                  onPress={() => onVote(o.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Vote ${o.text}, ${o.votes} votes`}
                  style={[styles.pollOpt, { borderColor: colors.border }]}
                >
                  <View style={[styles.pollFill, { width: `${pct}%`, backgroundColor: mine ? colors.brandBorder : colors.brandSoft }]} />
                  <Text style={[TYPE.body, styles.flex, { color: fg }]}>{o.text}</Text>
                  <Text style={[TYPE.labelStrong, { color: fg }]}>{o.votes}</Text>
                </Pressable>
              );
            })}
            <Text style={[TYPE.label, { color: sub }]}>{m.poll.totalVotes} {m.poll.totalVotes === 1 ? "vote" : "votes"}{m.poll.closed ? " · closed" : ""}</Text>
          </View>
        ) : (
          <Text style={[TYPE.body, { color: fg }]}>{m.text}</Text>
        )}
        <Text style={[TYPE.label, { color: sub, alignSelf: "flex-end" }]}>
          {m.isEdited ? "edited · " : ""}
          {timeOf(m.createdAt)}
        </Text>
      </Pressable>
      {m.reactions?.length ? (
        <View style={[styles.reactions, { justifyContent: mine ? "flex-end" : "flex-start" }]}>
          {m.reactions.map((r) => (
            <Pressable
              key={r.emoji}
              onPress={() => onReact(r.emoji)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`${r.emoji} ${r.count}`}
              style={[styles.reactionChip, { backgroundColor: colors.subtle, borderColor: colors.border }]}
            >
              <Text style={[TYPE.label, { color: colors.foreground }]}>
                {r.emoji} {r.count}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function PollSheet({ open, onClose, onCreate, busy }: { open: boolean; onClose: () => void; busy: boolean; onCreate: (p: { question: string; options: { id: string; text: string }[] }) => void }) {
  const { colors } = useTheme();
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setQuestion("");
      setOptions(["", ""]);
      setError(null);
    }
  }, [open]);
  const clean = useMemo(() => options.map((o) => o.trim()).filter(Boolean), [options]);
  const create = () => {
    if (!question.trim()) return setError("Write a question.");
    if (clean.length < 2) return setError("Add at least two options.");
    onCreate({ question: question.trim(), options: clean.map((text, i) => ({ id: `opt_${i + 1}`, text })) });
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Create a poll"
      footer={<Button label="Send poll" loading={busy} onPress={create} />}
    >
      <Field label="Question">
        <Input value={question} onChangeText={setQuestion} maxLength={200} />
      </Field>
      {options.map((o, i) => (
        <Field key={i} label={`Option ${i + 1}`}>
          <Input value={o} maxLength={100} onChangeText={(v) => setOptions((cur) => cur.map((x, j) => (j === i ? v : x)))} />
        </Field>
      ))}
      {options.length < 10 ? (
        <Button variant="ghost" label="Add option" icon={<Plus size={16} color={colors.foreground} />} onPress={() => setOptions((cur) => [...cur, ""])} />
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  column: { flex: 1, width: "100%", maxWidth: CONTENT_MAX_WIDTH, alignSelf: "center" },
  listContent: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  listEmpty: { flexGrow: 1, justifyContent: "center" },
  flipBack: { transform: [{ scaleY: -1 }] },
  dayWrap: { alignItems: "center", marginVertical: SPACING.sm },
  dayChip: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, overflow: "hidden" },
  jump: { position: "absolute", right: SPACING.md, bottom: SPACING.md, width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center", elevation: 3, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  composer: { paddingHorizontal: SPACING.sm, paddingTop: SPACING.sm, gap: SPACING.sm },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: SPACING.xs },
  pill: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 24, overflow: "hidden" },
  replyBar: { flexDirection: "row", alignItems: "center", margin: 6, marginBottom: 0, borderRadius: 12, borderLeftWidth: 4, paddingLeft: SPACING.sm, paddingVertical: 6, gap: SPACING.xs },
  replyClose: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  // Grows with the text up to about 6 lines, then scrolls inside (what you type always stays visible).
  input: { minHeight: 46, maxHeight: 140, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16, lineHeight: 21 },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  bubbleWrap: { width: "100%", gap: 2 },
  bubble: { maxWidth: "82%", borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 7, gap: 3 },
  mineShape: { borderTopRightRadius: 4 },
  theirShape: { borderTopLeftRadius: 4 },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-end" },
  quote: { borderLeftWidth: 3, borderRadius: 6, paddingLeft: 8, paddingVertical: 4, paddingRight: 6, marginBottom: 2 },
  locRow: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  pollOpt: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: SPACING.sm, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, overflow: "hidden" },
  pollFill: { position: "absolute", left: 0, top: 0, bottom: 0 },
  reactions: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  reactionChip: { minHeight: 32, paddingHorizontal: 8, borderRadius: 999, borderWidth: 1, justifyContent: "center" },
  reactRow: { flexDirection: "row", justifyContent: "space-between", gap: SPACING.xs },
  reactBtn: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
});
