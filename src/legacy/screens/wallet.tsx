import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert as NativeAlert, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import * as WebBrowser from "expo-web-browser";
import { CreditCard, PlusCircle } from "lucide-react-native";
import { Alert, Badge, Button, Card, Field, Input, SectionTitle } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { formatRupees, to12h } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";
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

export default function WalletScreen() {
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [plan, setPlan] = useState<PlanState | null>(null);
  const [walletData, setWalletData] = useState<WalletResponse | null>(null);
  const [topupAmount, setTopupAmount] = useState("500");
  const [loading, setLoading] = useState(false);
  const [busyMode, setBusyMode] = useState(false);
  const [payBusy, setPayBusy] = useState<string | null>(null);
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

  const startRazorpayLink = async (
    purpose: "PASS" | "PASS_TOPUP" | "RIDE_PAYMENT" | "WALLET_TOPUP",
    extra?: { amountRupees?: number }
  ) => {
    setPayBusy(purpose);
    setError(null);
    setNotice(null);
    try {
      const callbackPath = purpose === "WALLET_TOPUP" ? "/portal/wallet" : purpose === "RIDE_PAYMENT" ? "/portal" : "/portal/plan";
      const res = await apiFetch("/api/payments/razorpay/create-link", {
        method: "POST",
        body: JSON.stringify({ purpose, callbackPath, ...(extra || {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.short_url) {
        throw new Error(data.error || "Could not open Razorpay checkout.");
      }
      await WebBrowser.openBrowserAsync(String(data.short_url));
      setNotice("Checking your payment status…");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start payment.");
    } finally {
      setPayBusy(null);
    }
  };

  const handleTopup = () => {
    const rupees = Math.round(Number(topupAmount.replace(/[^\d]/g, "")));
    if (!Number.isInteger(rupees) || rupees < 50 || rupees > 5000) {
      setError("Enter a whole amount from ₹50 to ₹5,000.");
      return;
    }
    void startRazorpayLink("WALLET_TOPUP", { amountRupees: rupees });
  };

  const switchPlan = (mode: "SUBSCRIPTION" | "PER_TRIP") => {
    NativeAlert.alert(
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
  const passDue = walletData?.pass?.payNowPaise ?? walletData?.pass?.feeDuePaise ?? 0;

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
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      {loading && !walletData && !plan ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <>
          <Card>
            <Badge tone={plan?.passActive ? "green" : plan?.hasAccess ? "brand" : "neutral"}>
              Pass &amp; access
            </Badge>
            <Text style={[TYPE.pageTitle, { fontSize: 20, color: colors.foreground }]}>
              {plan?.passActive
                ? "Semester pass active"
                : plan?.mode === "PER_TRIP"
                  ? "Pay per trip"
                  : plan?.hasAccess
                    ? "Transport active"
                    : "Not activated yet"}
            </Text>
            {walletData?.pass ? (
              <Text style={[TYPE.body, { fontSize: 13, color: colors.mutedForeground, fontVariant: ["tabular-nums"] }]}>
                Pass due: {formatRupees(walletData.pass.feeDuePaise)} · From wallet: {formatRupees(walletData.pass.fromWalletPaise)} · Pay now: {formatRupees(walletData.pass.payNowPaise)}
              </Text>
            ) : null}

            {!plan?.passActive && plan?.passEnabled && passDue > 0 ? (
              <Button
                variant="primary"
                size="lg"
                block
                loading={payBusy === "PASS" || payBusy === "PASS_TOPUP"}
                icon={<CreditCard size={18} color={colors.primaryForeground} />}
                label={`Pay ${formatRupees(passDue)} with Razorpay`}
                onPress={() =>
                  void startRazorpayLink(
                    (walletData?.pass?.fromWalletPaise ?? 0) > 0 ? "PASS_TOPUP" : "PASS"
                  )
                }
              />
            ) : null}

            {plan?.passEnabled && plan?.perTripEnabled ? (
              <View style={styles.row}>
                <Button
                  variant={plan.mode === "SUBSCRIPTION" ? "primary" : "secondary"}
                  disabled={busyMode || plan.mode === "SUBSCRIPTION"}
                  label="Semester pass"
                  onPress={() => switchPlan("SUBSCRIPTION")}
                  style={{ flex: 1 }}
                />
                <Button
                  variant={plan.mode === "PER_TRIP" ? "primary" : "secondary"}
                  disabled={busyMode || plan.mode === "PER_TRIP"}
                  label="Pay per trip"
                  onPress={() => switchPlan("PER_TRIP")}
                  style={{ flex: 1 }}
                />
              </View>
            ) : null}
          </Card>

          {walletData?.pendingRide ? (
            <Card style={{ borderColor: colors.warningBorder }}>
              <Alert tone="warning" title="Payment pending for upcoming ride">
                {[
                  walletData.pendingRide.shiftName,
                  to12h(walletData.pendingRide.departureTime),
                  walletData.pendingRide.farePaise != null ? formatRupees(walletData.pendingRide.farePaise) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Alert>
              <Button
                variant="primary"
                size="lg"
                block
                loading={payBusy === "RIDE_PAYMENT"}
                icon={<CreditCard size={18} color={colors.primaryForeground} />}
                label="Pay for upcoming ride"
                onPress={() => void startRazorpayLink("RIDE_PAYMENT")}
              />
            </Card>
          ) : null}

          {w ? (
            <Card>
              <Badge tone="brand">Wallet balance</Badge>
              <Text style={[TYPE.stat, { fontSize: 32, lineHeight: 38, color: colors.foreground }]}>
                {formatRupees(w.walletBalancePaise)}
              </Text>
              {w.duesPaise > 0 ? (
                <Text style={[TYPE.labelStrong, { color: colors.danger, fontVariant: ["tabular-nums"] }]}>
                  Unpaid dues: {formatRupees(w.duesPaise)}
                </Text>
              ) : null}
              {w.ready && plan?.perTripEnabled ? (
                <View style={{ gap: 8, marginTop: 4 }}>
                  <Field label="Add money (₹50 – ₹5,000)">
                    <Input
                      value={topupAmount}
                      onChangeText={(v) => setTopupAmount(v.replace(/[^\d]/g, ""))}
                      keyboardType="number-pad"
                      placeholder="500"
                    />
                  </Field>
                  <Button
                    variant="secondary"
                    loading={payBusy === "WALLET_TOPUP"}
                    icon={<PlusCircle size={17} color={colors.primary} />}
                    label="Add money via Razorpay"
                    onPress={handleTopup}
                  />
                </View>
              ) : !w.ready ? (
                <Text style={[TYPE.body, { fontSize: 13, color: colors.mutedForeground }]}>
                  Wallet is not enabled on your campus yet.
                </Text>
              ) : null}
            </Card>
          ) : null}

          <Card>
            <SectionTitle>Recent wallet history</SectionTitle>
            {!w?.ledger?.length ? (
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No wallet transactions yet.</Text>
            ) : (
              w.ledger.slice(0, 25).map((item) => (
                <View key={item.id} style={[styles.ledgerRow, { borderTopColor: colors.border }]}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[TYPE.bodyStrong, { color: colors.foreground, textTransform: "capitalize" }]}>
                      {item.kind.replace(/_/g, " ").toLowerCase()}
                    </Text>
                    {item.note ? (
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{item.note}</Text>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      TYPE.bodyStrong,
                      {
                        color: item.amountPaise >= 0 ? colors.success : colors.danger,
                        fontVariant: ["tabular-nums"],
                      },
                    ]}
                  >
                    {item.amountPaise >= 0 ? "+" : ""}
                    {formatRupees(item.amountPaise)}
                  </Text>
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
  row: { flexDirection: "row", gap: 8, marginTop: 4 },
  ledgerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
});
