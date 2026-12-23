/**
 * Inter-campus trip invitations for students and teachers (web: InterCampusInvitePrompt, /inter-campus/rsvp).
 * Session-authenticated (/api/inter-campus/rsvp/mine): never shows a trip id or code, only title, campuses,
 * date, time and bus number. Shown on My Commute, the boarding hub, Plan and the teacher commute.
 */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { ArrowLeftRight, CheckCircle2, Clock, XCircle } from "lucide-react-native";
import { Alert, Badge, Button, Card } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { formatRideDateLabel, to12h } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import { useRespondRsvp, useRsvpInvites } from "./api";
import type { RsvpInvite } from "./schemas";

const cutoffText = (iso: string | null) =>
  iso
    ? `${new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })} IST`
    : null;

const dayLabel = (d: string | null) => (d ? formatRideDateLabel(d) ?? d : null);

export function InterCampusInvites({ onResponded }: { onResponded?: () => void }) {
  const invites = useRsvpInvites();
  const [notice, setNotice] = useState<{ tone: "success" | "info"; text: string } | null>(null);
  const respond = useRespondRsvp(onResponded);
  const list = (invites.data || []).filter((i) => i.groupRef && !i.tripCancelled);
  if (list.length === 0 && !notice) return null;
  return (
    <View style={{ gap: SPACING.sm }}>
      {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}
      {respond.isError ? <Alert tone="danger">{respond.error.message}</Alert> : null}
      {list.map((inv) => (
        <InviteCard
          key={inv.groupRef}
          inv={inv}
          busy={respond.isPending ? respond.variables?.groupRef === inv.groupRef ? respond.variables.decision : "OTHER" : null}
          onRespond={(decision) =>
            respond.mutate(
              { groupRef: inv.groupRef!, decision },
              {
                onSuccess: () =>
                  setNotice(
                    decision === "ACCEPT"
                      ? { tone: "success", text: "Seat accepted. Conflicting regular daily rides are paused with zero charge." }
                      : { tone: "info", text: "Invitation declined. Your regular daily bus stays active." }
                  ),
              }
            )
          }
        />
      ))}
    </View>
  );
}

function InviteCard({ inv, busy, onRespond }: { inv: RsvpInvite; busy: "ACCEPT" | "DECLINE" | "OTHER" | null; onRespond: (d: "ACCEPT" | "DECLINE") => void }) {
  const { colors } = useTheme();
  const cutoff = cutoffText(inv.cutoffAt);
  const closed = inv.cutoffPassed || inv.manifestLocked || inv.rsvpStatus === "EXPIRED";
  const tone = inv.rsvpStatus === "ACCEPTED" ? "green" : inv.rsvpStatus === "DECLINED" ? "red" : inv.rsvpStatus === "EXPIRED" ? "neutral" : "blue";
  const label = inv.rsvpStatus === "ACCEPTED" ? "Accepted" : inv.rsvpStatus === "DECLINED" ? "Declined" : inv.rsvpStatus === "EXPIRED" ? "Expired" : "Pending reply";
  return (
    <Card style={{ borderColor: colors.brandBorder, backgroundColor: colors.brandSoft }}>
      <View style={styles.top}>
        <View style={styles.flex}>
          <Text style={[TYPE.labelStrong, { color: colors.primary }]}>{inv.rsvpStatus === "INVITED" ? "INTER-CAMPUS TRIP INVITATION" : "INTER-CAMPUS TRIP"}</Text>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{inv.title}</Text>
        </View>
        <Badge tone={tone}>{label}</Badge>
      </View>
      <View style={styles.route}>
        <ArrowLeftRight size={14} color={colors.mutedForeground} />
        <Text style={[TYPE.body, styles.flex, { color: colors.foreground }]}>
          {inv.originCampusName || "Campus not set"} → {inv.destinationCampusName || "Campus not set"}
        </Text>
      </View>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
        {[dayLabel(inv.tripDate), to12h(inv.departureTime), inv.busNumber != null ? `Bus ${inv.busNumber}` : null].filter(Boolean).join(" · ")}
      </Text>
      {inv.returnDate ? (
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
          Return: {[dayLabel(inv.returnDate), to12h(inv.returnDepartureTime)].filter(Boolean).join(" · ")}
        </Text>
      ) : null}
      {cutoff && !closed ? (
        <View style={styles.route}>
          <Clock size={14} color={colors.warning} />
          <Text style={[TYPE.labelStrong, styles.flex, { color: colors.warning }]}>
            Respond by {cutoff}. Your regular daily bus stays unchanged unless you accept.
          </Text>
        </View>
      ) : null}
      {closed ? (
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>The reply window has closed.</Text>
      ) : (
        <View style={styles.row}>
          <Button
            style={styles.flex}
            label={inv.rsvpStatus === "ACCEPTED" ? "Accepted" : "Accept seat"}
            icon={<CheckCircle2 size={16} color={colors.primaryForeground} />}
            loading={busy === "ACCEPT"}
            disabled={busy !== null || inv.rsvpStatus === "ACCEPTED"}
            onPress={() => onRespond("ACCEPT")}
          />
          <Button
            style={styles.flex}
            variant="secondary"
            label={inv.rsvpStatus === "DECLINED" ? "Declined" : "Decline"}
            icon={<XCircle size={16} color={colors.foreground} />}
            loading={busy === "DECLINE"}
            disabled={busy !== null || inv.rsvpStatus === "DECLINED"}
            onPress={() => onRespond("DECLINE")}
          />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  top: { flexDirection: "row", alignItems: "flex-start", gap: SPACING.sm },
  route: { flexDirection: "row", alignItems: "center", gap: 6 },
  row: { flexDirection: "row", gap: SPACING.sm },
});
