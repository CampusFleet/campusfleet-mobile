import { useState } from "react";
import { Alert as NativeAlert, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { PhoneCall } from "lucide-react-native";
import { Alert, Badge, Button, Card } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { to12h } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import type { StudentRollCallView } from "@/lib/types";

export function RollCallCard({
  active,
  onUpdated,
}: {
  active: StudentRollCallView;
  onUpdated: () => void;
}) {
  const { colors } = useTheme();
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
    NativeAlert.alert(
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
    <Card style={{ backgroundColor: colors.brandSoft, borderColor: colors.primary, borderWidth: 1.5 }}>
      <View style={styles.top}>
        <Badge tone="brand" dot icon={<PhoneCall size={12} color={colors.brandText} />}>
          Roll call · Round {active.rollCall.round}
        </Badge>
      </View>
      <Text style={[TYPE.sectionTitle, { fontSize: 18, color: colors.foreground }]}>
        {active.rollCall.busNumber ? `Bus ${active.rollCall.busNumber}` : "Your bus"}
        {active.rollCall.departureTime ? ` departs ${to12h(active.rollCall.departureTime)}` : ""}
      </Text>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
        {[active.rollCall.shiftName, active.rollCall.routeName].filter(Boolean).join(" · ")}
      </Text>
      {answered && answered !== "NO_REPLY" ? (
        <Badge tone="green">Your answer: {answered.replace(/_/g, " ")}</Badge>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <View style={styles.row}>
        <Button
          variant="primary"
          disabled={busy}
          label="In bus"
          onPress={() => void sendAnswer("IN_BUS")}
          style={{ flex: 1, paddingHorizontal: 8 }}
        />
        <Button
          variant="secondary"
          disabled={busy}
          label="Coming"
          onPress={() => void sendAnswer("COMING")}
          style={{ flex: 1, paddingHorizontal: 8 }}
        />
        <Button
          variant="danger"
          disabled={busy}
          label="Not coming"
          onPress={confirmNotComing}
          style={{ flex: 1, paddingHorizontal: 8 }}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center" },
  row: { flexDirection: "row", gap: 8, marginTop: 4 },
});
