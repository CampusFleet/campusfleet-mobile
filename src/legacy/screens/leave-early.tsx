import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert as NativeAlert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { Alert, Badge, Button, Card, Field, Input, SectionTitle } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { to12h } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";
import type { LeaveEarlyState } from "@/lib/types";

export default function LeaveEarlyScreen() {
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [state, setState] = useState<LeaveEarlyState | null>(null);
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/students/early-departure");
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not load leave-early options.");
      }
      const next: LeaveEarlyState = {
        blocked: data.blocked ?? null,
        usualRide: data.usualRide ?? null,
        options: Array.isArray(data.options) ? data.options : [],
        today: Array.isArray(data.today) ? data.today : [],
      };
      setState(next);
      setSelectedShiftId((prev) =>
        prev && next.options.some((o) => o.shiftId === prev)
          ? prev
          : next.options[0]?.shiftId ?? null
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load leave-early options.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    if (!selectedShiftId) {
      setError("Choose an earlier shift first.");
      return;
    }
    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      setError("Write a short reason (at least 5 characters).");
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/students/early-departure", {
        method: "POST",
        body: JSON.stringify({ shiftId: selectedShiftId, reason: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not submit request.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setReason("");
      setNotice("Request sent to your teacher.");
      setState({
        blocked: data.blocked ?? null,
        usualRide: data.usualRide ?? null,
        options: Array.isArray(data.options) ? data.options : [],
        today: Array.isArray(data.today) ? data.today : [],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not submit request.");
    } finally {
      setSubmitting(false);
    }
  };

  const withdraw = (requestId: string) => {
    NativeAlert.alert("Withdraw request?", "Cancel this leave-early request for today?", [
      { text: "Keep", style: "cancel" },
      {
        text: "Withdraw",
        style: "destructive",
        onPress: async () => {
          setError(null);
          setNotice(null);
          try {
            const res = await apiFetch("/api/students/early-departure", {
              method: "DELETE",
              body: JSON.stringify({ requestId }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || "Could not withdraw.");
            setNotice("Request withdrawn.");
            setState({
              blocked: data.blocked ?? null,
              usualRide: data.usualRide ?? null,
              options: Array.isArray(data.options) ? data.options : [],
              today: Array.isArray(data.today) ? data.today : [],
            });
          } catch (e) {
            setError(e instanceof Error ? e.message : "Could not withdraw.");
          }
        },
      },
    ]);
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.primary} />
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {loading && !state ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <>
          {state?.usualRide ? (
            <Card>
              <Badge tone="brand">Usual return ride</Badge>
              <Text style={[TYPE.sectionTitle, { fontSize: 18, color: colors.foreground }]}>
                {state.usualRide.shiftName}
              </Text>
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                Departs {to12h(state.usualRide.departs)}
              </Text>
            </Card>
          ) : null}

          <Card>
            <SectionTitle>Request an earlier bus</SectionTitle>
            {state?.blocked ? (
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{state.blocked}</Text>
            ) : !state?.options.length ? (
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No earlier shifts available today.</Text>
            ) : (
              <>
                <View style={{ gap: 8 }}>
                  {state.options.map((opt) => {
                    const active = selectedShiftId === opt.shiftId;
                    return (
                      <Pressable
                        key={opt.shiftId}
                        onPress={() => setSelectedShiftId(opt.shiftId)}
                        style={[
                          styles.optionCard,
                          {
                            borderColor: active ? colors.primary : colors.border,
                            backgroundColor: active ? colors.brandSoft : colors.subtle,
                          },
                        ]}
                      >
                        <Text style={[TYPE.bodyStrong, { color: active ? colors.primary : colors.foreground }]}>
                          {opt.shiftName}
                        </Text>
                        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                          Departs {to12h(opt.departs)}
                          {opt.buses.length ? ` · Buses ${opt.buses.join(", ")}` : ""}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Field label="Reason" hint="At least 5 characters.">
                  <Input
                    value={reason}
                    onChangeText={setReason}
                    placeholder="Short reason for leaving early…"
                    multiline
                    maxLength={300}
                    style={{ minHeight: 88, textAlignVertical: "top" }}
                  />
                </Field>

                <Button
                  variant="primary"
                  size="lg"
                  block
                  loading={submitting}
                  label="Send request"
                  onPress={() => void submit()}
                />
              </>
            )}
          </Card>

          <Card>
            <SectionTitle>Today&apos;s requests</SectionTitle>
            {!state?.today.length ? (
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No leave-early requests today.</Text>
            ) : (
              state.today.map((req) => (
                <View
                  key={req.id}
                  style={[styles.reqCard, { backgroundColor: colors.subtle, borderColor: colors.border }]}
                >
                  <View style={styles.reqTop}>
                    <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>
                      {req.shiftName || "Earlier shift"}
                      {req.departs ? ` · ${to12h(req.departs)}` : ""}
                    </Text>
                    <Badge
                      tone={
                        req.status === "APPROVED"
                          ? "green"
                          : req.status === "REJECTED"
                            ? "red"
                            : "amber"
                      }
                    >
                      {req.status}
                    </Badge>
                  </View>
                  <Text style={[TYPE.body, { fontSize: 13, color: colors.mutedForeground }]}>{req.reason}</Text>
                  {req.busNumber ? (
                    <Text style={[TYPE.labelStrong, { color: colors.success }]}>Assigned: Bus {req.busNumber}</Text>
                  ) : null}
                  {req.teacherRemarks ? (
                    <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Teacher: {req.teacherRemarks}</Text>
                  ) : null}
                  {req.status === "PENDING" ? (
                    <Button variant="danger" label="Withdraw" onPress={() => withdraw(req.id)} />
                  ) : null}
                </View>
              ))
            )}
          </Card>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  optionCard: {
    borderWidth: 1,
    borderRadius: RADII.control,
    padding: 12,
    minHeight: 54,
    justifyContent: "center",
    gap: 2,
  },
  reqCard: {
    borderRadius: RADII.control,
    padding: 12,
    borderWidth: 1,
    gap: 6,
  },
  reqTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
});
