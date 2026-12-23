import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, Vibration, View } from "react-native";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import { appHref, portalHref } from "@/navigation/hrefs";
import { BusFront, PhoneCall, Siren } from "lucide-react-native";
import { RADII, TYPE } from "@/constants/theme";
import {
  RING_VIBRATE,
  ackRingOnServer,
  isRingTag,
  submitQuickRollCallAction,
} from "@/lib/push";

interface RingState {
  tag: string;
  kind: "SOS" | "ROLL_CALL" | "BUS_STOP";
  title: string;
  body: string;
  url: string;
  rollCallId?: string;
}

const AUTO_STOP_MS = 30_000;

export function extractRing(content: Notifications.NotificationContent): RingState | null {
  const data = (content.data || {}) as Record<string, unknown>;
  const tag = typeof data.tag === "string" ? data.tag : "";
  const rawKind = typeof data.kind === "string" ? data.kind.toUpperCase() : "";
  const wantsRing = data.ring === true || isRingTag(tag);
  if (!wantsRing || !isRingTag(tag)) return null;

  const kind: RingState["kind"] =
    rawKind === "SOS" || tag.startsWith("sos-")
      ? "SOS"
      : rawKind === "BUS_STOP" || tag.startsWith("busstop-")
        ? "BUS_STOP"
        : "ROLL_CALL";

  return {
    tag,
    kind,
    title: content.title || (kind === "SOS" ? "SOS Alert" : "CampusFleet Alert"),
    body: content.body || "",
    url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/",
    rollCallId: typeof data.rollCallId === "string" ? data.rollCallId : undefined,
  };
}

/**
 * Full-screen call-style overlay mirroring web's RingingScreen.tsx.
 * Stops repeating server pushes via POST /api/push/ack as soon as the user responds or dismisses.
 */
export function RingingModal() {
  const router = useRouter();
  const { user } = useAuth();
  const role = user?.role;
  const [ring, setRing] = useState<RingState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopVibration = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    Vibration.cancel();
  }, []);

  const showRing = useCallback(
    (next: RingState) => {
      stopVibration();
      setRing(next);
      Vibration.vibrate(RING_VIBRATE, true);
      timerRef.current = setTimeout(() => {
        Vibration.cancel();
      }, AUTO_STOP_MS);
    },
    [stopVibration]
  );

  const dismiss = useCallback(
    async (current: RingState, options?: { action?: "in_bus" | "coming" | "open" }) => {
      stopVibration();
      setRing(null);
      void ackRingOnServer(current.tag);
      void Notifications.dismissAllNotificationsAsync().catch(() => {});

      if (options?.action === "in_bus" || options?.action === "coming") {
        if (current.rollCallId) {
          await submitQuickRollCallAction(current.rollCallId, options.action);
        }
        return;
      }

      if (options?.action === "open") {
        router.push(current.kind === "SOS" ? portalHref(role, "notifications") : appHref(current.url, role));
      }
    },
    [router, role, stopVibration]
  );

  useEffect(() => {
    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      const next = extractRing(notification.request.content);
      if (next) showRing(next);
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
      if (actionId === "not_coming") {
        void ackRingOnServer(next.tag);
        router.push(appHref(next.url, role));
        return;
      }
      showRing(next);
    });

    return () => {
      receivedSub.remove();
      responseSub.remove();
      stopVibration();
    };
  }, [router, role, showRing, stopVibration]);

  if (!ring) return null;
  const isSos = ring.kind === "SOS";

  return (
    <Modal visible animationType="fade" transparent={false} statusBarTranslucent>
      <View style={[styles.screen, isSos ? styles.sosBg : styles.callBg]}>
        <View style={[styles.iconHalo, isSos ? styles.sosHalo : styles.callHalo]}>
          {isSos ? (
            <Siren size={36} color="#fef2f2" strokeWidth={2.2} />
          ) : ring.kind === "BUS_STOP" ? (
            <BusFront size={36} color="#f5f3ff" strokeWidth={2.2} />
          ) : (
            <PhoneCall size={36} color="#f5f3ff" strokeWidth={2.2} />
          )}
        </View>
        <Text style={[TYPE.labelStrong, styles.kicker]}>
          {isSos ? "Emergency SOS" : ring.kind === "BUS_STOP" ? "Bus arriving" : "Roll call"}
        </Text>
        <Text style={styles.title}>{ring.title}</Text>
        {ring.body ? <Text style={styles.body}>{ring.body}</Text> : null}

        <View style={styles.buttons}>
          {ring.kind === "ROLL_CALL" ? (
            <>
              <Pressable
                onPress={() => void dismiss(ring, { action: "in_bus" })}
                style={[styles.btn, styles.btnPrimary]}
              >
                <Text style={styles.btnPrimaryText}>I&apos;m in the bus</Text>
              </Pressable>
              <Pressable
                onPress={() => void dismiss(ring, { action: "coming" })}
                style={[styles.btn, styles.btnSecondary]}
              >
                <Text style={styles.btnSecondaryText}>I&apos;m coming (2 min)</Text>
              </Pressable>
              <Pressable
                onPress={() => void dismiss(ring, { action: "open" })}
                style={[styles.btn, styles.btnGhost]}
              >
                <Text style={styles.btnGhostText}>Open details / Not coming</Text>
              </Pressable>
            </>
          ) : ring.kind === "BUS_STOP" ? (
            <>
              <Pressable
                onPress={() => void dismiss(ring, { action: "coming" })}
                style={[styles.btn, styles.btnPrimary]}
              >
                <Text style={styles.btnPrimaryText}>I&apos;m coming</Text>
              </Pressable>
              <Pressable
                onPress={() => void dismiss(ring)}
                style={[styles.btn, styles.btnGhost]}
              >
                <Text style={styles.btnGhostText}>Got it</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable
                onPress={() => void dismiss(ring, { action: "open" })}
                style={[styles.btn, styles.btnPrimary]}
              >
                <Text style={styles.btnPrimaryText}>Acknowledge &amp; open SOS</Text>
              </Pressable>
              <Pressable
                onPress={() => void dismiss(ring)}
                style={[styles.btn, styles.btnGhost]}
              >
                <Text style={styles.btnGhostText}>Silence alarm</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 28,
    gap: 14,
  },
  sosBg: { backgroundColor: "#7f1d1d" },
  callBg: { backgroundColor: "#2e1065" },
  iconHalo: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  sosHalo: { backgroundColor: "rgba(254, 202, 202, 0.18)", borderWidth: 1.5, borderColor: "rgba(254, 202, 202, 0.45)" },
  callHalo: { backgroundColor: "rgba(221, 214, 254, 0.18)", borderWidth: 1.5, borderColor: "rgba(221, 214, 254, 0.45)" },
  kicker: {
    color: "#fde68a",
    fontSize: 13,
  },
  title: {
    color: "#ffffff",
    fontSize: 28,
    fontWeight: "800",
    textAlign: "center",
  },
  body: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 16,
    lineHeight: 23,
    textAlign: "center",
    maxWidth: 420,
  },
  buttons: {
    width: "100%",
    maxWidth: 360,
    gap: 12,
    marginTop: 28,
  },
  btn: {
    minHeight: 54,
    borderRadius: RADII.control,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  btnPrimary: { backgroundColor: "#ffffff" },
  btnPrimaryText: { color: "#5b21b6", fontSize: 16, fontWeight: "700" },
  btnSecondary: { backgroundColor: "rgba(255,255,255,0.18)", borderWidth: 1, borderColor: "rgba(255,255,255,0.45)" },
  btnSecondaryText: { color: "#ffffff", fontSize: 16, fontWeight: "700" },
  btnGhost: { paddingVertical: 12 },
  btnGhostText: { color: "rgba(255,255,255,0.85)", fontSize: 14, fontWeight: "600" },
});
