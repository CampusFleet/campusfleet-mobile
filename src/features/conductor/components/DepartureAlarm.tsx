/**
 * Departure alarm (POST /api/boarding/roaming TRIGGER_DEPARTURE_ALERT / DISMISS_ALERT). Rings the phones of riders
 * not on the bus yet; on the server it also starts the roll call (or sends its reminder).
 * `bar`: compact strip for the scanner. `button`: thumb-reach button with a message sheet (manifest).
 */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { BellRing, VolumeX } from "lucide-react-native";
import { Badge, Button, Field, Input } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useDepartureAlarm } from "@/features/crew/api";
import { Sheet } from "@/features/crew/components/Sheet";
import { toast } from "@/features/crew/components/Toast";
import type { RiderCounts } from "@/features/crew/derive";
import type { CrewDuty } from "@/features/crew/schemas";

export function DepartureAlarm({ duty, counts, variant }: { duty: CrewDuty; counts: RiderCounts; variant: "bar" | "button" }) {
  const { colors } = useTheme();
  const trip = duty.trip!;
  const alarm = useDepartureAlarm(trip.id);
  const ringing = Boolean(duty.departureAlert);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const busName = `Bus ${trip.bus.busNumber}`;

  const trigger = (msg: string) =>
    alarm.mutate(
      { on: true, message: msg.trim() || undefined },
      {
        onSuccess: () => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          toast(`Departure alarm sent to ${counts.outside} students outside the bus.`);
          setOpen(false);
        },
        onError: (e) => toast(e.message || "Could not send the departure alarm.", "error"),
      }
    );
  const stop = () =>
    alarm.mutate({ on: false }, { onSuccess: () => toast("Departure alarm stopped."), onError: (e) => toast(e.message, "error") });

  if (variant === "bar") {
    return (
      <View style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {ringing ? (
          <>
            <View style={{ flex: 1, gap: 4 }} accessibilityRole="text">
              <Text style={[TYPE.bodyStrong, { color: colors.danger }]}>Alarm ringing</Text>
              <View style={styles.badges}>
                <Badge tone="green">{`${counts.onboardConfirmed} in bus`}</Badge>
                {counts.running > 0 ? <Badge tone="amber">{`${counts.running} running`}</Badge> : null}
              </View>
            </View>
            <Button variant="secondary" label="Stop" icon={<VolumeX size={16} color={colors.foreground} />} loading={alarm.isPending} onPress={stop} />
          </>
        ) : (
          <>
            <Text style={[TYPE.body, { color: colors.mutedForeground, flex: 1 }]}>
              <Text style={{ fontWeight: "700", color: colors.foreground }}>{counts.outside}</Text> not on the bus yet
            </Text>
            <Button
              variant="danger"
              label="Sound alarm"
              accessibilityHint="Rings the phones of students who are not on the bus"
              icon={<BellRing size={16} color={colors.danger} />}
              loading={alarm.isPending}
              onPress={() => trigger(`🚨 ${busName} is departing immediately! Please board now.`)}
            />
          </>
        )}
      </View>
    );
  }

  return (
    <>
      {ringing ? (
        <Button variant="secondary" size="lg" style={{ flex: 1 }} label="Stop alarm" icon={<VolumeX size={20} color={colors.foreground} />} loading={alarm.isPending} onPress={stop} />
      ) : (
        <Button
          variant="danger"
          size="lg"
          style={{ flex: 1 }}
          label={`Alarm (${counts.outside})`}
          icon={<BellRing size={20} color={colors.danger} />}
          onPress={() => {
            setMessage(`${busName} is about to leave. Please come back and confirm you are on board.`);
            setOpen(true);
          }}
        />
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Sound departure alarm"
        footer={
          <View style={styles.pair}>
            <Button variant="secondary" size="lg" style={{ flex: 1 }} label="Cancel" onPress={() => setOpen(false)} />
            <Button variant="danger" size="lg" style={{ flex: 1 }} label={`Ring ${counts.outside} phones`} loading={alarm.isPending} onPress={() => trigger(message)} />
          </View>
        }
      >
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
          {`This starts the roll call (or sends its reminder if one is open). Students answer “I'm in the bus”, “Coming, 2 min” or “Not coming today”. ${counts.outside} riders are not on the bus yet.`}
        </Text>
        <Field label="Message">
          <Input value={message} onChangeText={setMessage} multiline maxLength={500} style={{ minHeight: 88, textAlignVertical: "top" }} />
        </Field>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, padding: SPACING.md, borderRadius: RADII.control, borderWidth: 1 },
  badges: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  pair: { flexDirection: "row", gap: SPACING.sm },
});
