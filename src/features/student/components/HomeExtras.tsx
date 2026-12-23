/**
 * Smaller My Commute pieces:
 * - OutgoingSeatCard: missed the morning bus but still has a seat home (web: OutgoingSeatPrompt).
 * - CrewSheet: today's bus and its conductor (web: StudentCrewSheet), emergency 112.
 * - SosSheet: rider emergency alert to transport staff and the trip's conductor (web: SOSModal, /api/students/sos).
 */
import { useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import * as Location from "expo-location";
import { BusFront, Clock, Phone, ShieldAlert } from "lucide-react-native";
import { Alert, Button, Card, Field } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { api } from "@/api/client";
import { useMutation } from "@tanstack/react-query";
import { to12h } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import type { Ride } from "@/features/shared/schemas";
import { CardHeader, ChoiceList, InfoRows, Sheet, TextArea } from "@/features/shared/ui";
import { useAnswerOutgoingSeat, useOutgoingSeat } from "../api";

export function OutgoingSeatCard({ enabled }: { enabled: boolean }) {
  const { colors } = useTheme();
  const q = useOutgoingSeat(enabled);
  const answer = useAnswerOutgoingSeat();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  if (message) return <Alert tone={message.ok ? "success" : "danger"}>{message.text}</Alert>;
  const p = q.data;
  if (!p) return null;
  const reply = (confirm: boolean) =>
    answer.mutate(confirm, {
      onSuccess: () => setMessage({ ok: true, text: confirm ? "Your seat home is kept." : "Seat released. Thanks for letting us know." }),
      onError: (e) => setMessage({ ok: false, text: e.message }),
    });
  return (
    <Card style={{ borderColor: colors.warningBorder }}>
      <CardHeader icon={<BusFront size={20} color={colors.warning} />} title="Need the bus home today?" subtitle="You weren't on the morning bus." />
      <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
        {p.busNumber ? `Bus ${p.busNumber}` : "Your bus"}
        {p.shiftName ? ` · ${p.shiftName}` : ""}
        {p.departureTime ? ` · leaves ${to12h(p.departureTime)}` : ""}
      </Text>
      {p.confirmBy ? (
        <View style={styles.row}>
          <Clock size={16} color={colors.warning} />
          <Text style={[TYPE.labelStrong, styles.flex, { color: colors.warning }]}>Confirm by {to12h(p.confirmBy)} or the seat goes to someone else.</Text>
        </View>
      ) : null}
      <View style={styles.row}>
        <Button style={styles.flex} variant="secondary" label="Not today" disabled={answer.isPending} onPress={() => reply(false)} />
        <Button style={styles.flex} label="Keep my seat" loading={answer.isPending && answer.variables === true} disabled={answer.isPending} onPress={() => reply(true)} />
      </View>
    </Card>
  );
}

export function CrewSheet({ open, onClose, ride }: { open: boolean; onClose: () => void; ride: Ride | undefined }) {
  const { colors } = useTheme();
  const stop = ride?.stops.find((s) => s.id === ride.myStopId);
  return (
    <Sheet open={open} onClose={onClose} title="Contact your bus">
      {!ride ? (
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Your bus is loading.</Text>
      ) : !ride.hasRide ? (
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>You have no bus today, so there is no crew to contact.</Text>
      ) : (
        <>
          <InfoRows
            rows={[
              { label: "Bus", value: ride.busNumber ? `Bus ${ride.busNumber}` : null },
              { label: "Shift", value: ride.shiftName },
              { label: "Route", value: ride.routeName },
              { label: "Your stop", value: stop?.name },
            ]}
          />
          {ride.conductor?.phone ? (
            <Button
              size="lg"
              variant="success"
              label={`Call conductor${ride.conductor.name ? ` · ${ride.conductor.name}` : ""}`}
              icon={<Phone size={20} color="#ffffff" />}
              onPress={() => void Linking.openURL(`tel:${ride.conductor!.phone}`)}
            />
          ) : (
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No conductor is assigned to your bus yet.</Text>
          )}
        </>
      )}
      <Button variant="danger" label="Emergency: call 112" icon={<ShieldAlert size={18} color={colors.danger} />} onPress={() => void Linking.openURL("tel:112")} />
    </Sheet>
  );
}

const REASONS = [
  { value: "EMERGENCY_PANIC", title: "Emergency" },
  { value: "MEDICAL", title: "Medical" },
  { value: "HARASSMENT", title: "Unsafe / harassment" },
  { value: "LOST", title: "Missed the bus / lost" },
  { value: "OTHER", title: "Other" },
] as const;
type Reason = (typeof REASONS)[number]["value"];

export function SosSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const [reason, setReason] = useState<Reason>("EMERGENCY_PANIC");
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const sos = useMutation({
    mutationFn: async () => {
      let coords: { latitude: number; longitude: number } | null = null;
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.granted) {
          const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
          coords = { latitude: p.coords.latitude, longitude: p.coords.longitude };
        }
      } catch {
        /* send without location */
      }
      return api.post("/api/students/sos", { reason, note: note.trim() || undefined, ...(coords || {}) });
    },
    onSuccess: () => setSent(true),
  });
  const close = () => {
    setSent(false);
    setNote("");
    sos.reset();
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title="SOS: get help">
      {sent ? (
        <Alert tone="success" title="Help is on the way">
          The transport office and your bus crew were alerted with your location. If you are in danger, call 112 now.
        </Alert>
      ) : (
        <>
          <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Alerts the transport office and your bus conductor with your location.</Text>
          <ChoiceList<Reason> label="What happened?" value={reason} onChange={setReason} options={REASONS.map((r) => ({ value: r.value, title: r.title }))} />
          <Field label="Note (optional)">
            <TextArea value={note} onChangeText={setNote} maxLength={500} placeholder="Where are you? What do you need?" />
          </Field>
          {sos.isError ? <Alert tone="danger">{`${sos.error.message} Call 112 now if you are in danger.`}</Alert> : null}
          <Button size="lg" variant="danger" label="Send SOS alert" loading={sos.isPending} onPress={() => sos.mutate()} />
        </>
      )}
      <Button variant="secondary" label="Call 112" icon={<Phone size={18} color={colors.foreground} />} onPress={() => void Linking.openURL("tel:112")} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
});
