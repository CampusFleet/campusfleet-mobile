import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import type { PublicRsvpInvite } from "@/lib/types";

export function InterCampusRsvpCard({
  invite,
  onUpdated,
}: {
  invite: PublicRsvpInvite;
  onUpdated: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!invite.groupRef || invite.tripCancelled) return null;

  const respond = async (decision: "ACCEPT" | "DECLINE") => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/inter-campus/rsvp/mine", {
        method: "POST",
        body: JSON.stringify({ groupRef: invite.groupRef, decision }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not save response.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save response.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>INTER-CAMPUS INVITE · {invite.rsvpStatus}</Text>
      <Text style={styles.title}>{invite.title}</Text>
      <Text style={styles.sub}>
        {invite.originCampusName} → {invite.destinationCampusName}
      </Text>
      <Text style={styles.meta}>
        {[invite.tripDate, invite.departureTime, invite.busNumber ? `Bus ${invite.busNumber}` : null]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {invite.returnDate ? (
        <Text style={styles.meta}>
          Return: {[invite.returnDate, invite.returnDepartureTime].filter(Boolean).join(" · ")}
        </Text>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {!invite.cutoffPassed && !invite.manifestLocked ? (
        <View style={styles.row}>
          <Pressable
            disabled={busy}
            onPress={() => void respond("ACCEPT")}
            style={[styles.btn, invite.rsvpStatus === "ACCEPTED" ? styles.accepted : styles.primary]}
          >
            <Text style={styles.primaryText}>
              {invite.rsvpStatus === "ACCEPTED" ? "Accepted" : "Accept"}
            </Text>
          </Pressable>
          <Pressable
            disabled={busy}
            onPress={() => void respond("DECLINE")}
            style={[styles.btn, styles.secondary]}
          >
            <Text style={styles.secondaryText}>
              {invite.rsvpStatus === "DECLINED" ? "Declined" : "Decline"}
            </Text>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.meta}>RSVP window closed.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#eff6ff",
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: "#bfdbfe",
    gap: 5,
  },
  kicker: { fontSize: 11, fontWeight: "800", color: "#1d4ed8", letterSpacing: 0.5 },
  title: { fontSize: 16, fontWeight: "800", color: "#111827" },
  sub: { fontSize: 13, fontWeight: "600", color: "#1e3a8a" },
  meta: { fontSize: 12, color: "#4b5563" },
  error: { fontSize: 12, color: "#b91c1c" },
  row: { flexDirection: "row", gap: 8, marginTop: 6 },
  btn: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  primary: { backgroundColor: BRAND_COLOR },
  accepted: { backgroundColor: "#059669" },
  primaryText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
  secondary: { backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#cbd5e1" },
  secondaryText: { color: "#334155", fontSize: 13, fontWeight: "700" },
});
