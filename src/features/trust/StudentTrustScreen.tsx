/**
 * /transport-manager/student-trust and /transport-admin/student-trust (web pages of the same path), spec platform
 * docs/STUDENT_TRUST.md "Screens". Without params: the list, lowest score first, band filter, search, Call.
 * `?student=<id>` (row tap, STUDENT_TRUST_LOW push): that student's score and incident history with "Contacted"
 * (Excused / Confirmed + note). Staff only: any other role sees a no-access note and nothing is fetched.
 */
import { useMemo, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Phone, ShieldCheck, SlidersHorizontal, X } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, SectionTitle, Segmented } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { Avatar } from "@/features/crew/components/Avatar";
import { useReviewFlag, useTrustStudent, useTrustStudents } from "./api";
import {
  BAND_LABEL,
  BAND_TONE,
  NOTE_MAX,
  STATUS_LABEL,
  STATUS_TONE,
  TRUST_COPY as C,
  bandsLine,
  canEditTrustSettings,
  canReviewFlag,
  canReviewTrust,
  canViewTrust,
  flagDetailLine,
  kindLabel,
  reviewNoteError,
  scoreLabel,
  scorePct,
  searchStudents,
  sortStudents,
  studentSubLine,
  trustWhen,
} from "./logic";
import type { TrustBand, TrustFlag, TrustStudentRow } from "./schemas";

export function StudentTrustScreen() {
  const { user } = useAuth();
  const { student } = useLocalSearchParams<{ student?: string }>();
  if (!canViewTrust(user?.role)) {
    return (
      <Screen>
        <Alert tone="warning">{C.noAccess}</Alert>
      </Screen>
    );
  }
  const id = typeof student === "string" && student ? student : null;
  return id ? <TrustDetail studentId={id} role={user?.role} /> : <TrustList role={user?.role} />;
}

type BandFilter = TrustBand | "all";

function TrustList({ role }: { role: string | null | undefined }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const [band, setBand] = useState<BandFilter>("all");
  const [q, setQ] = useState("");
  const list = useTrustStudents(band);
  return (
    <Screen onRefresh={() => list.refetch()}>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" style={[TYPE.pageTitle, { color: colors.foreground }]}>{C.title}</Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{C.subtitle}</Text>
      </View>
      <Segmented<BandFilter>
        value={band}
        onChange={setBand}
        options={[
          { value: "all", label: "All" },
          { value: "contact", label: BAND_LABEL.contact },
          { value: "watch", label: BAND_LABEL.watch },
          { value: "good", label: BAND_LABEL.good },
        ]}
      />
      <Field label="Search students">
        <View>
          <Input value={q} onChangeText={setQ} placeholder="Name, ID or bus" autoCorrect={false} autoCapitalize="none" returnKeyType="search" style={{ paddingRight: 52 }} />
          {q ? <IconButton label="Clear search" variant="ghost" icon={<X size={18} color={colors.mutedForeground} />} onPress={() => setQ("")} style={styles.clear} /> : null}
        </View>
      </Field>
      <QueryState query={list}>
        {(d) => {
          const rows = searchStudents(sortStudents(d.students), q);
          return (
            <>
              <Card>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{bandsLine(d.settings)}</Text>
                {canEditTrustSettings(role) ? (
                  <Button variant="secondary" label="Score settings" icon={<SlidersHorizontal size={16} color={colors.foreground} />} onPress={() => router.push(to("trust-settings"))} />
                ) : null}
              </Card>
              {rows.length === 0 ? (
                <EmptyState icon={<ShieldCheck size={24} color={colors.mutedForeground} />} title="No students" description={q || band !== "all" ? C.emptyFiltered : C.empty} />
              ) : (
                rows.map((s) => <StudentRow key={s.studentId} s={s} onOpen={() => router.push(to("student-trust", { student: s.studentId }))} />)
              )}
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}

export function ScoreBar({ score, band }: { score: number; band: TrustBand }) {
  const { colors } = useTheme();
  const pct = scorePct(score);
  const fg = band === "contact" ? colors.danger : band === "watch" ? colors.warning : colors.success;
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={scoreLabel(score)} accessibilityValue={{ min: 0, max: 100, now: pct }} style={[styles.track, { backgroundColor: colors.subtle }]}>
      <View style={{ width: `${pct}%`, height: "100%", backgroundColor: fg, borderRadius: 4 }} />
    </View>
  );
}

function CallStudent({ phone, name }: { phone: string | null; name: string }) {
  const { colors } = useTheme();
  if (!phone) return null;
  return (
    <Button
      variant="secondary"
      label="Call"
      accessibilityLabel={`Call ${name}`}
      icon={<Phone size={16} color={colors.success} />}
      onPress={() => void Linking.openURL(`tel:${phone.replace(/[^0-9+]/g, "")}`)}
    />
  );
}

function StudentRow({ s, onOpen }: { s: TrustStudentRow; onOpen: () => void }) {
  const { colors } = useTheme();
  const name = s.fullName || "Name not set";
  return (
    <Card>
      <View style={styles.rowTop}>
        <Avatar url={s.photoUrl} name={name} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={styles.nameRow}>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground, flexShrink: 1 }]} numberOfLines={1}>{name}</Text>
            <Badge tone={BAND_TONE[s.band]}>{BAND_LABEL[s.band]}</Badge>
          </View>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>{studentSubLine(s)}</Text>
        </View>
        <Text style={[TYPE.stat, { color: colors.foreground }]}>{scorePct(s.score)}</Text>
      </View>
      <ScoreBar score={s.score} band={s.band} />
      {s.lastIncidentAt ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{`Last incident ${trustWhen(s.lastIncidentAt)}`}</Text> : null}
      <View style={styles.actions}>
        <CallStudent phone={s.phone} name={name} />
        <Button style={{ flex: 1 }} label="Open" accessibilityLabel={`Open ${name}`} onPress={onOpen} />
      </View>
    </Card>
  );
}

function TrustDetail({ studentId, role }: { studentId: string; role: string | null | undefined }) {
  const { colors } = useTheme();
  const detail = useTrustStudent(studentId);
  return (
    <Screen onRefresh={() => detail.refetch()}>
      <QueryState query={detail}>
        {({ student: s, flags }) => {
          const name = s.fullName || "Name not set";
          return (
            <>
              <Card>
                <View style={styles.rowTop}>
                  <Avatar url={s.photoUrl} name={name} size={64} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text accessibilityRole="header" style={[TYPE.pageTitle, { color: colors.foreground }]} numberOfLines={2}>{name}</Text>
                    <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>{studentSubLine(s)}</Text>
                  </View>
                </View>
                <View style={styles.nameRow}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{scoreLabel(s.score)}</Text>
                  <Badge tone={BAND_TONE[s.band]}>{BAND_LABEL[s.band]}</Badge>
                </View>
                <ScoreBar score={s.score} band={s.band} />
                <CallStudent phone={s.phone} name={name} />
              </Card>
              <SectionTitle>{C.history}</SectionTitle>
              {flags.length === 0 ? (
                <Card>
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{C.noHistory}</Text>
                </Card>
              ) : (
                flags.map((f) => <FlagRow key={f.id} f={f} canReview={canReviewTrust(role)} />)
              )}
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}

function FlagRow({ f, canReview }: { f: TrustFlag; canReview: boolean }) {
  const { colors } = useTheme();
  const review = useReviewFlag();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"EXCUSED" | "CONFIRMED">("CONFIRMED");
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const detailLine = useMemo(() => flagDetailLine(f), [f]);
  const noteError = touched ? reviewNoteError(note) : null;
  const save = () => {
    setTouched(true);
    if (reviewNoteError(note)) return;
    review.mutate({ flagId: f.id, status, note }, { onSuccess: () => setOpen(false) });
  };
  return (
    <Card>
      <View style={styles.nameRow}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{kindLabel(f.kind)}</Text>
        <Text style={[TYPE.bodyStrong, { color: f.reviewStatus === "EXCUSED" ? colors.mutedForeground : colors.danger }]}>
          {f.reviewStatus === "EXCUSED" ? `${f.points} given back` : `−${f.points}`}
        </Text>
      </View>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{[trustWhen(f.createdAt), detailLine].filter(Boolean).join(" · ")}</Text>
      <View style={styles.nameRow}>
        <Badge tone={STATUS_TONE[f.reviewStatus]}>{STATUS_LABEL[f.reviewStatus]}</Badge>
        {f.reviewedAt ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{`Reviewed ${trustWhen(f.reviewedAt)}`}</Text> : null}
      </View>
      {f.note ? <Text style={[TYPE.body, { color: colors.foreground }]}>{`“${f.note}”`}</Text> : null}
      {canReview && canReviewFlag(f.reviewStatus) ? (
        open ? (
          <View style={[styles.form, { borderColor: colors.border }]}>
            <Segmented<"EXCUSED" | "CONFIRMED">
              value={status}
              onChange={setStatus}
              options={[
                { value: "EXCUSED", label: C.excused },
                { value: "CONFIRMED", label: C.confirmed },
              ]}
            />
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
              {status === "EXCUSED" ? "The points are given back." : "The points still count."}
            </Text>
            <Field label="Note" error={noteError} hint={`${note.trim().length} / ${NOTE_MAX}`}>
              <Input value={note} onChangeText={setNote} onBlur={() => setTouched(true)} placeholder={C.notePlaceholder} multiline maxLength={NOTE_MAX + 50} accessibilityLabel="Note" />
            </Field>
            {review.error ? <Alert tone="danger">{review.error instanceof Error ? review.error.message : "Could not save."}</Alert> : null}
            <View style={styles.actions}>
              <Button variant="secondary" label={C.cancel} onPress={() => setOpen(false)} disabled={review.isPending} />
              <Button style={{ flex: 1 }} label={C.save} loading={review.isPending} onPress={save} />
            </View>
          </View>
        ) : (
          <Button variant="secondary" label={C.contacted} accessibilityLabel={`${C.contacted}: ${kindLabel(f.kind)}`} onPress={() => setOpen(true)} />
        )
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  clear: { position: "absolute", right: 2, top: 1 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  actions: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  track: { height: 8, borderRadius: 4, overflow: "hidden" },
  form: { gap: SPACING.sm, borderTopWidth: 1, paddingTop: SPACING.sm, borderRadius: RADII.control },
});
