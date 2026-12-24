/**
 * /transport-manager/payments: fee payments (the web Ledger's "Needs attention" flow, GET/POST /api/payments/approvals).
 * Students pay through Razorpay only; staff can re-check a payment Razorpay received but that did not activate the pass.
 * Manual approve / reject was removed on the server.
 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import * as Haptics from "expo-haptics";
import { ReceiptIndianRupee, RefreshCw } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, QueryState, Screen, Skeleton, Stat, WithInfo } from "@/components/ui";
import { useTheme } from "@/lib/theme-context";
import { usePayments, useReverifyPayment } from "../api";
import { BadgeRow, Body, ChipTabs, Muted, StatCell, StatGrid } from "../components/kit";
import { dateTimeIst, sentence } from "../format";
import type { PaymentSubmission } from "../schemas";
import { needsAttention } from "../logic";

type Filter = "ATTENTION" | "PENDING" | "APPROVED" | "ALL";


const rupees = (n: number | null) => (n == null ? "Not set" : `₹${n.toLocaleString("en-IN")}`);

export function PaymentsScreen() {
  const q = usePayments();
  return (
    <Screen onRefresh={() => q.refetch()}>
      <QueryState query={q} skeleton={<Skeleton lines={4} height={100} />}>
        {(list) => <Payments list={list} />}
      </QueryState>
    </Screen>
  );
}

function Payments({ list }: { list: PaymentSubmission[] }) {
  const { colors } = useTheme();
  const reverify = useReverifyPayment();
  const [filter, setFilter] = useState<Filter>("ATTENTION");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const attention = list.filter(needsAttention);
  const paid = list.filter((s) => s.status === "APPROVED");
  const collected = paid.reduce((a, s) => a + (Number(s.amount) || 0), 0);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((s) => {
      if (filter === "ATTENTION" && !needsAttention(s)) return false;
      if (filter === "PENDING" && s.status === "APPROVED") return false;
      if (filter === "APPROVED" && s.status !== "APPROVED") return false;
      if (!q) return true;
      return [s.student_name, s.full_name, s.student_id_code, s.transaction_id, s.primary_route_name].some((v) => (v || "").toLowerCase().includes(q));
    });
  }, [list, filter, search]);

  const check = (s: PaymentSubmission) => {
    setBusy(s.id);
    setMsg(null);
    reverify.mutate(s.id, {
      onSuccess: (d) => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setMsg({ ok: true, text: d.message || "Razorpay confirmed the payment." });
      },
      onError: (e) => setMsg({ ok: false, text: e.message }),
      onSettled: () => setBusy(null),
    });
  };

  return (
    <>
      <WithInfo label="Fee payments" info={{ text: "If a student paid but their pass is not active, check the payment with Razorpay again." }}>
        <Body>Payments are confirmed by Razorpay.</Body>
      </WithInfo>
      <StatGrid>
        <StatCell><Stat label="Needs attention" value={attention.length} tone={attention.length ? "warning" : "default"} /></StatCell>
        <StatCell><Stat label="Paid" value={paid.length} tone="success" /></StatCell>
        <StatCell><Stat label="Collected (Razorpay)" value={rupees(collected)} /></StatCell>
      </StatGrid>
      <ChipTabs<Filter>
        label="Filter payments"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "ATTENTION", label: `Needs attention (${attention.length})` },
          { value: "PENDING", label: `Not approved (${list.length - paid.length})` },
          { value: "APPROVED", label: `Paid (${paid.length})` },
          { value: "ALL", label: `All (${list.length})` },
        ]}
      />
      <Field label="Search payments">
        <Input value={search} onChangeText={setSearch} placeholder="Student, ID, route or payment ID" autoCorrect={false} autoCapitalize="none" />
      </Field>
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      {shown.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ReceiptIndianRupee size={22} color={colors.mutedForeground} />}
            title={filter === "ATTENTION" ? "Nothing needs attention" : "No payments match"}
            description={filter === "ATTENTION" ? "Every Razorpay payment has activated its pass." : "Change the filter or search."}
          />
        </Card>
      ) : (
        shown.map((s) => {
          const txn = s.transaction_id || "";
          const canCheck = s.status !== "APPROVED" && txn.startsWith("pay_");
          return (
            <Card key={s.id}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Body strong numberOfLines={1}>{s.full_name || s.student_name || "Student"}</Body>
                  <Muted numberOfLines={1}>{[s.student_id_code, s.department, s.primary_route_name].filter(Boolean).join(" · ") || "Details not set"}</Muted>
                </View>
                <Body strong>{rupees(s.amount)}</Body>
              </View>
              <BadgeRow>
                <Badge tone={s.status === "APPROVED" ? "green" : s.status === "REJECTED" ? "red" : "amber"}>{s.status === "APPROVED" ? "Paid" : sentence(s.status)}</Badge>
                {needsAttention(s) ? <Badge tone="amber">Paid, pass not active</Badge> : null}
                {s.installment_no && s.total_installments ? <Badge>{`Instalment ${s.installment_no} of ${s.total_installments}`}</Badge> : null}
              </BadgeRow>
              <Muted>{[txn ? `Payment ID ${txn}` : "No payment ID", s.created_at ? dateTimeIst(s.created_at) : null].filter(Boolean).join(" · ")}</Muted>
              {s.reviewed_by ? <Muted>{`Checked by ${s.reviewed_by}${s.reviewed_at ? ` on ${dateTimeIst(s.reviewed_at)}` : ""}`}</Muted> : null}
              {canCheck ? (
                <Button variant="secondary" label="Check with Razorpay" icon={<RefreshCw size={16} color={colors.primary} />} loading={busy === s.id} onPress={() => check(s)} />
              ) : null}
            </Card>
          );
        })
      )}
    </>
  );
}
