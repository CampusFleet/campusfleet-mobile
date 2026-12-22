import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import type { StudentRollCallView } from "@/lib/types";

export function RollCallCard({
  active,
  onUpdated,
}: {
  active: StudentRollCallView;
  onUpdated: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendAnswer = async (
    answer: "IN_BUS" | "COMING" | "NOT_COMING",
    confirmNotComing = false
  ) => {
    setBusy(true);
    setError(null);
    try {
      let coords: { latitude: number; longitude: number } | null = null;
      if (answer === "IN_BUS") {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.granted) {
          const pos = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          }).catch(() => null);
          if (pos) coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        }
      }
      const res = await apiFetch("/api/students/roll-call/answer", {
        method: "POST",
        body: JSON.stringify({
          rollCallId: active.rollCall.id,
          answer,
          ...(coords ? coords : {}),
          ...(confirmNotComing ? { confirmNotComing: true } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not send response.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send response.");
    } finally {
      setBusy(false);
    }
  };

  const confirmNotComing = () => {
    Alert.alert(
      "Release your seat?",
      "Marking Not coming marks you absent for this run and frees your seat.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Not coming", style: "destructive", onPress: () => void sendAnswer("NOT_COMING", true) },
      ]
    );
  };

  const answered = active.myAnswer.answer;

  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>ROLL CALL · ROUND {active.rollCall.round}</Text>
      <Text style={styles.title}>
        {active.rollCall.busNumber ? `Bus ${active.rollCall.busNumber}` : "Your bus"}
        {active.rollCall.departureTime ? ` departs ${active.rollCall.departureTime}` : ""}
      </Text>
      <Text style={styles.sub}>
        {[active.rollCall.shiftName, active.rollCall.routeName].filter(Boolean).join(" · ")}
      </Text>
      {answered && answered !== "NO_REPLY" ? (
        <Text style={styles.answered}>Your answer: {answered.replace(/_/g, " ")}</Text>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.row}>
        <Pressable disabled={busy} onPress={() => void sendAnswer("IN_BUS")} style={[styles.btn, styles.primary]}>
          <Text style={styles.primaryText}>In bus</Text>
        </Pressable>
        <Pressable disabled={busy} onPress={() => void sendAnswer("COMING")} style={[styles.btn, styles.secondary]}>
          <Text style={styles.secondaryText}>Coming</Text>
        </Pressable>
        <Pressable disabled={busy} onPress={confirmNotComing} style={[styles.btn, styles.danger]}>
          <Text style={styles.dangerText}>Not coming</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#faf5ff",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1.5,
    borderColor: BRAND_COLOR,
    gap: 6,
  },
  kicker: { fontSize: 11, fontWeight: "800", color: BRAND_COLOR, letterSpacing: 0.6 },
  title: { fontSize: 18, fontWeight: "800", color: "#111827" },
  sub: { fontSize: 13, color: "#4b5563" },
  answered: { fontSize: 12, fontWeight: "700", color: "#059669", marginTop: 2 },
  error: { fontSize: 12, color: "#b91c1c" },
  row: { flexDirection: "row", gap: 8, marginTop: 6 },
  btn: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  primary: { backgroundColor: BRAND_COLOR },
  primaryText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
  secondary: { backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#c4b5fd" },
  secondaryText: { color: BRAND_COLOR, fontSize: 13, fontWeight: "700" },
  danger: { backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fecaca" },
  dangerText: { color: "#b91c1c", fontSize: 13, fontWeight: "700" },
});
