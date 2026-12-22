import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";
import type { LeaveEarlyState } from "@/lib/types";

export default function LeaveEarlyScreen() {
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
    Alert.alert("Withdraw request?", "Cancel this leave-early request for today?", [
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
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={BRAND_COLOR} />}
    >
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
      {notice ? (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}

      {loading && !state ? (
        <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginTop: 40 }} />
      ) : (
        <>
          {state?.usualRide ? (
            <View style={styles.card}>
              <Text style={styles.kicker}>USUAL RETURN RIDE</Text>
              <Text style={styles.title}>{state.usualRide.shiftName}</Text>
              <Text style={styles.muted}>Departs {state.usualRide.departs}</Text>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Request an earlier bus</Text>
            {state?.blocked ? (
              <Text style={styles.muted}>{state.blocked}</Text>
            ) : !state?.options.length ? (
              <Text style={styles.muted}>No earlier shifts available today.</Text>
            ) : (
              <>
                <View style={styles.optionList}>
                  {state.options.map((opt) => {
                    const active = selectedShiftId === opt.shiftId;
                    return (
                      <Pressable
                        key={opt.shiftId}
                        onPress={() => setSelectedShiftId(opt.shiftId)}
                        style={[styles.optionCard, active && styles.optionActive]}
                      >
                        <Text style={[styles.optionTitle, active && styles.optionTitleActive]}>
                          {opt.shiftName}
                        </Text>
                        <Text style={styles.muted}>
                          Departs {opt.departs}
                          {opt.buses.length ? ` · Buses ${opt.buses.join(", ")}` : ""}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <TextInput
                  value={reason}
                  onChangeText={setReason}
                  placeholder="Short reason for leaving early (min 5 characters)…"
                  placeholderTextColor="#9ca3af"
                  multiline
                  maxLength={300}
                  style={styles.input}
                />

                <Pressable
                  disabled={submitting}
                  onPress={() => void submit()}
                  style={[styles.primaryBtn, submitting && styles.disabled]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.primaryText}>Send request</Text>
                  )}
                </Pressable>
              </>
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Today&apos;s requests</Text>
            {!state?.today.length ? (
              <Text style={styles.muted}>No leave-early requests today.</Text>
            ) : (
              state.today.map((req) => (
                <View key={req.id} style={styles.reqCard}>
                  <View style={styles.reqTop}>
                    <Text style={styles.reqTitle}>
                      {req.shiftName || "Earlier shift"}
                      {req.departs ? ` · ${req.departs}` : ""}
                    </Text>
                    <Text style={[styles.badge, req.status === "APPROVED" && styles.badgeOk, req.status === "REJECTED" && styles.badgeErr]}>
                      {req.status}
                    </Text>
                  </View>
                  <Text style={styles.muted}>{req.reason}</Text>
                  {req.busNumber ? (
                    <Text style={styles.busNote}>Assigned: Bus {req.busNumber}</Text>
                  ) : null}
                  {req.teacherRemarks ? (
                    <Text style={styles.muted}>Teacher: {req.teacherRemarks}</Text>
                  ) : null}
                  {req.status === "PENDING" ? (
                    <Pressable onPress={() => withdraw(req.id)} style={styles.withdrawBtn}>
                      <Text style={styles.withdrawText}>Withdraw</Text>
                    </Pressable>
                  ) : null}
                </View>
              ))
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  kicker: { fontSize: 11, fontWeight: "800", color: BRAND_COLOR, letterSpacing: 0.5 },
  title: { fontSize: 18, fontWeight: "800", color: "#111827" },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: "#111827" },
  muted: { fontSize: 13, color: "#6b7280", lineHeight: 18 },
  optionList: { gap: 8 },
  optionCard: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 12,
    padding: 12,
    backgroundColor: "#f9fafb",
    gap: 2,
  },
  optionActive: { borderColor: BRAND_COLOR, backgroundColor: "#f5f3ff" },
  optionTitle: { fontSize: 14, fontWeight: "700", color: "#111827" },
  optionTitleActive: { color: BRAND_COLOR },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 12,
    padding: 12,
    minHeight: 84,
    textAlignVertical: "top",
    fontSize: 14,
    color: "#111827",
    backgroundColor: "#f9fafb",
  },
  primaryBtn: { backgroundColor: BRAND_COLOR, borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  disabled: { opacity: 0.6 },
  primaryText: { color: "#ffffff", fontWeight: "700", fontSize: 15 },
  reqCard: {
    backgroundColor: "#f9fafb",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    gap: 4,
  },
  reqTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  reqTitle: { flex: 1, fontSize: 14, fontWeight: "700", color: "#111827" },
  badge: { fontSize: 10, fontWeight: "800", color: "#92400e", backgroundColor: "#fef3c7", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeOk: { color: "#065f46", backgroundColor: "#d1fae5" },
  badgeErr: { color: "#991b1b", backgroundColor: "#fee2e2" },
  busNote: { fontSize: 12, fontWeight: "700", color: "#059669" },
  withdrawBtn: { alignSelf: "flex-start", paddingVertical: 4 },
  withdrawText: { color: "#b91c1c", fontSize: 12, fontWeight: "700" },
  errorBox: { backgroundColor: "#fef2f2", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#fecaca" },
  errorText: { color: "#b91c1c", fontSize: 13 },
  noticeBox: { backgroundColor: "#ecfdf5", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#6ee7b7" },
  noticeText: { color: "#065f46", fontSize: 13, fontWeight: "600" },
});
