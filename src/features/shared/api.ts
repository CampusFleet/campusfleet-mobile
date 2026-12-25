/**
 * Query keys and hooks for screens every role shares (account, alerts, chat, inter-campus RSVP, boarding policy).
 * Identity always comes from the session token; nothing here sends a user id the server derives.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { normalizeLocks } from "@/lib/boarding-locks";
import {
  ChatSettingsResponse,
  ConversationsResponse,
  FleetSettingsResponse,
  InboxResponse,
  MessagesResponse,
  NotifPrefsResponse,
  RsvpMineResponse,
  SessionUserResponse,
  ValidationLocksSchema,
  type ChatMessage,
  type ChatSettings,
  type Inbox,
  type Locks,
  type NotifPrefs,
} from "./schemas";

export type InboxAudience = "commuter" | "staff" | "all";

export const sharedKeys = {
  session: ["auth", "session"] as const,
  inbox: (audience: InboxAudience) => ["notifications", audience] as const,
  notifPrefs: ["users", "notification-prefs"] as const,
  rsvpMine: ["inter-campus", "rsvp", "mine"] as const,
  policy: ["fleet", "boarding-policy"] as const,
  conversations: ["chat", "conversations"] as const,
  messages: (id: string) => ["chat", "messages", id] as const,
  chatSettings: ["chat", "settings"] as const,
};

/** The signed-in user as the server sees it now (name, campus, photo). */
export function useSessionUser() {
  return useQuery({
    queryKey: sharedKeys.session,
    queryFn: () => api.get("/api/auth/session", { schema: SessionUserResponse }).then((d) => d.user),
    staleTime: 5 * 60_000,
  });
}

/** Boarding methods switched on for the caller's campus (transport_settings.validation_locks). */
export function useBoardingPolicy() {
  return useQuery({
    queryKey: sharedKeys.policy,
    queryFn: async (): Promise<Locks> => {
      const d = await api.get("/api/fleet/settings", { schema: FleetSettingsResponse });
      // The web falls back to "all methods on" when nothing is saved (ALL_LOCKS); the server already applies it.
      return ValidationLocksSchema.parse(d.settings?.validationLocks ?? {});
    },
    // Copies cached by an older app version lack gps / gpsRadiusM / faceIdBusIds: normalise every read.
    select: normalizeLocks,
    staleTime: 60_000,
  });
}

export function useInbox(audience: InboxAudience, opts: { refetchInterval?: number } = {}) {
  return useQuery({
    queryKey: sharedKeys.inbox(audience),
    queryFn: () => api.get("/api/notifications", { query: { audience }, schema: InboxResponse }),
    refetchInterval: opts.refetchInterval,
  });
}

export function useMarkRead(audience: InboxAudience) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { ids: string[] } | { all: true }) =>
      api.patch("/api/notifications", "all" in body ? { all: true, audience } : body),
    onMutate: async (body) => {
      const key = sharedKeys.inbox(audience);
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Inbox>(key);
      if (prev) {
        const ids = "all" in body ? null : new Set(body.ids);
        const items = prev.items.map((i) => (!ids || ids.has(i.id) ? { ...i, isRead: true } : i));
        qc.setQueryData<Inbox>(key, { items, unread: items.filter((i) => !i.isRead).length });
      }
      return { prev };
    },
    onError: (_e, _b, ctx) => ctx?.prev && qc.setQueryData(sharedKeys.inbox(audience), ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
}

const DEFAULT_PREFS: NotifPrefs = { allEmails: true, notifDefault: true, notifTrip: true, notifBilling: true, notifGeneral: true, arrivalCall: false };

export function useNotifPrefs() {
  return useQuery({
    queryKey: sharedKeys.notifPrefs,
    queryFn: async (): Promise<NotifPrefs> => {
      const d = await api.get("/api/users/notifications", { schema: NotifPrefsResponse });
      return { ...DEFAULT_PREFS, ...(d.preferences as Partial<NotifPrefs>) };
    },
  });
}

export function useSaveNotifPrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (prefs: NotifPrefs) => api.post("/api/users/notifications", prefs),
    onMutate: (prefs) => {
      const prev = qc.getQueryData<NotifPrefs>(sharedKeys.notifPrefs);
      qc.setQueryData(sharedKeys.notifPrefs, prefs);
      return { prev };
    },
    onError: (_e, _p, ctx) => ctx?.prev && qc.setQueryData(sharedKeys.notifPrefs, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: sharedKeys.notifPrefs }),
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<{ message?: string }>("/api/users/update-profile", body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: sharedKeys.session });
      void qc.invalidateQueries({ queryKey: ["students"] });
    },
  });
}

/** DELETE /api/auth/delete-account (the web's typed "DELETE" flow). The caller signs out afterwards. */
export function useDeleteAccount() {
  return useMutation({ mutationFn: () => api.delete("/api/auth/delete-account", { body: {} }) });
}

export function useRsvpInvites(enabled = true) {
  return useQuery({
    queryKey: sharedKeys.rsvpMine,
    enabled,
    queryFn: () => api.get("/api/inter-campus/rsvp/mine", { schema: RsvpMineResponse }).then((d) => d.invites),
    staleTime: 60_000,
  });
}

export function useRespondRsvp(onDone?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { groupRef: string; decision: "ACCEPT" | "DECLINE" }) => api.post("/api/inter-campus/rsvp/mine", b),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: sharedKeys.rsvpMine });
      // Accepting pauses conflicting daily rides: today's ride and the commute screens change.
      void qc.invalidateQueries({ queryKey: ["ride"] });
      onDone?.();
    },
  });
}

// ── Chat ─────────────────────────────────────────────────────────────────────

export function useConversations() {
  return useQuery({
    queryKey: sharedKeys.conversations,
    queryFn: () => api.get("/api/chat/conversations", { schema: ConversationsResponse }),
    refetchInterval: 30_000,
  });
}

/** Messages of one chat. Light polling every 4 s while the thread is open (same as the web). */
export function useMessages(conversationId: string, enabled: boolean) {
  return useQuery({
    queryKey: sharedKeys.messages(conversationId),
    enabled: enabled && Boolean(conversationId),
    queryFn: () => api.get("/api/chat/messages", { query: { conversationId }, schema: MessagesResponse }).then((d) => d.messages),
    refetchInterval: 4_000,
    staleTime: 2_000,
  });
}

export interface SendInput {
  conversationId: string;
  text?: string;
  poll?: { question: string; options: { id: string; text: string }[]; allowMultiple?: boolean };
  location?: { latitude: number; longitude: number; accuracyM?: number };
  replyTo?: { id: string; senderName: string; text: string };
}

export function useChatActions(conversationId: string) {
  const qc = useQueryClient();
  const key = sharedKeys.messages(conversationId);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: key });
    void qc.invalidateQueries({ queryKey: sharedKeys.conversations });
  };
  const send = useMutation({
    mutationFn: (input: SendInput) => api.post<{ message: ChatMessage }>("/api/chat/messages", input),
    onSuccess: (d) => {
      const prev = qc.getQueryData<ChatMessage[]>(key) || [];
      if (d?.message && !prev.some((m) => m.id === d.message.id)) qc.setQueryData(key, [...prev, d.message as ChatMessage]);
      refresh();
    },
  });
  const edit = useMutation({ mutationFn: (b: { messageId: string; text: string }) => api.patch("/api/chat/messages", b), onSettled: refresh });
  const remove = useMutation({ mutationFn: (messageId: string) => api.delete("/api/chat/messages", { query: { messageId } }), onSettled: refresh });
  const react = useMutation({ mutationFn: (b: { messageId: string; emoji: string }) => api.post("/api/chat/reactions", b), onSettled: refresh });
  const vote = useMutation({ mutationFn: (b: { messageId: string; optionId: string }) => api.post("/api/chat/polls", b), onSettled: refresh });
  return { send, edit, remove, react, vote };
}

export function useChatSettings() {
  return useQuery({
    queryKey: sharedKeys.chatSettings,
    queryFn: () => api.get("/api/chat/settings", { schema: ChatSettingsResponse }).then((d) => d.settings),
  });
}

export function useSaveChatSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (updates: Partial<ChatSettings>) => api.put("/api/chat/settings", updates),
    onMutate: (updates) => {
      const prev = qc.getQueryData<ChatSettings>(sharedKeys.chatSettings);
      if (prev) qc.setQueryData(sharedKeys.chatSettings, { ...prev, ...updates });
      return { prev };
    },
    onError: (_e, _u, ctx) => ctx?.prev && qc.setQueryData(sharedKeys.chatSettings, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: sharedKeys.chatSettings }),
  });
}
