/**
 * Call-style alerts, WhatsApp-like (bus calls) and the staff SOS alarm.
 *
 * Bus calls (roll call "your bus is boarding" and "your bus reaches your stop in 5 min"):
 * 1. Incoming: full screen with the caller (conductor + bus, or the bus), ringing vibration, Accept / Decline.
 *    When the user tapped the notification on the lock screen, that tap is the accept, so the call opens connected.
 * 2. Connected: call timer, and the CampusFleet bot speaks the message on the phone (expo-speech, Hindi when the
 *    phone is in Hindi). The student answers with buttons; "Not coming today" asks to confirm first.
 * Answering or declining stops the server's repeat rings (POST /api/push/ack). Nothing is sent to a voice service.
 * Android, app not on screen: the native module (modules/cf-call) shows the system incoming-call notification with a
 * full-screen intent; opening it lands here via `takePendingCall()` (Answer = connected, full screen = incoming).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert as NativeAlert, Animated, AppState, Easing, Modal, Pressable, StyleSheet, Text, Vibration, View } from "react-native";
import * as Notifications from "expo-notifications";
import * as Speech from "expo-speech";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Phone, PhoneOff, RotateCcw, Siren, Volume2 } from "lucide-react-native";
import { useAuth } from "@/lib/auth-context";
import { PinBus } from "@/components/BrandMark";
import { appHref, portalHref } from "@/navigation/hrefs";
import { RADII, TYPE } from "@/constants/theme";
import { RING_VIBRATE, ackRingOnServer, isRingTag, submitQuickRollCallAction } from "@/lib/push";
import { botScript, callInfoFromData, callLanguage, callerLine, deviceLocale, formatCallTimer, type CallInfo } from "@/lib/bus-call";
import { markCallHandled, onNativeCall, releaseCall, stopRinging, takePendingCall } from "../../modules/cf-call";

interface RingState {
  tag: string;
  kind: "SOS" | "ROLL_CALL" | "BUS_STOP";
  title: string;
  body: string;
  url: string;
  rollCallId?: string;
  info: CallInfo | null;
}

const AUTO_STOP_MS = 30_000;

export function extractRing(content: Notifications.NotificationContent): RingState | null {
  const data = (content.data || {}) as Record<string, unknown>;
  const tag = typeof data.tag === "string" ? data.tag : "";
  const rawKind = typeof data.kind === "string" ? data.kind.toUpperCase() : "";
  const wantsRing = data.ring === true || isRingTag(tag);
  if (!wantsRing || !isRingTag(tag)) return null;
  const kind: RingState["kind"] =
    rawKind === "SOS" || tag.startsWith("sos-") ? "SOS" : rawKind === "BUS_STOP" || tag.startsWith("busstop-") ? "BUS_STOP" : "ROLL_CALL";
  return {
    tag,
    kind,
    title: content.title || (kind === "SOS" ? "SOS Alert" : "CampusFleet call"),
    body: content.body || "",
    url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/",
    rollCallId: typeof data.rollCallId === "string" ? data.rollCallId : undefined,
    info: kind === "SOS" ? null : callInfoFromData(kind, data),
  };
}

type Phase = "incoming" | "connected";

export function RingingModal() {
  const router = useRouter();
  const { user } = useAuth();
  const role = user?.role;
  const [ring, setRing] = useState<RingState | null>(null);
  const [phase, setPhase] = useState<Phase>("incoming");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopVibration = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    Vibration.cancel();
  }, []);

  const showRing = useCallback(
    (next: RingState, answered: boolean) => {
      stopVibration();
      setRing(next);
      if (next.kind !== "SOS" && answered) {
        setPhase("connected");
        stopRinging();
        markCallHandled(next.tag);
        void ackRingOnServer(next.tag);
        return;
      }
      setPhase("incoming");
      Vibration.vibrate(RING_VIBRATE, true);
      timerRef.current = setTimeout(() => Vibration.cancel(), AUTO_STOP_MS);
    },
    [stopVibration]
  );

  const close = useCallback(() => {
    stopVibration();
    void Speech.stop();
    setRing((cur) => {
      if (cur) markCallHandled(cur.tag);
      return null;
    });
    releaseCall(); // stop ringing; no longer shown over the lock screen
    void Notifications.dismissAllNotificationsAsync().catch(() => {});
  }, [stopVibration]);

  // Android system call notification (native module): opened by Answer or the full-screen intent.
  useEffect(() => {
    const check = () => {
      const p = takePendingCall();
      if (!p) return;
      const next = extractRing({ title: p.title, body: p.message, data: { ...p.data, tag: p.tag } } as unknown as Notifications.NotificationContent);
      if (next) showRing(next, p.action === "answer");
    };
    check();
    const sub = onNativeCall(check);
    const app = AppState.addEventListener("change", (s) => s === "active" && check());
    return () => {
      sub?.remove();
      app.remove();
    };
  }, [showRing]);

  // App opened from a killed state by tapping the call notification: open the call (only if it is recent).
  useEffect(() => {
    const last = Notifications.getLastNotificationResponse();
    if (!last || last.actionIdentifier === "ack" || last.actionIdentifier === "in_bus" || last.actionIdentifier === "coming") return;
    const sentAt = last.notification.date;
    if (sentAt && Date.now() - sentAt > 2 * 60_000) return;
    const next = extractRing(last.notification.request.content);
    if (next) showRing(next, true);
  }, [showRing]);

  useEffect(() => {
    const receivedSub = Notifications.addNotificationReceivedListener((n) => {
      const next = extractRing(n.request.content);
      if (next) showRing(next, false);
    });
    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const next = extractRing(response.notification.request.content);
      if (!next) return;
      const actionId = response.actionIdentifier;
      if (actionId === "in_bus" || actionId === "coming") {
        void ackRingOnServer(next.tag);
        if (next.rollCallId) void submitQuickRollCallAction(next.rollCallId, actionId);
        return;
      }
      if (actionId === "ack") {
        void ackRingOnServer(next.tag);
        return;
      }
      // Tap on the notification (or "Not coming", which needs the screen to confirm): open the call, connected.
      showRing(next, true);
    });
    return () => {
      receivedSub.remove();
      responseSub.remove();
      stopVibration();
      void Speech.stop();
    };
  }, [showRing, stopVibration]);

  if (!ring) return null;

  if (ring.kind === "SOS") {
    return (
      <SosAlarm
        ring={ring}
        onOpen={() => {
          void ackRingOnServer(ring.tag);
          close();
          router.push(portalHref(role, "notifications"));
        }}
        onSilence={() => {
          void ackRingOnServer(ring.tag);
          close();
        }}
      />
    );
  }

  return (
    <BusCall
      ring={ring}
      phase={phase}
      onAccept={() => {
        stopVibration();
        stopRinging();
        markCallHandled(ring.tag);
        void ackRingOnServer(ring.tag);
        setPhase("connected");
      }}
      onDecline={() => {
        void ackRingOnServer(ring.tag);
        close();
      }}
      onAnswer={async (action) => {
        if (ring.rollCallId) await submitQuickRollCallAction(ring.rollCallId, action);
        close();
      }}
      onDetails={() => {
        close();
        router.push(appHref(ring.url, role));
      }}
      onEnd={close}
    />
  );
}

function BusCall({
  ring,
  phase,
  onAccept,
  onDecline,
  onAnswer,
  onDetails,
  onEnd,
}: {
  ring: RingState;
  phase: Phase;
  onAccept: () => void;
  onDecline: () => void;
  onAnswer: (a: "in_bus" | "coming" | "not_coming") => Promise<void>;
  onDetails: () => void;
  onEnd: () => void;
}) {
  const insets = useSafeAreaInsets();
  const info: CallInfo = ring.info ?? { kind: ring.kind === "BUS_STOP" ? "BUS_STOP" : "ROLL_CALL" };
  const lang = callLanguage(deviceLocale());
  const script = botScript(info, lang);
  const [seconds, setSeconds] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [busy, setBusy] = useState(false);
  const pulse = useRef(new Animated.Value(0)).current;

  // Ringing halo while incoming.
  useEffect(() => {
    if (phase !== "incoming") return;
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.out(Easing.ease), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [phase, pulse]);

  const speak = useCallback(() => {
    void Speech.stop();
    setSpeaking(true);
    Speech.speak(script, { language: lang, rate: 0.95, onDone: () => setSpeaking(false), onStopped: () => setSpeaking(false), onError: () => setSpeaking(false) });
  }, [lang, script]);

  // Connected: timer + the bot speaks once (Repeat plays it again).
  useEffect(() => {
    if (phase !== "connected") return;
    setSeconds(0);
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    const start = setTimeout(speak, 400);
    return () => {
      clearInterval(t);
      clearTimeout(start);
      void Speech.stop();
    };
  }, [phase, speak]);

  const answer = async (a: "in_bus" | "coming" | "not_coming") => {
    if (busy) return;
    if (a === "not_coming") {
      const ok = await new Promise<boolean>((resolve) =>
        NativeAlert.alert("Not coming today?", "The bus will not wait for you, and your seat on this trip is marked as not coming.", [
          { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
          { text: "Not coming", style: "destructive", onPress: () => resolve(true) },
        ])
      );
      if (!ok) return;
    }
    setBusy(true);
    await onAnswer(a);
    setBusy(false);
  };

  const halo = {
    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }],
    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
  };

  return (
    <Modal visible animationType="slide" transparent={false} statusBarTranslucent onRequestClose={phase === "incoming" ? onDecline : onEnd}>
      <View style={[styles.call, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 28 }]}>
        <View style={styles.top}>
          <Text style={styles.kicker}>{phase === "incoming" ? "CampusFleet bus call" : formatCallTimer(seconds)}</Text>
          <View style={styles.avatarWrap}>
            {phase === "incoming" ? <Animated.View style={[styles.halo, halo]} /> : null}
            <View style={styles.avatar}>
              <PinBus size={64} ink="#5b21b6" />
            </View>
          </View>
          <Text style={styles.caller} accessibilityRole="header">
            {callerLine(info)}
          </Text>
          <Text style={styles.sub}>{phase === "incoming" ? (info.kind === "BUS_STOP" ? "Bus arriving at your stop" : "Your bus is boarding") : speaking ? "CampusFleet bot is speaking" : "Call connected"}</Text>
        </View>

        {phase === "connected" ? (
          <View style={styles.transcript} accessibilityLiveRegion="polite">
            <View style={styles.transcriptHead}>
              <Volume2 size={16} color="#d1fae5" />
              <Text style={styles.transcriptLabel}>Message</Text>
            </View>
            <Text style={styles.transcriptText}>{script}</Text>
          </View>
        ) : null}

        {phase === "incoming" ? (
          <View style={styles.roundRow}>
            <RoundButton label="Decline" color="#ef4444" icon={<PhoneOff size={30} color="#fff" />} onPress={onDecline} />
            <RoundButton label="Accept" color="#22c55e" icon={<Phone size={30} color="#fff" />} onPress={onAccept} />
          </View>
        ) : (
          <View style={styles.answers}>
            {info.kind === "ROLL_CALL" && ring.rollCallId ? (
              <>
                <AnswerButton primary label="I'm in the bus" disabled={busy} onPress={() => void answer("in_bus")} />
                <AnswerButton label="Coming, 2 min" disabled={busy} onPress={() => void answer("coming")} />
                <AnswerButton label="Not coming today" disabled={busy} onPress={() => void answer("not_coming")} />
              </>
            ) : info.kind === "ROLL_CALL" ? (
              <AnswerButton primary label="Open roll call" onPress={onDetails} />
            ) : (
              <AnswerButton primary label="OK, I'm going to the stop" onPress={onEnd} />
            )}
            <View style={styles.roundRow}>
              <RoundButton label="Repeat" color="rgba(255,255,255,0.18)" icon={<RotateCcw size={26} color="#fff" />} onPress={speak} />
              <RoundButton label="End call" color="#ef4444" icon={<PhoneOff size={28} color="#fff" />} onPress={onEnd} />
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

function RoundButton({ label, color, icon, onPress }: { label: string; color: string; icon: React.ReactNode; onPress: () => void }) {
  return (
    <View style={styles.roundWrap}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.round, { backgroundColor: color, opacity: pressed ? 0.8 : 1 }]}>
        {icon}
      </Pressable>
      <Text style={styles.roundLabel}>{label}</Text>
    </View>
  );
}

function AnswerButton({ label, primary, disabled, onPress }: { label: string; primary?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => [styles.answer, primary ? styles.answerPrimary : styles.answerSecondary, { opacity: disabled ? 0.6 : pressed ? 0.85 : 1 }]}
    >
      <Text style={[styles.answerText, primary && styles.answerTextPrimary]}>{label}</Text>
    </Pressable>
  );
}

function SosAlarm({ ring, onOpen, onSilence }: { ring: RingState; onOpen: () => void; onSilence: () => void }) {
  return (
    <Modal visible animationType="fade" transparent={false} statusBarTranslucent onRequestClose={onSilence}>
      <View style={[styles.sos]}>
        <View style={styles.sosHalo}>
          <Siren size={36} color="#fef2f2" strokeWidth={2.2} />
        </View>
        <Text style={[TYPE.labelStrong, styles.sosKicker]}>Emergency SOS</Text>
        <Text style={styles.sosTitle}>{ring.title}</Text>
        {ring.body ? <Text style={styles.sosBody}>{ring.body}</Text> : null}
        <View style={styles.sosButtons}>
          <Pressable onPress={onOpen} accessibilityRole="button" style={[styles.sosBtn, { backgroundColor: "#fff" }]}>
            <Text style={{ color: "#7f1d1d", fontSize: 16, fontWeight: "700" }}>Acknowledge &amp; open SOS</Text>
          </Pressable>
          <Pressable onPress={onSilence} accessibilityRole="button" style={styles.sosBtn}>
            <Text style={{ color: "rgba(255,255,255,0.9)", fontSize: 15, fontWeight: "600" }}>Silence alarm</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // Dark call background in both themes (like a phone call screen).
  call: { flex: 1, backgroundColor: "#0b1a14", paddingHorizontal: 24, justifyContent: "space-between", alignItems: "center" },
  top: { alignItems: "center", gap: 12, width: "100%" },
  kicker: { color: "rgba(255,255,255,0.75)", fontSize: 14, fontWeight: "600", letterSpacing: 0.3, fontVariant: ["tabular-nums"] },
  avatarWrap: { width: 132, height: 132, alignItems: "center", justifyContent: "center", marginVertical: 12 },
  halo: { position: "absolute", width: 132, height: 132, borderRadius: 66, backgroundColor: "#22c55e" },
  avatar: { width: 112, height: 112, borderRadius: 56, backgroundColor: "#5b21b6", alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "rgba(255,255,255,0.25)" },
  caller: { color: "#ffffff", fontSize: 26, fontWeight: "700", textAlign: "center" },
  sub: { color: "rgba(255,255,255,0.8)", fontSize: 16, textAlign: "center" },
  transcript: { width: "100%", maxWidth: 440, backgroundColor: "rgba(255,255,255,0.08)", borderRadius: RADII.card, padding: 16, gap: 8 },
  transcriptHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  transcriptLabel: { color: "#d1fae5", fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
  transcriptText: { color: "#ffffff", fontSize: 16, lineHeight: 23 },
  roundRow: { flexDirection: "row", justifyContent: "space-around", width: "100%", maxWidth: 360 },
  roundWrap: { alignItems: "center", gap: 8 },
  round: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  roundLabel: { color: "#ffffff", fontSize: 13, fontWeight: "600" },
  answers: { width: "100%", maxWidth: 400, gap: 12, alignItems: "center" },
  answer: { width: "100%", minHeight: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  answerPrimary: { backgroundColor: "#22c55e" },
  answerSecondary: { backgroundColor: "rgba(255,255,255,0.14)", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)" },
  answerText: { color: "#ffffff", fontSize: 16, fontWeight: "700" },
  answerTextPrimary: { color: "#052e16" },
  sos: { flex: 1, backgroundColor: "#7f1d1d", justifyContent: "center", alignItems: "center", padding: 28, gap: 14 },
  sosHalo: { width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(254,202,202,0.18)", borderWidth: 1.5, borderColor: "rgba(254,202,202,0.45)" },
  sosKicker: { color: "#fde68a", fontSize: 13 },
  sosTitle: { color: "#ffffff", fontSize: 28, fontWeight: "800", textAlign: "center" },
  sosBody: { color: "rgba(255,255,255,0.92)", fontSize: 16, lineHeight: 23, textAlign: "center", maxWidth: 420 },
  sosButtons: { width: "100%", maxWidth: 360, gap: 12, marginTop: 28 },
  sosBtn: { minHeight: 54, borderRadius: RADII.control, alignItems: "center", justifyContent: "center", paddingHorizontal: 18 },
});
