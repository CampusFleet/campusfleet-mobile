/**
 * Gate passes (web /teacher/gate-passes): leave-early requests from the teacher's classes. Approve books the
 * student on the bus they picked and frees their usual seat home; "Don't approve" keeps their usual bus.
 * Either way the student is told. Data: GET/PATCH /api/teacher/early-departures.
 */
import { useMemo, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { BusFront, Check, CheckCircle2, Clock, MinusCircle, Phone, ShieldCheck, X, XCircle } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, QueryState, Screen, Segmented, Skeleton } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { Avatar, PickerField } from "@/features/shared/ui";
import { useDecideGatePass, useGatePasses, type GatePass } from "./api";

type Filter = "PENDING" | "APPROVED" | "REJECTED" | "ALL";
const TONE: Record<GatePass["status"], "amber" | "green" | "red" | "neutral"> = { PENDING: "amber", APPROVED: "green", REJECTED: "red", WITHDRAWN: "neutral", EXPIRED: "neutral" };
const LABEL: Record<GatePass["status"], string> = { PENDING: "Waiting", APPROVED: "Approved", REJECTED: "Not approved", WITHDRAWN: "Withdrawn", EXPIRED: "Expired" };

export function GatePassesScreen() {
  const { colors } = useTheme();
  const q = useGatePasses();
  const decide = useDecideGatePass();
  const [filter, setFilter] = useState<Filter>("PENDING");
  const [classId, setClassId] = useState("ALL");
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const classes = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of q.data ?? []) if (r.classId) m.set(r.classId, r.className || "Class");
    return [...m.entries()].map(([id, name]) => ({ id, name }));
  }, [q.data]);

  const act = (r: GatePass, approve: boolean) => {
    setMessage(null);
    decide.mutate(
      { requestId: r.id, status: approve ? "APPROVED" : "REJECTED", remarks: remarks[r.id] || "" },
      {
        onSuccess: () => setMessage({ ok: true, text: approve ? `Approved. ${r.studentName || "The student"} is booked on the earlier bus.` : `Not approved. ${r.studentName || "The student"} keeps their usual bus home.` }),
        onError: (e) => setMessage({ ok: false, text: e.message }),
      }
    );
  };

  return (
    <Screen onRefresh={() => q.refetch()}>
      {message ? <Alert tone={message.ok ? "success" : "danger"}>{message.text}</Alert> : null}
      <QueryState query={q} skeleton={<Skeleton lines={3} height={140} />}>
        {(list) => {
          const count = (s: GatePass["status"]) => list.filter((r) => r.status === s).length;
          const shown = list.filter((r) => (filter === "ALL" || r.status === filter) && (classId === "ALL" || r.classId === classId));
          return (
            <>
              <Segmented<Filter>
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "PENDING", label: `Waiting (${count("PENDING")})` },
                  { value: "APPROVED", label: `Approved (${count("APPROVED")})` },
                  { value: "REJECTED", label: `No (${count("REJECTED")})` },
                  { value: "ALL", label: `All (${list.length})` },
                ]}
              />
              {classes.length > 1 ? (
                <Field label="Class">
                  <PickerField title="Class" placeholder="All classes" value={classId} onChange={setClassId} options={[{ value: "ALL", label: "All classes" }, ...classes.map((c) => ({ value: c.id, label: c.name }))]} />
                </Field>
              ) : null}
              {shown.length === 0 ? (
                <Card>
                  <EmptyState
                    icon={<ShieldCheck size={24} color={colors.mutedForeground} />}
                    title={filter === "PENDING" ? "Nothing waiting" : "No requests here"}
                    description={filter === "PENDING" ? "New leave-early requests from your classes show up here." : "Try another filter."}
                  />
                </Card>
              ) : (
                shown.map((r) => (
                  <Card key={r.id}>
                    <View style={styles.head}>
                      <Avatar name={r.studentName} photoUrl={r.studentPhoto} size={40} />
                      <View style={styles.flex}>
                        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                          {r.studentName || "Name not set"}
                        </Text>
                        <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                          {r.className || "Class not set"}
                          {r.requestDate ? ` · ${r.requestDate}` : ""}
                        </Text>
                      </View>
                      <Badge tone={TONE[r.status]} icon={<StatusIcon status={r.status} />}>
                        {LABEL[r.status] ?? r.status}
                      </Badge>
                    </View>
                    <View style={styles.row}>
                      <BusFront size={16} color={colors.primary} />
                      <Text style={[TYPE.body, styles.flex, { color: colors.foreground }]}>
                        Wants: {r.shiftName || "Earlier bus"}
                        {r.departs ? `, ${r.departs}` : ""}
                        {r.status === "APPROVED" && r.busNumber != null ? ` · booked on Bus ${r.busNumber}` : ""}
                      </Text>
                    </View>
                    <Text style={[TYPE.body, styles.reason, { color: colors.foreground, backgroundColor: colors.subtle }]}>{r.reason}</Text>
                    {r.teacherRemarks ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Your note: {r.teacherRemarks}</Text> : null}
                    {r.status === "PENDING" ? (
                      <>
                        <Field label="Note for the student (optional)">
                          <Input value={remarks[r.id] || ""} onChangeText={(v) => setRemarks((p) => ({ ...p, [r.id]: v }))} maxLength={300} />
                        </Field>
                        <View style={styles.row}>
                          <Button
                            style={styles.flex}
                            variant="success"
                            label="Approve"
                            icon={<Check size={16} color="#ffffff" />}
                            loading={decide.isPending && decide.variables?.requestId === r.id && decide.variables.status === "APPROVED"}
                            disabled={decide.isPending}
                            onPress={() => act(r, true)}
                          />
                          <Button style={styles.flex} variant="secondary" label="Don't approve" icon={<X size={16} color={colors.foreground} />} disabled={decide.isPending} onPress={() => act(r, false)} />
                        </View>
                      </>
                    ) : null}
                    {r.studentPhone ? (
                      <Button variant="ghost" label={`Call ${r.studentName || "student"}`} icon={<Phone size={16} color={colors.foreground} />} onPress={() => void Linking.openURL(`tel:${r.studentPhone}`)} />
                    ) : null}
                  </Card>
                ))
              )}
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}

function StatusIcon({ status }: { status: GatePass["status"] }) {
  const { colors } = useTheme();
  const Icon = status === "APPROVED" ? CheckCircle2 : status === "REJECTED" ? XCircle : status === "PENDING" ? Clock : MinusCircle;
  const c = status === "APPROVED" ? colors.success : status === "REJECTED" ? colors.danger : status === "PENDING" ? colors.warning : colors.mutedForeground;
  return <Icon size={12} color={c} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  reason: { padding: SPACING.md, borderRadius: 12, overflow: "hidden" },
});
