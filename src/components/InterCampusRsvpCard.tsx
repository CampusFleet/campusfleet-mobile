import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { ArrowLeftRight } from "lucide-react-native";
import { Alert, Badge, Button, Card } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { formatRideDateLabel, to12h } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import type { PublicRsvpInvite } from "@/lib/types";

export function InterCampusRsvpCard({
  invite,
  onUpdated,
}: {
  invite: PublicRsvpInvite;
  onUpdated: () => void;
}) {
  const { colors } = useTheme();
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
    <Card style={{ backgroundColor: colors.infoSoft, borderColor: colors.infoBorder }}>
      <View style={styles.top}>
        <Badge
          tone={invite.rsvpStatus === "ACCEPTED" ? "green" : invite.rsvpStatus === "DECLINED" ? "neutral" : "blue"}
          icon={<ArrowLeftRight size={12} color={invite.rsvpStatus === "ACCEPTED" ? colors.success : colors.info} />}
        >
          Inter-campus · {invite.rsvpStatus.charAt(0) + invite.rsvpStatus.slice(1).toLowerCase()}
        </Badge>
      </View>
      <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{invite.title}</Text>
      <Text style={[TYPE.bodyStrong, { color: colors.info }]}>
        {invite.originCampusName} → {invite.destinationCampusName}
      </Text>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
        {[
          formatRideDateLabel(invite.tripDate) || invite.tripDate,
          to12h(invite.departureTime),
          invite.busNumber ? `Bus ${invite.busNumber}` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {invite.returnDate ? (
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
          Return: {[formatRideDateLabel(invite.returnDate) || invite.returnDate, to12h(invite.returnDepartureTime)].filter(Boolean).join(" · ")}
        </Text>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}

      {!invite.cutoffPassed && !invite.manifestLocked ? (
        <View style={styles.row}>
          <Button
            variant={invite.rsvpStatus === "ACCEPTED" ? "success" : "primary"}
            disabled={busy}
            onPress={() => void respond("ACCEPT")}
            label={invite.rsvpStatus === "ACCEPTED" ? "Accepted" : "Accept"}
            style={{ flex: 1 }}
          />
          <Button
            variant="secondary"
            disabled={busy}
            onPress={() => void respond("DECLINE")}
            label={invite.rsvpStatus === "DECLINED" ? "Declined" : "Decline"}
            style={{ flex: 1 }}
          />
        </View>
      ) : (
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>RSVP window closed.</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center" },
  row: { flexDirection: "row", gap: 8, marginTop: 4 },
});
