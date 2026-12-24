/**
 * Money screens for students (web /portal/plan, /portal/payments, /portal/wallet).
 * Prices always come from the server (plan, quote, wallet); the app never computes a fee. Payments open a
 * Razorpay link and are confirmed by the server's sync (see ./payments.ts).
 */
import { useEffect, useState } from "react";
import { Alert as NativeAlert, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Bus, CheckCircle2, CreditCard, History, Plus, ShieldCheck, Undo2, Wallet } from "lucide-react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, QueryState, Screen, Skeleton } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { formatRupees } from "@/lib/format";
import { fareEachWayText, perTripState, zoneNoFareText } from "@/lib/zone-fare";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { InterCampusInvites } from "@/features/shared/InterCampusInvites";
import { CardHeader, InfoRows, TextArea } from "@/features/shared/ui";
import { studentKeys, usePassQuote, usePaymentHistory, usePlan, useStudentMe, useWallet, useRefreshAccess } from "./api";
import { checkTopupRupees, MAX_TOPUP_RUPEES, MIN_TOPUP_RUPEES, topupPrefillRupees, usePayments } from "./payments";
import { PendingRideCard } from "./components/PendingRideCard";
import type { Refund } from "./schemas";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const date = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : null;

function Notices({ payments }: { payments: ReturnType<typeof usePayments> }) {
  return (
    <>
      {payments.notices.map((n) => (
        <Alert key={n} tone="success">
          {n}
        </Alert>
      ))}
      {payments.error ? <Alert tone="danger">{payments.error}</Alert> : null}
    </>
  );
}

// ── Plan ─────────────────────────────────────────────────────────────────────

export function PlanScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const plan = usePlan();
  const p = plan.data;
  const quoteEnabled = Boolean(p && p.ready && p.perTripEnabled && p.passEnabled && !p.passActive);
  const quote = usePassQuote(quoteEnabled);
  const payments = usePayments();
  const refresh = useRefreshAccess();
  const qc = useQueryClient();

  const choosePerTrip = useMutation({
    mutationFn: () => api.post("/api/students/plan", { mode: "PER_TRIP" }),
    onSuccess: async () => {
      await refresh();
      router.push(to("wallet"));
    },
  });
  const buyFromWallet = useMutation({
    mutationFn: () => api.post<{ returnedPaise?: number }>("/api/students/plan/pass", { mode: "WALLET" }),
    onSuccess: async (d) => {
      await refresh();
      void qc.invalidateQueries({ queryKey: studentKeys.passQuote });
      NativeAlert.alert("Semester pass active", d.returnedPaise ? `${formatRupees(d.returnedPaise)} is back in your wallet.` : "Your semester pass is active.");
    },
  });

  return (
    <Screen onRefresh={() => Promise.all([plan.refetch(), quote.refetch(), payments.check()])}>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>See what each option costs before you pay.</Text>
      <InterCampusInvites />
      <Notices payments={payments} />
      {choosePerTrip.isError ? <Alert tone="danger">{choosePerTrip.error.message}</Alert> : null}
      {buyFromWallet.isError ? <Alert tone="danger">{buyFromWallet.error.message}</Alert> : null}
      <QueryState query={plan} skeleton={<Skeleton lines={2} height={180} />}>
        {(p) => {
          if (!p.hasStudent || !p.profileDone) {
            return (
              <Card>
                <EmptyState
                  icon={<ShieldCheck size={24} color={colors.mutedForeground} />}
                  title="Finish your details first"
                  description="Add your details, pickup stop and pass photo. Then choose how to pay."
                  action={<Button label="Add your details" onPress={() => router.push(to("onboarding"))} />}
                />
              </Card>
            );
          }
          const w = quote.data && (p.billingMode === "PER_TRIP" || quote.data.fromWalletPaise > 0) ? quote.data : null;
          const onPerTrip = p.hasAccess && p.billingMode === "PER_TRIP" && !p.passActive;
          const busy = payments.paying !== null || choosePerTrip.isPending || buyFromWallet.isPending;
          const trip = perTripState(p);
          const confirmWallet = () => {
            if (!w) return;
            const covered = w.coveredHeldPaise > 0 ? ` ${formatRupees(w.coveredHeldPaise)} kept for rides you have not taken yet comes back first, because the pass covers those rides.` : "";
            NativeAlert.alert(
              w.payNowPaise > 0 ? `Use ${formatRupees(w.fromWalletPaise)} from your wallet and pay ${formatRupees(w.payNowPaise)}?` : `Pay ${formatRupees(w.feeDuePaise)} from your wallet?`,
              `Your semester pass starts today.${covered} Rides you already took stay charged. When the pass ends you go back to pay per trip with your wallet.`,
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: w.payNowPaise > 0 ? `Pay ${formatRupees(w.payNowPaise)}` : "Buy the pass",
                  onPress: () => (w.payNowPaise > 0 ? void payments.pay("wallet", { purpose: "PASS_TOPUP", callbackPath: "/portal/plan" }) : buyFromWallet.mutate()),
                },
              ]
            );
          };
          return (
            <>
              {!p.ready ? <Alert tone="warning" title="Only the semester pass for now">Pay per trip is being set up by the transport office.</Alert> : null}
              {!p.passEnabled && trip === "CAMPUS_OFF" ? (
                <Card>
                  <EmptyState icon={<CreditCard size={24} color={colors.mutedForeground} />} title="No way to pay is offered yet" description="Contact the transport office. They decide how students pay on your campus." />
                </Card>
              ) : null}
              {p.passEnabled ? (
                <Card>
                  <CardHeader
                    icon={<ShieldCheck size={20} color={colors.primary} />}
                    title="Semester pass"
                    subtitle="One payment, ride every day of the semester"
                    action={p.passActive ? <Badge tone="green" dot>Active</Badge> : undefined}
                  />
                  <InfoRows rows={[{ label: "Zone", value: p.zoneName }, { label: "Semester fee", value: p.fee != null ? rupees(p.fee) : null, strong: true }]} />
                  {p.passActive ? (
                    <Button variant="secondary" label="See pass and receipts" onPress={() => router.push(to("payments"))} />
                  ) : p.fee == null ? (
                    <Text style={[TYPE.body, { color: colors.mutedForeground }]}>The fee for your zone is not set yet. Contact the transport office.</Text>
                  ) : w && w.feeDuePaise > 0 ? (
                    <>
                      <InfoRows
                        rows={[
                          ...(w.feeDuePaise !== Math.round(p.fee * 100) ? [{ label: "Still to pay", value: formatRupees(w.feeDuePaise) }] : []),
                          { label: "Wallet balance", value: formatRupees(w.walletBalancePaise) },
                          ...(w.coveredHeldPaise > 0 ? [{ label: "Kept for rides not taken yet", value: formatRupees(w.coveredHeldPaise) }] : []),
                        ]}
                      />
                      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                        The pass starts as soon as you pay.
                        {w.coveredHeldPaise > 0 ? " It covers the rides you booked but have not taken, so the fare kept for them comes back and counts towards the pass." : ""}
                        {w.duesPaise > 0 ? ` ${formatRupees(w.duesPaise)} for rides you took but did not pay stays due and is kept out of this.` : ""}
                      </Text>
                      {w.fromWalletPaise > 0 ? (
                        <Button
                          size="lg"
                          label={w.payNowPaise > 0 ? `Use ${formatRupees(w.fromWalletPaise)} from wallet + pay ${formatRupees(w.payNowPaise)}` : `Pay ${formatRupees(w.feeDuePaise)} from wallet`}
                          icon={<Wallet size={18} color={colors.primaryForeground} />}
                          loading={payments.paying === "wallet" || buyFromWallet.isPending}
                          disabled={busy}
                          onPress={confirmWallet}
                        />
                      ) : (
                        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Your wallet has no money to put towards the pass yet.</Text>
                      )}
                      <Button
                        size="lg"
                        variant={w.fromWalletPaise > 0 ? "secondary" : "primary"}
                        label={`Pay ${formatRupees(w.feeDuePaise)} with Razorpay`}
                        loading={payments.paying === "pass"}
                        disabled={busy}
                        onPress={() => void payments.pay("pass", { callbackPath: "/portal/plan" })}
                      />
                    </>
                  ) : (
                    <Button size="lg" label={`Pay ${rupees(p.fee)} for the semester`} loading={payments.paying === "pass"} disabled={busy} onPress={() => void payments.pay("pass", { callbackPath: "/portal/plan" })} />
                  )}
                </Card>
              ) : null}
              {p.ready && trip === "ZONE_NO_FARE" ? (
                <Card style={{ opacity: 0.85 }}>
                  <CardHeader icon={<Bus size={20} color={colors.mutedForeground} />} title="Pay per trip" subtitle="Pay for each ride from a wallet" action={<Badge>Not available</Badge>} />
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{zoneNoFareText(p.zoneName)}</Text>
                </Card>
              ) : null}
              {p.ready && trip === "CAMPUS_OFF" ? (
                <Card style={{ opacity: 0.85 }}>
                  <CardHeader icon={<Bus size={20} color={colors.mutedForeground} />} title="Pay per trip" subtitle="Pay for each ride from a wallet" action={<Badge>Not offered yet</Badge>} />
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                    Your campus's transport office has not switched on pay per trip. When they do, you can choose it here instead of the semester pass.
                  </Text>
                </Card>
              ) : null}
              {p.perTripEnabled ? (
                <Card>
                  <CardHeader
                    icon={<Bus size={20} color={colors.primary} />}
                    title="Pay per trip"
                    subtitle="Pay for each ride from your wallet"
                    action={onPerTrip ? <Badge tone="green" dot>Your plan</Badge> : undefined}
                  />
                  <InfoRows
                    rows={[
                      { label: "Your stop", value: p.stopName },
                      { label: "Fare each way", value: fareEachWayText(p.farePaise, p.zoneName), empty: "Fare not set yet", strong: true },
                    ]}
                  />
                  {["Your rides are assigned as usual.", "The fare is kept aside from your wallet and charged when you board.", "Not paid by the booking cutoff? The ride is released and nothing is charged."].map((t) => (
                    <View key={t} style={styles.tick}>
                      <CheckCircle2 size={16} color={colors.success} />
                      <Text style={[TYPE.body, styles.flex, { color: colors.mutedForeground }]}>{t}</Text>
                    </View>
                  ))}
                  {p.passActive ? (
                    <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                      {p.billingMode === "PER_TRIP"
                        ? "You have a semester pass, so your rides are free until it ends. Then you go back to pay per trip with your wallet."
                        : "You have a semester pass. You can switch to pay per trip when it ends."}
                    </Text>
                  ) : onPerTrip ? (
                    <Button size="lg" label="Open wallet" icon={<Wallet size={18} color={colors.primaryForeground} />} onPress={() => router.push(to("wallet"))} />
                  ) : (
                    <Button
                      size="lg"
                      variant={p.passEnabled ? "secondary" : "primary"}
                      label="Pay per trip"
                      loading={choosePerTrip.isPending}
                      disabled={busy || !p.ready}
                      onPress={() => choosePerTrip.mutate()}
                    />
                  )}
                </Card>
              ) : null}
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}

// ── Pass and payments ────────────────────────────────────────────────────────

const STATUS_TONE: Record<string, "green" | "red" | "amber"> = { APPROVED: "green", COMPLETED: "green", REJECTED: "red" };
const STATUS_LABEL: Record<string, string> = { APPROVED: "Approved", COMPLETED: "Paid", REJECTED: "Rejected", PENDING: "Pending" };

export function PaymentsScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const me = useStudentMe();
  const plan = usePlan();
  const history = usePaymentHistory();
  const payments = usePayments();
  const s = me.data;
  const p = plan.data;
  const fee = p?.fee ?? null;
  const paid = s?.totalFeePaid ?? 0;
  const due = fee != null ? Math.max(0, fee - paid) : null;
  const active = Boolean(p?.passActive);
  const left = s?.subscriptionExpiryDate ? Math.max(0, Math.ceil((Date.parse(s.subscriptionExpiryDate) - Date.now()) / 86_400_000)) : null;
  const expired = Boolean(s?.subscriptionExpiryDate && left === 0);

  return (
    <Screen onRefresh={() => Promise.all([me.refetch(), plan.refetch(), history.refetch(), payments.check()])}>
      <Notices payments={payments} />
      <QueryState query={plan} skeleton={<Skeleton lines={3} height={140} />}>
        {() => (
          <>
            {!active ? (
              <Alert tone="info" title="No active semester pass">
                {p?.hasAccess ? "You pay per trip from your wallet." : "Choose the semester pass or pay per trip on Plan."}
              </Alert>
            ) : null}
            <Card>
              <CardHeader
                icon={<ShieldCheck size={20} color={colors.primary} />}
                title="Semester pass"
                subtitle={s?.fullName}
                action={
                  active ? (
                    <Badge tone="green" dot>{`Active${left != null ? ` · ${left} days left` : ""}`}</Badge>
                  ) : expired ? (
                    <Badge tone="amber" dot>Expired</Badge>
                  ) : (
                    <Badge tone="red" dot>Not active</Badge>
                  )
                }
              />
              <InfoRows
                rows={[
                  { label: "Valid until", value: date(s?.subscriptionExpiryDate) },
                  { label: "Zone", value: p?.zoneName || s?.zoneCode },
                  { label: "Pickup stop", value: p?.stopName },
                ]}
              />
              {!active ? <Button variant="secondary" label="Open Plan" onPress={() => router.push(to("plan"))} /> : null}
            </Card>
            <Card>
              <CardHeader icon={<CreditCard size={20} color={colors.primary} />} title="Fees" />
              <InfoRows
                rows={[
                  { label: "Semester fee", value: fee != null ? rupees(fee) : null },
                  { label: "Paid", value: rupees(paid) },
                  { label: "Due", value: due != null ? rupees(due) : null, strong: true },
                ]}
              />
              {fee == null ? <Alert tone="warning">Your fee is not set yet. Contact the transport office.</Alert> : null}
              {due != null && due > 0 && p?.passEnabled ? (
                <Button size="lg" label={`Pay ${rupees(due)}`} loading={payments.paying === "pass"} disabled={payments.paying !== null} onPress={() => void payments.pay("pass", { callbackPath: "/portal/payments" })} />
              ) : null}
              {!active ? <Button variant="ghost" label="Change details or pickup stop" onPress={() => router.push(to("onboarding"))} /> : null}
            </Card>
          </>
        )}
      </QueryState>
      <Card>
        <CardHeader icon={<History size={20} color={colors.primary} />} title="Payment history" />
        <QueryState query={history} skeleton={<Skeleton lines={2} height={48} />}>
          {(list) =>
            list.length === 0 ? (
              <EmptyState icon={<CreditCard size={22} color={colors.mutedForeground} />} title="No payments yet" description="Payments you make show here with their receipt number." />
            ) : (
              <View style={{ gap: SPACING.sm }}>
                {list.map((h) => (
                  <View key={h.id} style={[styles.listRow, { borderBottomColor: colors.border }]}>
                    <View style={styles.flex}>
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{rupees(h.amount)}</Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                        {h.created_at ? new Date(h.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "Date not set"}
                        {h.receipt_number || h.transaction_id ? ` · ${h.receipt_number || h.transaction_id}` : ""}
                      </Text>
                    </View>
                    <Badge tone={STATUS_TONE[h.status] || "amber"}>{STATUS_LABEL[h.status] ?? h.status}</Badge>
                  </View>
                ))}
              </View>
            )
          }
        </QueryState>
      </Card>
    </Screen>
  );
}

// ── Wallet ───────────────────────────────────────────────────────────────────

const LEDGER_LABEL = (kind: string, note: string | null): string => {
  switch (kind) {
    case "TOPUP":
      return note === "Paid for a ride" ? "Paid for a ride" : "Money added";
    case "HOLD":
      return note === "Unpaid ride" ? "Kept for an unpaid ride" : "Kept for a ride";
    case "RELEASE":
      if (note === "Covered by the semester pass") return "Ride covered by the pass, money back";
      return note === "Booking removed" ? "Ride removed, money back" : "Ride cancelled, money back";
    case "PASS":
      return "Semester pass bought";
    case "ZONE_UPGRADE":
      return "Zone upgrade paid";
    case "CHARGE":
      if (note === "No-show") return "Ride charged (did not board)";
      if (note === "Cancelled after the cutoff") return "Ride charged (cancelled late)";
      if (note === "Unpaid ride") return "Unpaid ride paid";
      return "Ride charged";
    case "REFUND_HOLD":
      return "Kept for a refund request";
    case "REFUND_RELEASE":
      return "Refund request closed, money back";
    case "REFUND":
      return "Refunded to your account";
    default:
      return "Wallet change";
  }
};
const ledgerSign = (kind: string) => (kind === "TOPUP" ? "+" : ["CHARGE", "REFUND", "PASS", "ZONE_UPGRADE"].includes(kind) ? "-" : "");
const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export function WalletScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const params = useLocalSearchParams<{ amount?: string }>();
  const wallet = useWallet();
  const payments = usePayments();
  const [amount, setAmount] = useState("");
  const [amountError, setAmountError] = useState<string | null>(null);

  useEffect(() => {
    const q = Number(params.amount);
    if (params.amount && Number.isFinite(q)) setAmount(String(topupPrefillRupees(q * 100)));
  }, [params.amount]);

  const addMoney = () => {
    const c = checkTopupRupees(amount);
    if (!c.ok) return setAmountError(c.error);
    setAmountError(null);
    void payments.pay("topup", { purpose: "WALLET_TOPUP", amountRupees: c.rupees, callbackPath: "/portal/wallet" });
  };
  const check = checkTopupRupees(amount);

  return (
    <Screen onRefresh={() => Promise.all([wallet.refetch(), payments.check()])}>
      <Notices payments={payments} />
      <QueryState query={wallet} skeleton={<Skeleton lines={3} height={140} />}>
        {(d) =>
          !d.wallet.ready ? (
            <Card>
              <EmptyState icon={<Wallet size={24} color={colors.mutedForeground} />} title="The wallet is not set up yet" description="The transport office is still setting up pay per trip. Check again later." />
            </Card>
          ) : (
            <>
              {d.pendingRide ? (
                <PendingRideCard
                  ride={d.pendingRide}
                  payments={payments}
                  onAddMoney={(r) => {
                    setAmount(String(r));
                    setAmountError(null);
                  }}
                />
              ) : null}
              <Card>
                <CardHeader
                  icon={<Wallet size={20} color={colors.primary} />}
                  title="Wallet balance"
                  info={{ text: "Money for your rides. Add money with Razorpay; each ride you take is paid from this balance." }}
                />
                <Text style={[styles.big, { color: colors.foreground }]}>{formatRupees(d.wallet.walletBalancePaise)}</Text>
                {d.wallet.kept.map((k, i) => (
                  <View key={i} style={styles.tick}>
                    <Bus size={16} color={colors.mutedForeground} />
                    <Text style={[TYPE.body, styles.flex, { color: colors.mutedForeground }]}>
                      {`${formatRupees(k.amountPaise)} kept for ${k.shiftName || "a ride"}${k.departureTime ? `, ${k.date && k.date !== todayIst() ? `${date(k.date)}, ` : ""}${k.departureTime}` : ""}. Charged when you board.`}
                    </Text>
                  </View>
                ))}
                {d.wallet.duesPaise > 0 ? (
                  <View style={styles.tick}>
                    <Bus size={16} color={colors.danger} />
                    <Text style={[TYPE.bodyStrong, styles.flex, { color: colors.danger }]}>{formatRupees(d.wallet.duesPaise)} for unpaid rides. Paid first from your next top-up.</Text>
                  </View>
                ) : null}
              </Card>
              {d.pass ? (
                <Card>
                  <CardHeader icon={<ShieldCheck size={20} color={colors.primary} />} title="Switch to the semester pass" subtitle={`${formatRupees(d.pass.feeDuePaise)} for the semester, starts as soon as you pay`} />
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                    {d.pass.payNowPaise === 0
                      ? "Your wallet covers the whole pass."
                      : d.pass.fromWalletPaise > 0
                        ? `Use ${formatRupees(d.pass.fromWalletPaise)} from your wallet and pay ${formatRupees(d.pass.payNowPaise)} more.`
                        : "Pay with Razorpay, or add money to your wallet first."}{" "}
                    Rides you booked but have not taken are covered by the pass, and the fare kept for them comes back.
                  </Text>
                  <Button variant="secondary" label="See the semester pass" onPress={() => router.push(to("plan"))} />
                </Card>
              ) : null}
              <Card>
                <CardHeader icon={<Plus size={20} color={colors.primary} />} title="Add money" subtitle={`₹${MIN_TOPUP_RUPEES} to ₹${MAX_TOPUP_RUPEES.toLocaleString("en-IN")} at a time`} />
                <Field label="Amount in rupees" error={amountError}>
                  <Input
                    keyboardType="number-pad"
                    value={amount}
                    placeholder={`${MIN_TOPUP_RUPEES}–${MAX_TOPUP_RUPEES}`}
                    onChangeText={(v) => setAmount(v.replace(/[^0-9]/g, "").slice(0, 5))}
                  />
                </Field>
                <View style={styles.chips}>
                  {[100, 200, 500, 1000].map((v) => (
                    <Button key={v} variant="secondary" label={rupees(v)} onPress={() => { setAmount(String(v)); setAmountError(null); }} />
                  ))}
                </View>
                <Button size="lg" label={`Add ${check.ok ? rupees(check.rupees) : "money"}`} loading={payments.paying === "topup"} disabled={payments.paying !== null} onPress={addMoney} />
              </Card>
              <RefundCard walletBalancePaise={d.wallet.walletBalancePaise} refundablePaise={d.refunds.refundablePaise} requests={d.refunds.requests} />
              <Card>
                <CardHeader icon={<History size={20} color={colors.primary} />} title="History" />
                {d.wallet.ledger.length === 0 ? (
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No wallet activity yet.</Text>
                ) : (
                  d.wallet.ledger.map((r) => {
                    const sign = ledgerSign(r.kind);
                    return (
                      <View key={r.id} style={[styles.listRow, { borderBottomColor: colors.border }]}>
                        <View style={styles.flex}>
                          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                            {LEDGER_LABEL(r.kind, r.note)}
                          </Text>
                          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{date(r.createdAt)}</Text>
                        </View>
                        <Text style={[TYPE.bodyStrong, { color: sign === "+" ? colors.success : sign === "-" ? colors.foreground : colors.mutedForeground }]}>
                          {sign}
                          {formatRupees(r.amountPaise)}
                        </Text>
                      </View>
                    );
                  })
                )}
              </Card>
            </>
          )
        }
      </QueryState>
    </Screen>
  );
}

const REFUND_STATUS: Record<Refund["status"], { tone: "amber" | "green" | "red"; label: string }> = {
  PENDING: { tone: "amber", label: "Waiting for approval" },
  PAID: { tone: "green", label: "Refunded" },
  REJECTED: { tone: "red", label: "Not approved" },
  FAILED: { tone: "red", label: "Partly refunded" },
};

function RefundCard({ walletBalancePaise, refundablePaise, requests }: { walletBalancePaise: number; refundablePaise: number; requests: Refund[] }) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const maxRupees = Math.floor(Math.min(walletBalancePaise, refundablePaise) / 100);
  const waiting = requests.some((r) => r.status === "PENDING");
  const send = useMutation({
    mutationFn: (b: { amountRupees: number; reason?: string }) => api.post("/api/students/wallet/refund", b),
    onSuccess: () => {
      setAmount("");
      setReason("");
      setSent(true);
      void qc.invalidateQueries({ queryKey: studentKeys.wallet });
    },
    onError: (e) => setError(e.message),
  });
  if (maxRupees < 1 && requests.length === 0) return null;
  const submit = () => {
    const n = Number(amount);
    if (!Number.isInteger(n) || n < 1) return setError("Enter a whole amount in rupees.");
    if (n > maxRupees) return setError(`You can get back at most ${rupees(maxRupees)}.`);
    setError(null);
    NativeAlert.alert(`Ask for ${rupees(n)} back?`, "The amount is kept aside until the transport office decides. Approved money goes back to the account you paid from in 5–7 working days.", [
      { text: "Cancel", style: "cancel" },
      { text: "Send request", onPress: () => send.mutate({ amountRupees: n, reason: reason.trim() || undefined }) },
    ]);
  };
  return (
    <Card>
      <CardHeader
        icon={<Undo2 size={20} color={colors.primary} />}
        title="Get money back"
        subtitle="Back to the account you paid from, after approval"
        info={{ text: "The transport office checks each request. Approved money goes back to the account you paid from in 5–7 working days." }}
      />
      {sent ? <Alert tone="success">Refund request sent.</Alert> : null}
      {waiting ? (
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>You have a request waiting. You can send another once it is decided.</Text>
      ) : maxRupees < 1 ? (
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Nothing to get back right now.</Text>
      ) : (
        <>
          <Field label="Amount in rupees" hint={`Up to ${rupees(maxRupees)}`} error={error}>
            <Input keyboardType="number-pad" value={amount} placeholder={`1–${maxRupees}`} onChangeText={(v) => setAmount(v.replace(/[^0-9]/g, "").slice(0, 6))} />
          </Field>
          <Field label="Reason (optional)">
            <TextArea value={reason} onChangeText={setReason} maxLength={300} placeholder="For example: leaving the hostel bus" />
          </Field>
          <Button variant="secondary" label="Ask for a refund" loading={send.isPending} onPress={submit} />
        </>
      )}
      {requests.map((r) => (
        <View key={r.id} style={[styles.listRow, { borderBottomColor: colors.border }]}>
          <View style={styles.flex}>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{formatRupees(r.amountPaise)}</Text>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
              Asked {date(r.createdAt)}
              {r.decidedAt ? ` · decided ${date(r.decidedAt)}` : ""}
            </Text>
            {r.decisionNote ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{r.decisionNote}</Text> : null}
          </View>
          <Badge tone={REFUND_STATUS[r.status].tone} dot>
            {REFUND_STATUS[r.status].label}
          </Badge>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tick: { flexDirection: "row", gap: SPACING.sm, alignItems: "flex-start" },
  listRow: { flexDirection: "row", alignItems: "center", gap: SPACING.md, paddingVertical: SPACING.sm, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 48 },
  big: { fontSize: 36, fontWeight: "800", lineHeight: 42, fontVariant: ["tabular-nums"] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
});
