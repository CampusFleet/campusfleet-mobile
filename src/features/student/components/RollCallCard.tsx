/**
 * Pre-departure roll call: "Are you in the bus?" (web: RollCallSheet). Polls /api/students/roll-call/active
 * (15 s while open); the push ring is handled app-wide by RingingModal. The answer can change until it closes.
 * Shows bus number, shift, route and departure time only.
 */
import { Alert as NativeAlert, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { BellRing } from "lucide-react-native";
import { Alert, Badge, Button, Card } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { to12h } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import { useNow } from "@/features/shared/ui";
import { useAnswerRollCall, useRollCall } from "../api";

type Answer = "IN_BUS" | "COMING" | "NOT_COMING";

const ANSWER_LABEL: Record<string, string> = { IN_BUS: "In the bus", COMING: "Coming", NOT_COMING: "Not coming" };

async function position(): Promise<{ latitude: number; longitude: number } | null> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { latitude: p.coords.latitude, longitude: p.coords.longitude };
  } catch {
    return null;
  }
}

export function RollCallCard({ enabled }: { enabled: boolean }) {
  const { colors } = useTheme();
  const rc = useRollCall(enabled);
  const answer = useAnswerRollCall();
  const now = useNow(1_000);
  const active = rc.data;
  if (!active) return null;

  const left = active.rollCall.closesAt ? Math.max(0, Math.round((Date.parse(active.rollCall.closesAt) - now) / 1000)) : null;
  const mine = active.myAnswer.answer;

  const send = async (a: Answer) => {
    const coords = a === "IN_BUS" ? await position() : null;
    answer.mutate(
      { rollCallId: active.rollCall.id, answer: a, ...(coords || {}), ...(a === "NOT_COMING" ? { confirmNotComing: true } : {}) },
      { onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}) }
    );
  };

  const notComing = () =>
    NativeAlert.alert(
      "Not coming today?",
      "You will be marked absent for this bus only and your seat is given to someone else. You can change this until the roll call closes.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Yes, not coming", style: "destructive", onPress: () => void send("NOT_COMING") },
      ]
    );

  return (
    <Card style={{ borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.brandSoft }}>
      <View style={styles.top}>
        <Badge tone="brand" dot icon={<BellRing size={12} color={colors.brandText} />}>
          {active.rollCall.round > 1 ? `Roll call · reminder ${active.rollCall.round - 1}` : "Roll call"}
        </Badge>
        {left != null ? (
          <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>
            Closes in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
          </Text>
        ) : null}
      </View>
      <Text style={[TYPE.sectionTitle, { fontSize: 18, color: colors.foreground }]} accessibilityRole="header">
        Are you in the bus?
      </Text>
      <Text style={[TYPE.body, { color: colors.foreground }]}>
        {[
          active.rollCall.busNumber != null ? `Bus ${active.rollCall.busNumber}` : "Your bus",
          active.rollCall.departureTime ? `leaves ${to12h(active.rollCall.departureTime)}` : null,
        ]
          .filter(Boolean)
          .join(" ")}
      </Text>
      {active.rollCall.shiftName || active.rollCall.routeName ? (
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{[active.rollCall.shiftName, active.rollCall.routeName].filter(Boolean).join(" · ")}</Text>
      ) : null}
      {mine && mine !== "NO_REPLY" ? (
        <Badge tone={mine === "NOT_COMING" ? "red" : "green"}>Your answer: {ANSWER_LABEL[mine] ?? mine}</Badge>
      ) : null}
      {active.myAnswer.locationOk === false ? (
        <Alert tone="warning">Your phone looks far from the bus. If you are on board, show yourself to the conductor.</Alert>
      ) : null}
      {answer.isError ? <Alert tone="danger">{answer.error.message}</Alert> : null}
      <View style={{ gap: SPACING.sm }}>
        <Button size="lg" label="I'm in the bus" loading={answer.isPending && answer.variables?.answer === "IN_BUS"} disabled={answer.isPending} onPress={() => void send("IN_BUS")} />
        <View style={styles.row}>
          <Button
            style={styles.flex}
            variant="secondary"
            label="Coming, 2 min"
            loading={answer.isPending && answer.variables?.answer === "COMING"}
            disabled={answer.isPending}
            onPress={() => void send("COMING")}
          />
          <Button style={styles.flex} variant="danger" label="Not coming today" disabled={answer.isPending} onPress={notComing} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACING.sm },
  row: { flexDirection: "row", gap: SPACING.sm },
});
