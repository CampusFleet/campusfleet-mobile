/**
 * Leave early (web /portal/leave-early): ask the class teacher to go home on an earlier bus today. If they
 * approve, the student is booked on that bus and the usual bus home is released. Earlier buses and the reason
 * rules come from the server (GET/POST/DELETE /api/students/early-departure).
 */
import { useEffect, useState } from "react";
import { Alert as NativeAlert, StyleSheet, Text, View } from "react-native";
import { BusFront, Clock, Send } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, InfoTip, QueryState, Screen, SectionTitle, Skeleton } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { ChoiceList, TextArea } from "@/features/shared/ui";
import { useLeaveEarly, useLeaveEarlyActions } from "./api";
import type { LeaveEarly } from "./schemas";

const STATUS: Record<LeaveEarly["today"][number]["status"], { label: string; tone: "amber" | "green" | "red" | "neutral" }> = {
  PENDING: { label: "Waiting for teacher", tone: "amber" },
  APPROVED: { label: "Approved", tone: "green" },
  REJECTED: { label: "Not approved", tone: "red" },
  WITHDRAWN: { label: "Withdrawn", tone: "neutral" },
};

export function LeaveEarlyScreen() {
  const { colors } = useTheme();
  const q = useLeaveEarly();
  const { request, withdraw } = useLeaveEarlyActions();
  const [shiftId, setShiftId] = useState("");
  const [reason, setReason] = useState("");

  useEffect(() => {
    const first = q.data?.options[0]?.shiftId;
    if (first && !q.data?.options.some((o) => o.shiftId === shiftId)) setShiftId(first);
  }, [q.data, shiftId]);

  return (
    <Screen onRefresh={() => q.refetch()}>
      <View style={styles.row}>
        <Text style={[TYPE.body, styles.flex, { color: colors.mutedForeground }]}>
          {"Go home on an earlier bus today, with your teacher's OK."}
        </Text>
        <InfoTip
          label="Leave early"
          text="Your class teacher gets your request. If they approve, you're booked on that bus and your usual bus home is released."
        />
      </View>
      <QueryState query={q} skeleton={<Skeleton lines={2} height={120} />}>
        {(s) => (
          <>
            {s.usualRide ? (
              <View style={styles.row}>
                <Clock size={16} color={colors.mutedForeground} />
                <Text style={[TYPE.body, styles.flex, { color: colors.mutedForeground }]}>
                  Your usual bus home: {s.usualRide.shiftName}, {s.usualRide.departs}
                </Text>
              </View>
            ) : null}
            {s.today.length > 0 ? (
              <View style={{ gap: SPACING.sm }}>
                <SectionTitle>Today</SectionTitle>
                {s.today.map((r) => (
                  <Card key={r.id}>
                    <View style={styles.head}>
                      <View style={styles.flex}>
                        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
                          {r.shiftName || "Earlier bus"}
                          {r.departs ? `, ${r.departs}` : ""}
                        </Text>
                        {r.status === "APPROVED" ? (
                          <View style={styles.row}>
                            <BusFront size={14} color={colors.success} />
                            <Text style={[TYPE.labelStrong, { color: colors.success }]}>
                              {r.busNumber != null ? `You're booked on Bus ${r.busNumber}.` : "You're booked on this bus."}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Badge tone={STATUS[r.status]?.tone ?? "neutral"}>{STATUS[r.status]?.label ?? r.status}</Badge>
                    </View>
                    <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{r.reason}</Text>
                    {r.teacherRemarks ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Teacher's note: {r.teacherRemarks}</Text> : null}
                    {r.status === "PENDING" ? (
                      <Button
                        variant="danger"
                        label="Withdraw request"
                        loading={withdraw.isPending && withdraw.variables === r.id}
                        onPress={() =>
                          NativeAlert.alert("Withdraw this request?", "Your teacher will no longer see it. You keep your usual bus home.", [
                            { text: "Keep it", style: "cancel" },
                            { text: "Withdraw", style: "destructive", onPress: () => withdraw.mutate(r.id) },
                          ])
                        }
                      />
                    ) : null}
                  </Card>
                ))}
              </View>
            ) : null}
            {withdraw.isError ? <Alert tone="danger">{withdraw.error.message}</Alert> : null}
            {s.blocked ? (
              s.today.some((r) => r.status === "PENDING" || r.status === "APPROVED") ? null : (
                <Card>
                  <EmptyState icon={<Clock size={24} color={colors.mutedForeground} />} title="You can't ask to leave early right now" description={s.blocked} />
                </Card>
              )
            ) : s.options.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<BusFront size={24} color={colors.mutedForeground} />}
                  title="No earlier bus today"
                  description="No bus on your route leaves earlier than your usual ride home for the rest of today. Contact the transport office if this is an emergency."
                />
              </Card>
            ) : (
              <Card>
                <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Which bus?</Text>
                <ChoiceList
                  label="Earlier bus"
                  value={shiftId}
                  onChange={setShiftId}
                  options={s.options.map((o) => ({ value: o.shiftId, title: o.shiftName, subtitle: o.buses.length ? `Bus ${o.buses.join(", ")}` : null, right: o.departs }))}
                />
                <Field label="Reason" hint="At least 5 characters.">
                  <TextArea value={reason} onChangeText={setReason} maxLength={300} placeholder="For example: doctor's appointment at 2 PM" />
                </Field>
                {request.isError ? <Alert tone="danger">{request.error.message}</Alert> : null}
                <Button
                  size="lg"
                  label="Send to my teacher"
                  icon={<Send size={18} color={colors.primaryForeground} />}
                  loading={request.isPending}
                  disabled={!shiftId || reason.trim().length < 5}
                  onPress={() => request.mutate({ shiftId, reason: reason.trim() }, { onSuccess: () => setReason("") })}
                />
              </Card>
            )}
          </>
        )}
      </QueryState>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: SPACING.sm },
});
