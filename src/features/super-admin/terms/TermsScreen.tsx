/**
 * Super admin Terms and Conditions (web: /super-admin/terms, SuperAdminTermsView).
 * See the version in force, write an update with an effective date at least 7 days away (every user is emailed
 * and must accept it from that date or delete their account), cancel a scheduled update, and browse all versions.
 */
import { useMemo, useState } from "react";
import { Alert as NativeAlert, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { FileText, Plus, Send, Trash2 } from "lucide-react-native";
import { Alert, Badge, Button, Card, Field, IconButton, Input, QueryState, Screen, Skeleton, WithInfo } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { CardHeader } from "@/features/shared/ui";
import { DayField } from "@/features/admin/shared/DateFields";
import { Muted } from "@/features/admin/shared/ui";
import { formatTermsDate, TERMS_URL, termsUrl } from "@/features/shared/terms";
import { useCancelTerms, usePublishTerms, useTermsAdmin } from "../api";
import {
  draftError,
  earliestEffectiveDay,
  effectiveAtFor,
  fromDraft,
  pickVersions,
  TERMS_MIN_NOTICE_DAYS,
  toDraft,
  todayIst,
  type DraftSection,
  type TermsVersion,
} from "./logic";
import { addDaysToDate } from "../trips/dates";

export function TermsScreen() {
  const query = useTermsAdmin();
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryState query={query} skeleton={<Skeleton lines={3} height={120} />}>
        {(data) => <Terms versions={data.versions} contactEmail={data.contactEmail} />}
      </QueryState>
    </Screen>
  );
}

function Terms({ versions, contactEmail }: { versions: TermsVersion[]; contactEmail: string | null }) {
  const { colors } = useTheme();
  const { current, upcoming } = useMemo(() => pickVersions(versions), [versions]);
  const publish = usePublishTerms();
  const cancel = useCancelTerms();
  const [editing, setEditing] = useState(false);
  const [day, setDay] = useState(addDaysToDate(todayIst(), 30));
  const [summary, setSummary] = useState("");
  const [draft, setDraft] = useState<DraftSection[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const icon = (I: typeof FileText) => <I size={20} color={colors.primary} />;

  const startEdit = () => {
    setDraft(toDraft(current?.sections ?? []));
    setSummary("");
    setDay(addDaysToDate(todayIst(), 30));
    setFormError(null);
    publish.reset();
    setEditing(true);
  };
  const setSection = (i: number, patch: Partial<DraftSection>) => setDraft((d) => d.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const askPublish = () => {
    const problem = draftError(day, summary, draft);
    setFormError(problem);
    if (problem) return;
    const effectiveAt = effectiveAtFor(day);
    NativeAlert.alert(
      "Publish the new terms?",
      `Every user with an email address will be emailed now. The new terms take effect on ${formatTermsDate(effectiveAt)}; from then, users must accept them to keep using Campus Fleet. You can cancel until that date, but emails already sent cannot be recalled.`,
      [
        { text: "Not now", style: "cancel" },
        {
          text: "Publish and email users",
          onPress: () =>
            publish.mutate(
              { effectiveAt, summary: summary.trim(), sections: fromDraft(draft) },
              {
                onSuccess: (d) => {
                  setEditing(false);
                  setDone(`Published ${d.version.version}. ${d.version.recipients} email(s) queued.`);
                },
              }
            ),
        },
      ]
    );
  };

  const askCancel = (v: TermsVersion) =>
    NativeAlert.alert("Cancel the scheduled update?", `${v.version} will not take effect. Emails not sent yet are stopped; users who already got the email are not told automatically.`, [
      { text: "Keep it", style: "cancel" },
      { text: "Cancel update", style: "destructive", onPress: () => cancel.mutate(v.version, { onSuccess: () => setDone("Scheduled update cancelled.") }) },
    ]);

  const statusBadge = (v: TermsVersion) =>
    v.cancelledAt ? <Badge>Cancelled</Badge> : v.version === current?.version ? <Badge tone="green">In force</Badge> : v.version === upcoming?.version ? <Badge tone="amber">Scheduled</Badge> : <Badge>Earlier</Badge>;

  return (
    <>
      <View style={{ gap: SPACING.xs }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>Terms and Conditions</Text>
        <WithInfo
          label="Terms and Conditions"
          info={{ text: "Every user is emailed a summary. From the effective date they must accept the new terms or delete their account." }}
        >
          <Muted>Publish an update at least {TERMS_MIN_NOTICE_DAYS} days before it takes effect.</Muted>
        </WithInfo>
        <Button variant="ghost" label="Open the public page" onPress={() => void WebBrowser.openBrowserAsync(TERMS_URL)} />
      </View>
      {!contactEmail ? <Alert tone="warning">No contact email is set. Set TERMS_CONTACT_EMAIL (or GMAIL_USER) on the website so users can write to you about the terms.</Alert> : null}
      {done ? <Alert tone="success">{done}</Alert> : null}
      {cancel.error ? <Alert tone="danger">{cancel.error.message}</Alert> : null}

      <Card>
        <CardHeader icon={icon(FileText)} title="In force now" action={current ? <Badge tone="green" dot>{current.version}</Badge> : <Badge>None</Badge>} />
        <Muted>{current ? `Effective since ${formatTermsDate(current.effectiveAt)} · ${current.sections.length} section(s).` : "No terms are published yet."}</Muted>
      </Card>

      {upcoming ? (
        <Card>
          <CardHeader icon={icon(Send)} title="Scheduled update" action={<Badge tone="amber">{formatTermsDate(upcoming.effectiveAt)}</Badge>} />
          <Text style={[TYPE.body, { color: colors.foreground }]}>
            {upcoming.version} · emailed to {upcoming.recipients} user(s) on {formatTermsDate(upcoming.publishedAt)}.
          </Text>
          <Text style={[TYPE.body, { color: colors.foreground }]}>{upcoming.summary}</Text>
          <Button variant="secondary" label="Preview" onPress={() => void WebBrowser.openBrowserAsync(termsUrl(upcoming.version))} />
          <Button variant="danger" label="Cancel update" loading={cancel.isPending} onPress={() => askCancel(upcoming)} />
        </Card>
      ) : null}

      {!upcoming && !editing ? <Button label="Write an update" icon={<Plus size={16} color={colors.primaryForeground} />} onPress={startEdit} /> : null}

      {editing ? (
        <Card>
          <CardHeader icon={icon(FileText)} title="New version" />
          <DayField label="Effective date (from 00:00 India time)" value={day} onChange={setDay} min={earliestEffectiveDay()} />
          <Field label="What changed" hint="Plain words. Sent in the email and shown in the app when users are asked to accept.">
            <Input value={summary} onChangeText={setSummary} multiline maxLength={2000} style={{ minHeight: 96, textAlignVertical: "top" }} />
          </Field>
          {draft.map((s, i) => (
            <View key={i} style={{ gap: SPACING.sm, paddingTop: SPACING.sm, borderTopWidth: 1, borderTopColor: colors.border }}>
              <View style={{ flexDirection: "row", alignItems: "flex-end", gap: SPACING.sm }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Field label={`Section ${i + 1} title`}>
                    <Input value={s.title} onChangeText={(t) => setSection(i, { title: t })} maxLength={120} />
                  </Field>
                </View>
                <IconButton label={`Remove section ${i + 1}`} icon={<Trash2 size={18} color={colors.danger} />} onPress={() => setDraft((d) => d.filter((_, j) => j !== i))} />
              </View>
              <Field label="Points" hint="One point per line.">
                <Input value={s.points} onChangeText={(t) => setSection(i, { points: t })} multiline style={{ minHeight: 96, textAlignVertical: "top" }} />
              </Field>
            </View>
          ))}
          <Button variant="secondary" label="Add section" icon={<Plus size={16} color={colors.foreground} />} onPress={() => setDraft((d) => [...d, { title: "", points: "" }])} />
          {formError || publish.error ? <Alert tone="danger">{formError || publish.error?.message}</Alert> : null}
          <Button label="Publish and email users" loading={publish.isPending} disabled={publish.isPending} onPress={askPublish} />
          <Button variant="secondary" label="Discard" disabled={publish.isPending} onPress={() => setEditing(false)} />
        </Card>
      ) : null}

      <Card>
        <CardHeader title="All versions" />
        {[...versions].reverse().map((v) => (
          <View key={v.version} style={{ gap: SPACING.xs, paddingVertical: SPACING.sm, borderTopWidth: 1, borderTopColor: colors.border }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm, flexWrap: "wrap" }}>
              <Text
                accessibilityRole="link"
                onPress={() => void WebBrowser.openBrowserAsync(termsUrl(v.version))}
                style={[TYPE.bodyStrong, { color: colors.primary, textDecorationLine: "underline" }]}
              >
                {v.version}
              </Text>
              {statusBadge(v)}
            </View>
            <Muted>
              Effective {formatTermsDate(v.effectiveAt)} · {v.recipients} email(s)
            </Muted>
          </View>
        ))}
      </Card>
    </>
  );
}
