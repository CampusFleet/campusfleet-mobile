import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { ReceiptIndianRupee, RefreshCw } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

interface SubmissionItem {
  id: string;
  student_name?: string | null;
  amount?: number | null;
  status?: string | null;
  transaction_id?: string | null;
  reference_no?: string | null;
  created_at?: string | null;
}

export default function ManagerPaymentsScreen() {
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [items, setItems] = useState<SubmissionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "danger" | "info"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/payments/approvals?status=PENDING");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setItems(Array.isArray(data.submissions) ? (data.submissions as SubmissionItem[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const reverify = async (submissionId: string) => {
    setBusyId(submissionId);
    setMsg(null);
    try {
      const res = await apiFetch("/api/payments/approvals", {
        method: "POST",
        body: JSON.stringify({ submissionId, action: "REVERIFY_RAZORPAY" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setMsg({ tone: "danger", text: data.error || "Could not verify payment with Razorpay." });
        return;
      }
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg({ tone: "success", text: data.message || "Payment confirmed with Razorpay." });
      void load();
    } catch (e) {
      setMsg({ tone: "danger", text: e instanceof Error ? e.message : "Network error." });
    } finally {
      setBusyId(null);
    }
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
      <Alert tone="info">
        Pending Razorpay checks ({items.length}). Payments are confirmed automatically by Razorpay; tap below to re-check a stuck transaction.
      </Alert>

      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}

      {loading && !items.length ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : !items.length ? (
        <Card>
          <EmptyState
            icon={<ReceiptIndianRupee size={26} color={colors.mutedForeground} />}
            title="No pending fee submissions"
            description="Everything is caught up right now."
          />
        </Card>
      ) : (
        items.map((sub) => {
          const txn = sub.transaction_id || sub.reference_no || "";
          const canCheck = txn.startsWith("pay_");
          return (
            <Card key={sub.id}>
              <View style={styles.topRow}>
                <Text style={[TYPE.bodyStrong, { flex: 1, fontSize: 15, color: colors.foreground }]}>
                  {sub.student_name || "Student"}
                </Text>
                <Text style={[TYPE.sectionTitle, { color: colors.success, fontVariant: ["tabular-nums"] }]}>
                  {sub.amount != null ? `₹${sub.amount}` : "Not set"}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={[TYPE.label, { color: colors.mutedForeground, flex: 1 }]}>
                  {[
                    txn ? `Ref: ${txn}` : null,
                    sub.created_at
                      ? new Date(sub.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                <Badge tone="amber">{sub.status || "Pending"}</Badge>
              </View>
              {canCheck ? (
                <Button
                  variant="secondary"
                  loading={busyId === sub.id}
                  label="Check with Razorpay"
                  icon={<RefreshCw size={15} color={colors.primary} />}
                  onPress={() => void reverify(sub.id)}
                />
              ) : null}
            </Card>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  metaRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
});
