/**
 * Pre-departure roll call (platform src/components/conductor/RollCallCard.tsx). Every student on the list is
 * asked "Are you in the bus?"; answers come in live. Start / Remind (once) / Close via POST /api/conductor/roll-call.
 */
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { BellRing, CheckCircle2, ChevronDown, ChevronRight, Clock, Footprints, HelpCircle, MapPinOff, Square, Users, XCircle } from "lucide-react-native";
import { Alert, Badge, Button, Card, Skeleton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useRollCall, useRollCallAction } from "../api";
import { clock } from "../derive";
import type { RollCallAnswer, RollCallRow } from "../schemas";
import { CallButton } from "./CrewCards";
import { toast } from "./Toast";

const BUCKETS: { key: RollCallAnswer; label: string; tone: "green" | "amber" | "red" | "neutral" }[] = [
  { key: "NO_REPLY", label: "No reply", tone: "red" },
  { key: "COMING", label: "Coming", tone: "amber" },
  { key: "IN_BUS", label: "In bus", tone: "green" },
  { key: "NOT_COMING", label: "Not coming", tone: "neutral" },
];

function etaText(iso: string | null, now: number) {
  if (!iso) return null;
  const s = Math.round((new Date(iso).getTime() - now) / 1000);
  return s > 0 ? `due in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "late";
}

function rowHint(r: RollCallRow, key: RollCallAnswer, now: number): string {
  return (
    [
      r.source === "BUS_CAMERA" ? "Face scan on the bus" : null,
      key === "COMING" ? etaText(r.etaAt, now) : null,
      key === "IN_BUS" && r.locationOk === false ? `Far away${r.distanceM != null ? ` (${r.distanceM} m)` : ""}` : null,
      key === "IN_BUS" && r.locationOk === true ? "Near the bus" : null,
      key !== "NO_REPLY" && r.answeredAt && r.source !== "BUS_CAMERA" ? `Answered ${clock(r.answeredAt)}` : null,
      !r.checkedIn && key !== "NOT_COMING" ? "Not checked in" : null,
    ]
      .filter(Boolean)
      .join(" · ") || (key === "NO_REPLY" ? "No answer yet" : "")
  );
}

export function RollCallCard({ tripId }: { tripId: string }) {
  const { colors } = useTheme();
  const [activeHint, setActiveHint] = useState(false);
  const q = useRollCall(tripId, activeHint);
  const act = useRollCallAction(tripId);
  const tally = q.data ?? null;
  const isActive = tally?.rollCall.status === "ACTIVE";
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState<Record<string, boolean>>({});

  useEffect(() => setActiveHint(isActive), [isActive]);
  useEffect(() => {
    if (!isActive) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isActive]);

  const run = (action: "start" | "remind" | "close") =>
    act.mutate(action, {
      onSuccess: (r) => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        toast(r.message || "Done.", action === "close" ? "info" : "success");
      },
      onError: (e) => toast(e.message, "error"),
    });

  const c = tally?.counts;
  const subtitle = !tally
    ? "Ask every student on the list: are you in the bus?"
    : isActive
      ? `Open since ${clock(tally.rollCall.startedAt)}${tally.rollCall.startedBy ? ` · ${tally.rollCall.startedBy}` : ""}${tally.rollCall.round > 1 ? " · reminder sent" : ""}`
      : `Closed · started ${clock(tally.rollCall.startedAt)}`;
  const busy = act.isPending ? act.variables : null;

  return (
    <Card>
      <View style={styles.head}>
        <View style={[styles.headIcon, { backgroundColor: colors.brandSoft }]}>
          <BellRing size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={[TYPE.sectionTitle, { color: colors.foreground }]}>Roll call</Text>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{subtitle}</Text>
        </View>
        {isActive ? <Badge tone="green" dot>Live</Badge> : tally ? <Badge>Closed</Badge> : null}
      </View>

      {q.isPending && q.fetchStatus !== "idle" ? <Skeleton lines={1} height={56} /> : null}
      {q.isError && !tally ? <Alert tone="danger">{q.error.message}</Alert> : null}

      {c ? (
        <View style={styles.badges} accessibilityLabel={`In bus ${c.IN_BUS}, coming ${c.COMING}, not coming ${c.NOT_COMING}, no reply ${c.NO_REPLY}`}>
          <Badge tone="green" icon={<CheckCircle2 size={13} color={colors.success} />}>{`In bus ${c.IN_BUS}`}</Badge>
          <Badge tone="amber" icon={<Footprints size={13} color={colors.warning} />}>{`Coming ${c.COMING}`}</Badge>
          <Badge icon={<XCircle size={13} color={colors.mutedForeground} />}>{`Not coming ${c.NOT_COMING}`}</Badge>
          <Badge tone="red" icon={<HelpCircle size={13} color={colors.danger} />}>{`No reply ${c.NO_REPLY}`}</Badge>
        </View>
      ) : null}

      {tally?.headcountWarning ? (
        <Alert tone="danger" title="Head count is lower than the answers">
          {`Cameras counted ${tally.headcountWarning.people} people at ${clock(tally.headcountWarning.countedAt)}, but ${tally.headcountWarning.inBus} said “I'm in the bus”. Check who is really on board.`}
        </Alert>
      ) : null}
      {tally && tally.farAway.length > 0 ? (
        <Alert tone="warning" title={`Says in bus, far away (${tally.farAway.length})`}>
          {tally.farAway.map((r) => `${r.name}${r.distanceM != null ? ` (${r.distanceM} m)` : ""}`).join(", ")}
        </Alert>
      ) : null}
      {tally && tally.notCheckedIn.length > 0 ? (
        <Alert tone="info" title={`Says in bus, not checked in (${tally.notCheckedIn.length})`}>
          {tally.notCheckedIn.map((r) => r.name).join(", ")}
        </Alert>
      ) : null}

      {tally ? (
        <View style={{ gap: SPACING.sm }}>
          {BUCKETS.map((b) => {
            const rows = tally.buckets[b.key] || [];
            if (!rows.length) return null;
            const isOpen = open[b.key] ?? (isActive && (b.key === "NO_REPLY" || b.key === "COMING"));
            const Chevron = isOpen ? ChevronDown : ChevronRight;
            return (
              <View key={b.key} style={[styles.bucket, { borderColor: colors.border }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isOpen }}
                  accessibilityLabel={`${b.label}, ${rows.length}`}
                  onPress={() => setOpen((o) => ({ ...o, [b.key]: !isOpen }))}
                  style={styles.bucketHead}
                >
                  <Chevron size={18} color={colors.mutedForeground} />
                  <Badge tone={b.tone}>{b.label}</Badge>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{rows.length}</Text>
                </Pressable>
                {isOpen
                  ? rows.map((r) => (
                      <View key={r.studentId} style={styles.row}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>{r.name}</Text>
                          <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={2}>{rowHint(r, b.key, now)}</Text>
                        </View>
                        {b.key === "COMING" ? <Clock size={16} color={colors.warning} /> : null}
                        {b.key !== "NOT_COMING" ? <CallButton phone={r.phone} name={r.name} /> : null}
                      </View>
                    ))
                  : null}
              </View>
            );
          })}
          {tally.counts.total === 0 ? (
            <View style={styles.badges}>
              <Users size={16} color={colors.mutedForeground} />
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Nobody was on the list for this run.</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {!q.isPending || tally ? (
        <View style={styles.actions}>
          {!isActive ? (
            <Button
              block
              style={{ flex: 1 }}
              label={tally ? "Start a new roll call" : "Start roll call"}
              icon={<BellRing size={16} color={colors.primaryForeground} />}
              loading={busy === "start"}
              disabled={!!busy}
              onPress={() => run("start")}
            />
          ) : (
            <>
              <Button
                variant="secondary"
                style={{ flex: 1 }}
                label={tally?.rollCall.canRemind ? `Remind ${(c?.NO_REPLY ?? 0) + (c?.COMING ?? 0)}` : "Reminder sent"}
                icon={<BellRing size={16} color={colors.foreground} />}
                loading={busy === "remind"}
                disabled={!!busy || !tally?.rollCall.canRemind}
                onPress={() => run("remind")}
              />
              <Button
                variant="secondary"
                style={{ flex: 1 }}
                label="Close"
                icon={<Square size={16} color={colors.foreground} />}
                loading={busy === "close"}
                disabled={!!busy}
                onPress={() => run("close")}
              />
            </>
          )}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
  headIcon: { width: 40, height: 40, borderRadius: RADII.control, alignItems: "center", justifyContent: "center" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" },
  bucket: { borderWidth: 1, borderRadius: RADII.control, paddingHorizontal: SPACING.md, paddingBottom: SPACING.xs },
  bucketHead: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, minHeight: 44 },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, minHeight: 48, paddingVertical: 4 },
  actions: { flexDirection: "row", gap: SPACING.sm },
});
