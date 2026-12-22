import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";
import type { WalletResponse } from "@/lib/types";

interface PlanState {
  hasStudent?: boolean;
  hasAccess?: boolean;
  mode?: "SUBSCRIPTION" | "PER_TRIP" | null;
  passEnabled?: boolean;
  perTripEnabled?: boolean;
  passActive?: boolean;
  walletEnabled?: boolean;
}

const inr = (paise: number) => `₹${(paise / 100).toFixed(2)}`;

export default function WalletScreen() {
  const { contentMaxWidth } = useResponsiveLayout();
  const [plan, setPlan] = useState<PlanState | null>(null);
  const [walletData, setWalletData] = useState<WalletResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyMode, setBusyMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [planRes, walletRes] = await Promise.all([
        apiFetch("/api/students/plan"),
        apiFetch("/api/students/wallet"),
      ]);
      const pData = await planRes.json().catch(() => ({}));
      const wData = await walletRes.json().catch(() => ({}));
      if (planRes.ok && pData.success) setPlan((pData.plan ?? null) as PlanState | null);
      if (walletRes.ok && wData.success) setWalletData(wData as WalletResponse);
      else if (!planRes.ok) throw new Error(pData.error || "Could not load pass & wallet.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load pass & wallet.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const switchPlan = (mode: "SUBSCRIPTION" | "PER_TRIP") => {
    Alert.alert(
      "Switch payment plan?",
      mode === "PER_TRIP"
        ? "Switch to paying per trip from your CampusFleet wallet?"
        : "Switch to the semester bus pass?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Switch",
          onPress: async () => {
            setBusyMode(true);
            setError(null);
            setNotice(null);
            try {
              const res = await apiFetch("/api/students/plan", {
                method: "POST",
                body: JSON.stringify({ mode }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok || !data.success) throw new Error(data.error || "Could not switch plan.");
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              setNotice("Plan updated.");
              void load();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Could not switch plan.");
            } finally {
              setBusyMode(false);
            }
          },
        },
      ]
    );
  };

  const w = walletData?.wallet;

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

      {loading && !walletData && !plan ? (
        <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginTop: 40 }} />
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.kicker}>PASS &amp; ACCESS</Text>
            <Text style={styles.title}>
              {plan?.passActive
                ? "Semester pass active"
                : plan?.mode === "PER_TRIP"
                  ? "Pay per trip"
                  : plan?.hasAccess
                    ? "Transport active"
                    : "Not activated yet"}
            </Text>
            {walletData?.pass ? (
              <Text style={styles.muted}>
                Pass due: {inr(walletData.pass.feeDuePaise)} · From wallet: {inr(walletData.pass.fromWalletPaise)} · Pay now: {inr(walletData.pass.payNowPaise)}
              </Text>
            ) : null}
            {plan?.passEnabled && plan?.perTripEnabled ? (
              <View style={styles.row}>
                <Pressable
                  disabled={busyMode || plan.mode === "SUBSCRIPTION"}
                  onPress={() => switchPlan("SUBSCRIPTION")}
                  style={[styles.planBtn, plan.mode === "SUBSCRIPTION" && styles.planBtnActive]}
                >
                  <Text style={[styles.planText, plan.mode === "SUBSCRIPTION" && styles.planTextActive]}>
                    Semester pass
                  </Text>
                </Pressable>
                <Pressable
                  disabled={busyMode || plan.mode === "PER_TRIP"}
                  onPress={() => switchPlan("PER_TRIP")}
                  style={[styles.planBtn, plan.mode === "PER_TRIP" && styles.planBtnActive]}
                >
                  <Text style={[styles.planText, plan.mode === "PER_TRIP" && styles.planTextActive]}>
                    Pay per trip
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          {w ? (
            <View style={styles.card}>
              <Text style={styles.kicker}>WALLET BALANCE</Text>
              <Text style={styles.balance}>{inr(w.walletBalancePaise)}</Text>
              {w.duesPaise > 0 ? (
                <Text style={styles.dues}>Unpaid dues: {inr(w.duesPaise)}</Text>
              ) : null}
              {!w.ready ? (
                <Text style={styles.muted}>Wallet is not enabled on your campus yet.</Text>
              ) : null}
            </View>
          ) : null}

          {walletData?.pendingRide ? (
            <View style={styles.pendingCard}>
              <Text style={styles.pendingTitle}>Payment pending for upcoming ride</Text>
              <Text style={styles.muted}>
                {[
                  walletData.pendingRide.shiftName,
                  walletData.pendingRide.departureTime,
                  walletData.pendingRide.farePaise != null ? inr(walletData.pendingRide.farePaise) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Recent wallet history</Text>
            {!w?.ledger?.length ? (
              <Text style={styles.muted}>No wallet transactions yet.</Text>
            ) : (
              w.ledger.slice(0, 25).map((item) => (
                <View key={item.id} style={styles.ledgerRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ledgerKind}>{item.kind.replace(/_/g, " ")}</Text>
                    {item.note ? <Text style={styles.muted}>{item.note}</Text> : null}
                  </View>
                  <Text style={[styles.ledgerAmt, item.amountPaise >= 0 ? styles.credit : styles.debit]}>
                    {item.amountPaise >= 0 ? "+" : ""}
                    {inr(item.amountPaise)}
                  </Text>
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
    gap: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  kicker: { fontSize: 11, fontWeight: "800", color: BRAND_COLOR, letterSpacing: 0.5 },
  title: { fontSize: 19, fontWeight: "800", color: "#111827" },
  balance: { fontSize: 32, fontWeight: "900", color: "#111827" },
  dues: { fontSize: 13, fontWeight: "700", color: "#b91c1c" },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: "#111827" },
  muted: { fontSize: 13, color: "#6b7280", lineHeight: 18 },
  row: { flexDirection: "row", gap: 8, marginTop: 4 },
  planBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#f9fafb",
  },
  planBtnActive: { borderColor: BRAND_COLOR, backgroundColor: BRAND_COLOR },
  planText: { fontSize: 13, fontWeight: "700", color: "#374151" },
  planTextActive: { color: "#ffffff" },
  pendingCard: {
    backgroundColor: "#fffbeb",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#fcd34d",
    gap: 3,
  },
  pendingTitle: { fontSize: 14, fontWeight: "700", color: "#92400e" },
  ledgerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "#f3f4f6",
  },
  ledgerKind: { fontSize: 13, fontWeight: "700", color: "#111827", textTransform: "capitalize" },
  ledgerAmt: { fontSize: 14, fontWeight: "800" },
  credit: { color: "#059669" },
  debit: { color: "#b91c1c" },
  errorBox: { backgroundColor: "#fef2f2", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#fecaca" },
  errorText: { color: "#b91c1c", fontSize: 13 },
  noticeBox: { backgroundColor: "#ecfdf5", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#6ee7b7" },
  noticeText: { color: "#065f46", fontSize: 13, fontWeight: "600" },
});
