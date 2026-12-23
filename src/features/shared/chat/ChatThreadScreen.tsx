/**
 * One chat thread (web /chat?c=<id>, right column). Messages refresh every 4 s while open (same as the web).
 * Features from the web: send, reply, react, edit and delete your own message, polls (create, vote), share your
 * location, insert a saved template. "Mine" comes from the server (session), never from names.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Stack } from "expo-router";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { BarChart3, CornerUpLeft, FileText, MapPin, Pencil, Plus, Send, Trash2, X } from "lucide-react-native";
import { Alert, Button, EmptyState, Field, IconButton, Input, QueryState, Skeleton } from "@/components/ui";
import { CONTENT_MAX_WIDTH } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useChatActions, useChatSettings, useConversations, useMessages } from "../api";
import type { ChatMessage } from "../schemas";
import { Sheet } from "../ui";

const REACTIONS = ["👍", "❤️", "😂", "🙏", "😮", "👏"];

const timeOf = (iso: string) =>
  iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }) : "";

export function ChatThreadScreen({ conversationId }: { conversationId: string }) {
  const { colors } = useTheme();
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
  const [pollOpen, setPollOpen] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const count = messages.data?.length ?? 0;

  useEffect(() => {
    if (count) setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 60);
  }, [count]);

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    setError(null);
    if (editing) {
      actions.edit.mutate({ messageId: editing.id, text: body }, { onSuccess: () => { setEditing(null); setText(""); }, onError: (e) => setError(e.message) });
      return;
    }
    actions.send.mutate(
      {
        conversationId,
        text: body,
        ...(replyTo ? { replyTo: { id: replyTo.id, senderName: replyTo.senderName.slice(0, 100), text: replyTo.text.slice(0, 300) } } : {}),
      },
      {
        onSuccess: () => {
          setText("");
          setReplyTo(null);
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        },
        onError: (e) => setError(e.message),
      }
    );
  };

  const shareLocation = async () => {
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
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not share your location.");
    } finally {
      setSharing(false);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.fill, { backgroundColor: colors.background }]} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}>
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
            {(list) => (
              <FlatList
                ref={listRef}
                data={list}
                keyExtractor={(m) => m.id}
                contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.sm, flexGrow: 1 }}
                contentInsetAdjustmentBehavior="automatic"
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={<EmptyState icon={<Send size={24} color={colors.mutedForeground} />} title="No messages yet" description="Say hello to your group." />}
                renderItem={({ item }) => (
                  <Bubble
                    m={item}
                    onLongPress={() => setMenuFor(item)}
                    onVote={(optionId) => actions.vote.mutate({ messageId: item.id, optionId }, { onError: (e) => setError(e.message) })}
                    onReact={(emoji) => actions.react.mutate({ messageId: item.id, emoji })}
                  />
                )}
              />
            )}
          </QueryState>
        )}

        {member ? (
          <View style={[styles.composer, { borderTopColor: colors.border, backgroundColor: colors.card }]}>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            {replyTo || editing ? (
              <View style={[styles.replyBar, { backgroundColor: colors.subtle }]}>
                <Text style={[TYPE.label, styles.flex, { color: colors.mutedForeground }]} numberOfLines={1}>
                  {editing ? "Editing your message" : `Replying to ${replyTo!.senderName}: ${replyTo!.text}`}
                </Text>
                <IconButton
                  variant="ghost"
                  label="Cancel"
                  icon={<X size={18} color={colors.foreground} />}
                  onPress={() => {
                    setReplyTo(null);
                    if (editing) setText("");
                    setEditing(null);
                  }}
                />
              </View>
            ) : null}
            <View style={styles.inputRow}>
              <IconButton variant="ghost" label="Create a poll" icon={<BarChart3 size={20} color={colors.foreground} />} onPress={() => setPollOpen(true)} />
              <IconButton variant="ghost" label="Share my location" disabled={sharing} icon={<MapPin size={20} color={colors.foreground} />} onPress={() => void shareLocation()} />
              {templates.length ? (
                <IconButton variant="ghost" label="Insert a template" icon={<FileText size={20} color={colors.foreground} />} onPress={() => setTplOpen(true)} />
              ) : null}
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="Message"
                placeholderTextColor={colors.mutedForeground}
                multiline
                maxLength={4000}
                accessibilityLabel="Message"
                style={[styles.input, { backgroundColor: colors.subtle, borderColor: colors.input, color: colors.foreground }]}
              />
              <IconButton
                variant="primary"
                label={editing ? "Save message" : "Send"}
                disabled={!text.trim() || actions.send.isPending || actions.edit.isPending}
                icon={<Send size={18} color={colors.primaryForeground} />}
                onPress={submit}
              />
            </View>
          </View>
        ) : null}
      </View>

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
          actions.send.mutate({ conversationId, poll }, { onSuccess: () => setPollOpen(false), onError: (e) => setError(e.message) })
        }
      />

      <Sheet open={tplOpen} onClose={() => setTplOpen(false)} title="Templates">
        {templates.map((t) => (
          <Button
            key={t.id}
            variant="secondary"
            label={t.title}
            onPress={() => {
              setText((cur) => (cur ? `${cur} ${t.message}` : t.message));
              setTplOpen(false);
            }}
          />
        ))}
      </Sheet>
    </KeyboardAvoidingView>
  );
}

function Bubble({ m, onLongPress, onVote, onReact }: { m: ChatMessage; onLongPress: () => void; onVote: (optionId: string) => void; onReact: (emoji: string) => void }) {
  const { colors } = useTheme();
  const mine = Boolean(m.mine);
  const loc = m.attachments?.find((a) => a.type === "location");
  const fg = mine ? colors.primaryForeground : colors.foreground;
  const sub = mine ? colors.primaryForeground : colors.mutedForeground;
  return (
    <View style={[styles.bubbleWrap, { alignItems: mine ? "flex-end" : "flex-start" }]}>
      <Pressable
        onLongPress={onLongPress}
        delayLongPress={300}
        accessibilityRole="button"
        accessibilityHint="Long press for reply, reactions and more"
        accessibilityLabel={`${mine ? "You" : m.senderName}: ${m.text}`}
        style={[styles.bubble, { backgroundColor: mine ? colors.primary : colors.card, borderColor: mine ? colors.primary : colors.border }]}
      >
        {!mine ? <Text style={[TYPE.labelStrong, { color: colors.primary }]}>{m.senderName || "Someone"}</Text> : null}
        {m.replyTo ? (
          <View style={[styles.quote, { borderLeftColor: mine ? colors.primaryForeground : colors.primary }]}>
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
                  style={[styles.pollOpt, { borderColor: mine ? colors.primaryForeground : colors.border }]}
                >
                  <View style={[styles.pollFill, { width: `${pct}%`, backgroundColor: mine ? "rgba(255,255,255,0.25)" : colors.brandSoft }]} />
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
          {timeOf(m.createdAt)}
          {m.isEdited ? " · edited" : ""}
        </Text>
      </Pressable>
      {m.reactions?.length ? (
        <View style={styles.reactions}>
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
  composer: { borderTopWidth: StyleSheet.hairlineWidth, padding: SPACING.sm, gap: SPACING.sm },
  replyBar: { flexDirection: "row", alignItems: "center", borderRadius: RADII.control, paddingLeft: SPACING.md },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 2 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderWidth: 1, borderRadius: RADII.control, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  bubbleWrap: { width: "100%", gap: 4 },
  bubble: { maxWidth: "85%", borderRadius: 16, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
  quote: { borderLeftWidth: 3, paddingLeft: 8, marginBottom: 2 },
  locRow: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  pollOpt: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: SPACING.sm, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, overflow: "hidden" },
  pollFill: { position: "absolute", left: 0, top: 0, bottom: 0 },
  reactions: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  reactionChip: { minHeight: 32, paddingHorizontal: 8, borderRadius: 999, borderWidth: 1, justifyContent: "center" },
  reactRow: { flexDirection: "row", justifyContent: "space-between", gap: SPACING.xs },
  reactBtn: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
});
