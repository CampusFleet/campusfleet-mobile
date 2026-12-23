/**
 * Staff payroll (web /transport-admin/salary, StaffSalaryManagementView): staff list (search, role / cycle chips,
 * select several), staff detail (edit pay, bonus, payout details, pay now, match the role rate), role rates
 * (save, apply to everyone), pay a cycle (RazorpayX batch) and payout history with payslips.
 * APIs /api/staff/salary/admin[/role-defaults|/staff-config|/disburse] and /api/staff/salary/profile.
 */
import { useMemo, useState } from "react";
import { Alert as RNAlert, Pressable, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, Check, Square } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, QueryState, Screen, Segmented, Stat } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction } from "../api";
import { Avatar } from "../components/Avatar";
import { Chips, errorText, KeyValue, SearchField, SectionHead, ToggleRow, useFlash, usePaged } from "../components/controls";
import { FormSheet } from "../components/FormSheet";
import { formatDate, formatDateTime, inr, sentence } from "../lib/format";

type Freq = "DAILY" | "WEEKLY" | "MONTHLY";
interface StaffPay {
  staffId: string;
  userId?: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  photoUrl?: string | null;
  licenseNo?: string | null;
  role: string;
  isActive: boolean;
  baseSalary: number;
  paymentFrequency: Freq;
  payoutMethod: "BANK_ACCOUNT" | "UPI";
  accountHolderName: string;
  bankName: string;
  bankIfsc: string;
  bankAccountMasked?: string;
  upiIdMasked?: string;
  isPayoutConfigured: boolean;
  activeBonusAmount: number;
  activeBonusReason?: string;
  netPayable: number;
  completedTripsMonth: number;
  totalPaidYtd: number;
  lastPayoutAt?: string;
  lastPayoutAmount?: number;
  lastPayoutStatus?: string;
}
interface RoleDefault {
  role: string;
  base_salary: number;
  payment_frequency: Freq;
  description?: string;
}
interface Payout {
  id: string;
  payout_ref: string;
  staff_id: string;
  role: string;
  cycle_period: string;
  base_amount: number;
  bonus_amount: number;
  bonus_reason?: string;
  deductions?: number;
  net_amount: number;
  payment_frequency: string;
  payout_method: string;
  recipient_masked: string;
  status: "PAID" | "PENDING" | "PROCESSING" | "FAILED";
  gateway_payout_id?: string;
  paid_at?: string;
  created_at: string;
}
interface SalaryData {
  staffList: StaffPay[];
  roleDefaults: RoleDefault[];
  recentPayouts: Payout[];
  stats: { totalMonthlyObligation?: number; totalStaffCount?: number; configuredCount?: number; disbursedThisMonth?: number };
}

const FREQ: Record<string, string> = { MONTHLY: "Monthly", WEEKLY: "Weekly", DAILY: "Daily" };
const roleLabel = (r?: string) => (r === "driver" ? "Driver" : r === "conductor" ? "Conductor" : r === "transport_manager" ? "Transport manager" : r === "transport_admin" ? "Transport admin" : sentence(r));
const payoutTone = (s: string): "green" | "amber" | "red" | "blue" => (s === "PAID" ? "green" : s === "FAILED" ? "red" : s === "PROCESSING" ? "blue" : "amber");
function destination(s: StaffPay) {
  if (s.payoutMethod === "UPI") return s.upiIdMasked || "UPI ID not set";
  if (!s.bankAccountMasked && !s.bankName) return "Bank account not set";
  return `${s.bankName || "Bank not set"}: ${s.bankAccountMasked || "account not set"}`;
}

type Tab = "ROSTER" | "RATES" | "BATCH" | "HISTORY";
type Show = (m: string, tone?: "success" | "danger" | "info" | "warning") => void;

export function SalaryScreen() {
  const q = useQuery({ queryKey: taKeys.salary, queryFn: () => api.get<SalaryData>("/api/staff/salary/admin") });
  const [tab, setTab] = useState<Tab>("ROSTER");
  const [flash, show] = useFlash();
  const { colors } = useTheme();
  return (
    <Screen onRefresh={() => q.refetch()}>
      {flash}
      <QueryState query={q}>
        {(d) => (
          <>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Stat label="Per month" value={inr(d.stats?.totalMonthlyObligation || 0)} />
              <Stat label="Paid this month" value={inr(d.stats?.disbursedThisMonth || 0)} tone="success" />
            </View>
            <Text style={[TYPE.label, { color: (d.stats?.configuredCount || 0) < (d.stats?.totalStaffCount || 0) ? colors.warning : colors.mutedForeground }]}>
              {d.stats?.configuredCount || 0} of {d.stats?.totalStaffCount || 0} staff have bank or UPI details.
            </Text>
            <Chips<Tab>
              label="Payroll sections"
              value={tab}
              onChange={setTab}
              options={[
                { value: "ROSTER", label: "Staff", count: d.staffList.length },
                { value: "RATES", label: "Role rates" },
                { value: "BATCH", label: "Pay a cycle" },
                { value: "HISTORY", label: "History", count: d.recentPayouts.length },
              ]}
            />
            {tab === "ROSTER" ? <Roster d={d} show={show} /> : null}
            {tab === "RATES" ? <Rates d={d} show={show} /> : null}
            {tab === "BATCH" ? <Batch d={d} show={show} /> : null}
            {tab === "HISTORY" ? <History d={d} /> : null}
          </>
        )}
      </QueryState>
    </Screen>
  );
}

const inv = { invalidate: [taKeys.salary] };

function Roster({ d, show }: { d: SalaryData; show: Show }) {
  const { colors } = useTheme();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("ALL");
  const [freq, setFreq] = useState("ALL");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState<StaffPay | null>(null);
  const [bulkBonus, setBulkBonus] = useState(false);
  const roles = Array.from(new Set(d.staffList.map((s) => s.role))).sort();
  const shown = useMemo(
    () =>
      d.staffList.filter(
        (s) =>
          (role === "ALL" || s.role === role) &&
          (freq === "ALL" || s.paymentFrequency === freq) &&
          (!q.trim() || `${s.fullName} ${s.employeeCode} ${s.licenseNo || ""} ${s.phone || ""}`.toLowerCase().includes(q.trim().toLowerCase()))
      ),
    [d.staffList, role, freq, q]
  );
  const paged = usePaged(shown, 30);
  const paySelected = useAction(() => api.post<{ message?: string }>("/api/staff/salary/admin/disburse", { mode: "SELECTED", staffIds: selected }), inv);
  const sync = useAction((ids: string[]) => api.put<{ message?: string }>("/api/staff/salary/admin/staff-config", { action: "SYNC_TO_BENCHMARK", staffIds: ids }), inv);
  const total = d.staffList.filter((s) => selected.includes(s.staffId)).reduce((n, s) => n + (s.netPayable || 0), 0);
  const toggle = (id: string) => setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  return (
    <>
      <SearchField value={q} onChange={setQ} placeholder="Name, employee code, licence or phone" label="Search staff" />
      <Chips label="Role" value={role} onChange={setRole} options={[{ value: "ALL", label: "All roles" }, ...roles.map((r) => ({ value: r, label: roleLabel(r), count: d.staffList.filter((s) => s.role === r).length }))]} />
      <Chips label="Pay cycle" value={freq} onChange={setFreq} options={[{ value: "ALL", label: "All cycles" }, ...(["MONTHLY", "WEEKLY", "DAILY"] as const).map((f) => ({ value: f, label: FREQ[f] }))]} />
      <Button variant={selecting ? "primary" : "secondary"} label={selecting ? `Done selecting (${selected.length})` : "Select several"} onPress={() => (setSelecting((v) => !v), selecting && setSelected([]))} />
      {selecting && selected.length > 0 ? (
        <Card>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
            {selected.length} selected · {inr(total)} to pay
          </Text>
          <Button
            label={`Pay ${selected.length} now`}
            loading={paySelected.isPending}
            onPress={() =>
              RNAlert.alert(`Pay ${selected.length} staff ${inr(total)}?`, "Sent now through RazorpayX. This cannot be undone here.", [
                { text: "Cancel", style: "cancel" },
                { text: "Pay now", style: "destructive", onPress: () => paySelected.mutate(undefined, { onSuccess: (r) => (setSelected([]), show(r?.message || "Payouts sent.")), onError: (e) => show(errorText(e, "Batch execution failed"), "danger") }) },
              ])
            }
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button style={{ flex: 1 }} variant="secondary" label="Add bonus" onPress={() => setBulkBonus(true)} />
            <Button
              style={{ flex: 1 }}
              variant="secondary"
              label="Match role rate"
              loading={sync.isPending}
              onPress={() => sync.mutate(selected, { onSuccess: (r) => (setSelected([]), show(r?.message || "Pay matched to the role rate.")), onError: (e) => show(errorText(e), "danger") })}
            />
          </View>
        </Card>
      ) : null}
      {shown.length === 0 ? (
        <Card>
          <EmptyState icon={<Banknote size={22} color={colors.mutedForeground} />} title="No staff match" description="Try another search or filter." />
        </Card>
      ) : null}
      {paged.items.map((s) => {
        const on = selected.includes(s.staffId);
        return (
          <Pressable
            key={s.staffId}
            onPress={() => (selecting ? toggle(s.staffId) : setOpen(s))}
            accessibilityRole={selecting ? "checkbox" : "button"}
            accessibilityState={selecting ? { checked: on } : undefined}
            accessibilityLabel={`${s.fullName}, ${roleLabel(s.role)}, ${inr(s.netPayable)} ${FREQ[s.paymentFrequency] || ""}`}
            style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
          >
            <Card>
              <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                {selecting ? on ? <Check size={22} color={colors.primary} /> : <Square size={22} color={colors.mutedForeground} /> : <Avatar name={s.fullName} uri={s.photoUrl} size={44} />}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                    {s.fullName}
                  </Text>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                    {roleLabel(s.role)} · {s.employeeCode || "No code"} · {FREQ[s.paymentFrequency] || s.paymentFrequency}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{inr(s.netPayable)}</Text>
                  <Badge tone={s.isPayoutConfigured ? "green" : "amber"}>{s.isPayoutConfigured ? "Payout ready" : "No payout details"}</Badge>
                </View>
              </View>
            </Card>
          </Pressable>
        );
      })}
      {paged.more}
      <StaffSheet staff={open} d={d} onClose={() => setOpen(null)} show={show} />
      <BonusSheet
        open={bulkBonus}
        title={`Bonus for ${selected.length} staff`}
        onClose={() => setBulkBonus(false)}
        onSave={async (amount, reason) => {
          const failed: string[] = [];
          for (const id of selected) {
            try {
              await api.put("/api/staff/salary/admin/staff-config", { staffId: id, bonusAmount: amount, bonusReason: reason });
            } catch {
              failed.push(id);
            }
          }
          return failed;
        }}
        onDone={(failed) => {
          setBulkBonus(false);
          if (failed.length) {
            show(`Bonus added for ${selected.length - failed.length} of ${selected.length} staff. ${failed.length} failed; try them again.`, "danger");
            setSelected(failed);
          } else {
            show(`Bonus added for ${selected.length} staff.`);
            setSelected([]);
          }
        }}
      />
    </>
  );
}

function BonusSheet({
  open,
  title,
  initial,
  onClose,
  onSave,
  onDone,
}: {
  open: boolean;
  title: string;
  initial?: { amount: number; reason?: string };
  onClose: () => void;
  onSave: (amount: number, reason: string) => Promise<string[]>;
  onDone: (failed: string[]) => void;
}) {
  const [amount, setAmount] = useState(initial?.amount ? String(initial.amount) : "");
  const [reason, setReason] = useState(initial?.reason || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const qc = useQueryClient();
  return (
    <FormSheet
      open={open}
      title={title}
      onClose={onClose}
      primaryLabel="Save bonus"
      primaryLoading={busy}
      onPrimary={async () => {
        const n = Number(amount);
        if (!Number.isFinite(n) || n < 0) return setError("Enter a bonus of ₹0 or more.");
        setError(null);
        setBusy(true);
        try {
          const failed = await onSave(n, reason.trim());
          await qc.invalidateQueries({ queryKey: taKeys.salary });
          onDone(failed);
        } catch (e) {
          setError(errorText(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Field label="Bonus (₹)" hint="Added to the next payout. 0 removes the bonus.">
        <Input value={amount} onChangeText={(t) => setAmount(t.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" />
      </Field>
      <Field label="Reason">
        <Input value={reason} onChangeText={setReason} placeholder="Festival bonus" />
      </Field>
    </FormSheet>
  );
}

function StaffSheet({ staff, d, onClose, show }: { staff: StaffPay | null; d: SalaryData; onClose: () => void; show: Show }) {
  const { colors } = useTheme();
  const [mode, setMode] = useState<"VIEW" | "PAY" | "PAYOUT" | "BONUS">("VIEW");
  const [base, setBase] = useState("");
  const [freq, setFreq] = useState<Freq>("MONTHLY");
  const [pm, setPm] = useState<"BANK_ACCOUNT" | "UPI">("BANK_ACCOUNT");
  const [holder, setHolder] = useState("");
  const [bank, setBank] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [acct, setAcct] = useState("");
  const [acct2, setAcct2] = useState("");
  const [upi, setUpi] = useState("");
  const [error, setError] = useState<string | null>(null);
  const editPay = useAction(() => api.put<any>("/api/staff/salary/admin/staff-config", { staffId: staff?.staffId, baseSalary: Number(base), paymentFrequency: freq }), inv);
  const payout = useAction(
    () =>
      api.put<{ message?: string }>("/api/staff/salary/profile", {
        staffId: staff?.staffId,
        userId: staff?.userId,
        payoutMethod: pm,
        accountHolderName: holder.trim() || staff?.fullName,
        bankName: bank.trim(),
        bankIfsc: ifsc.trim().toUpperCase(),
        bankAccount: acct.trim(),
        upiId: upi.trim().toLowerCase(),
      }),
    inv
  );
  const pay = useAction(() => api.post<{ message?: string }>("/api/staff/salary/admin/disburse", { mode: "SINGLE", staffId: staff?.staffId }), inv);
  const sync = useAction(() => api.put<{ message?: string }>("/api/staff/salary/admin/staff-config", { action: "SYNC_TO_BENCHMARK", staffIds: [staff?.staffId] }), inv);
  if (!staff) return null;
  const last = d.recentPayouts.filter((p) => p.staff_id === staff.staffId).slice(0, 5);
  const close = () => {
    setMode("VIEW");
    setError(null);
    onClose();
  };
  const savePayout = () => {
    if (pm === "BANK_ACCOUNT") {
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc.trim().toUpperCase())) return setError("Enter a valid IFSC, for example SBIN0001234.");
      if (!/^\d{6,18}$/.test(acct.trim())) return setError("Enter the account number (6 to 18 digits).");
      if (acct.trim() !== acct2.trim()) return setError("The two account numbers do not match.");
    } else if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(upi.trim())) return setError("Enter a valid UPI ID, for example name@bank.");
    setError(null);
    payout.mutate(undefined, { onSuccess: (r) => (close(), show(r?.message || `Payout details saved for ${staff.fullName}.`)), onError: (e) => setError(errorText(e)) });
  };
  return (
    <>
      <FormSheet
        open={mode !== "BONUS"}
        title={mode === "PAY" ? `Pay for ${staff.fullName}` : mode === "PAYOUT" ? "Payout details" : staff.fullName}
        onClose={close}
        primaryLabel={mode === "PAY" ? "Save pay" : mode === "PAYOUT" ? "Save payout details" : undefined}
        primaryLoading={editPay.isPending || payout.isPending}
        onPrimary={
          mode === "PAY"
            ? () => {
                const n = Number(base);
                if (!Number.isFinite(n) || n < 0) return setError("Enter the base pay in rupees.");
                editPay.mutate(undefined, { onSuccess: () => (close(), show(`Pay updated for ${staff.fullName}.`)), onError: (e) => setError(errorText(e)) });
              }
            : mode === "PAYOUT"
              ? savePayout
              : undefined
        }
      >
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {mode === "VIEW" ? (
          <>
            <View style={{ alignItems: "center", gap: 6 }}>
              <Avatar name={staff.fullName} uri={staff.photoUrl} size={72} />
              <Badge tone={staff.isActive ? "green" : "neutral"}>{staff.isActive ? "Active" : "Inactive"}</Badge>
            </View>
            <Card>
              <KeyValue
                rows={[
                  ["Role", roleLabel(staff.role)],
                  ["Employee code", staff.employeeCode || "Not set"],
                  ["Phone", staff.phone || "Not set"],
                  ["Base pay", `${inr(staff.baseSalary)} ${FREQ[staff.paymentFrequency]?.toLowerCase() || ""}`],
                  ["Bonus", staff.activeBonusAmount > 0 ? `${inr(staff.activeBonusAmount)}${staff.activeBonusReason ? ` (${staff.activeBonusReason})` : ""}` : "None"],
                  ["Net to pay", inr(staff.netPayable)],
                  ["Paid to", staff.isPayoutConfigured ? destination(staff) : "Not set"],
                  ["Trips this month", String(staff.completedTripsMonth || 0)],
                  ["Paid this year", inr(staff.totalPaidYtd || 0)],
                  ["Last payout", staff.lastPayoutAt ? `${inr(staff.lastPayoutAmount)} on ${formatDate(staff.lastPayoutAt)}` : "Never"],
                ]}
              />
            </Card>
            <Button
              label={`Pay ${inr(staff.netPayable)} now`}
              disabled={!staff.isPayoutConfigured || !(staff.netPayable > 0)}
              loading={pay.isPending}
              onPress={() =>
                RNAlert.alert(
                  `Pay ${staff.fullName} ${inr(staff.netPayable)}?`,
                  `Base ${inr(staff.baseSalary)}${staff.activeBonusAmount > 0 ? ` + bonus ${inr(staff.activeBonusAmount)}` : ""}. Paid to ${destination(staff)}. Sent now through RazorpayX. This cannot be undone here.`,
                  [
                    { text: "Cancel", style: "cancel" },
                    { text: "Pay now", style: "destructive", onPress: () => pay.mutate(undefined, { onSuccess: (r) => (close(), show(r?.message || `Salary sent to ${staff.fullName}.`)), onError: (e) => setError(errorText(e, "Disbursement failed")) }) },
                  ]
                )
              }
            />
            {!staff.isPayoutConfigured ? <Text style={[TYPE.label, { color: colors.warning }]}>Add bank or UPI details before paying.</Text> : null}
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              <Button style={{ flexGrow: 1 }} variant="secondary" label="Edit pay" onPress={() => (setBase(String(staff.baseSalary || 0)), setFreq(staff.paymentFrequency || "MONTHLY"), setMode("PAY"))} />
              <Button style={{ flexGrow: 1 }} variant="secondary" label="Bonus" onPress={() => setMode("BONUS")} />
              <Button
                style={{ flexGrow: 1 }}
                variant="secondary"
                label="Payout details"
                onPress={() => {
                  setPm(staff.payoutMethod || "BANK_ACCOUNT");
                  setHolder(staff.accountHolderName || staff.fullName);
                  setBank(staff.bankName || "");
                  setIfsc(staff.bankIfsc || "");
                  setAcct("");
                  setAcct2("");
                  setUpi("");
                  setMode("PAYOUT");
                }}
              />
              <Button
                style={{ flexGrow: 1 }}
                variant="secondary"
                label="Match role rate"
                loading={sync.isPending}
                onPress={() => sync.mutate(undefined, { onSuccess: (r) => (close(), show(r?.message || "Pay matched to the role rate.")), onError: (e) => setError(errorText(e)) })}
              />
            </View>
            {last.length ? (
              <Card>
                <SectionHead title="Recent payouts" />
                {last.map((p) => (
                  <View key={p.id} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                    <Text style={[TYPE.body, { color: colors.foreground, flex: 1 }]}>
                      {p.cycle_period} · {formatDate(p.paid_at || p.created_at)}
                    </Text>
                    <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{inr(p.net_amount)}</Text>
                    <Badge tone={payoutTone(p.status)}>{sentence(p.status)}</Badge>
                  </View>
                ))}
              </Card>
            ) : null}
          </>
        ) : null}
        {mode === "PAY" ? (
          <>
            <Field label="Base pay (₹)">
              <Input value={base} onChangeText={(t) => setBase(t.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" />
            </Field>
            <Field label="Pay cycle">
              <Segmented value={freq} onChange={setFreq} options={(["MONTHLY", "WEEKLY", "DAILY"] as const).map((f) => ({ value: f, label: FREQ[f] }))} />
            </Field>
            <Button variant="ghost" label="Back" onPress={() => setMode("VIEW")} />
          </>
        ) : null}
        {mode === "PAYOUT" ? (
          <>
            <Field label="Paid by">
              <Segmented value={pm} onChange={setPm} options={[{ value: "BANK_ACCOUNT", label: "Bank account" }, { value: "UPI", label: "UPI" }]} />
            </Field>
            <Field label="Account holder name">
              <Input value={holder} onChangeText={setHolder} />
            </Field>
            {pm === "BANK_ACCOUNT" ? (
              <>
                <Field label="Bank name">
                  <Input value={bank} onChangeText={setBank} placeholder="State Bank of India" />
                </Field>
                <Field label="IFSC">
                  <Input value={ifsc} onChangeText={(t) => setIfsc(t.toUpperCase())} autoCapitalize="characters" maxLength={11} />
                </Field>
                <Field label="Account number" hint={staff.bankAccountMasked ? `Now ${staff.bankAccountMasked}. Enter it again to change it.` : undefined}>
                  <Input value={acct} onChangeText={(t) => setAcct(t.replace(/[^0-9]/g, ""))} keyboardType="number-pad" secureTextEntry />
                </Field>
                <Field label="Account number again">
                  <Input value={acct2} onChangeText={(t) => setAcct2(t.replace(/[^0-9]/g, ""))} keyboardType="number-pad" secureTextEntry />
                </Field>
              </>
            ) : (
              <Field label="UPI ID" hint={staff.upiIdMasked ? `Now ${staff.upiIdMasked}.` : undefined}>
                <Input value={upi} onChangeText={setUpi} autoCapitalize="none" autoCorrect={false} placeholder="name@bank" />
              </Field>
            )}
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Stored encrypted. Only the last digits are shown again.</Text>
            <Button variant="ghost" label="Back" onPress={() => setMode("VIEW")} />
          </>
        ) : null}
      </FormSheet>
      <BonusSheet
        open={mode === "BONUS"}
        title={`Bonus for ${staff.fullName}`}
        initial={{ amount: staff.activeBonusAmount, reason: staff.activeBonusReason }}
        onClose={() => setMode("VIEW")}
        onSave={async (amount, reason) => {
          await api.put("/api/staff/salary/admin/staff-config", { staffId: staff.staffId, bonusAmount: amount, bonusReason: reason });
          return [];
        }}
        onDone={() => {
          close();
          show(`Bonus saved for ${staff.fullName}.`);
        }}
      />
    </>
  );
}

function Rates({ d, show }: { d: SalaryData; show: Show }) {
  return (
    <>
      {d.roleDefaults.length === 0 ? <Alert tone="info">No role rates yet.</Alert> : null}
      {d.roleDefaults.map((rd) => (
        <RateCard key={rd.role} rd={rd} count={d.staffList.filter((s) => s.role === rd.role).length} show={show} />
      ))}
    </>
  );
}

function RateCard({ rd, count, show }: { rd: RoleDefault; count: number; show: Show }) {
  const { colors } = useTheme();
  const [base, setBase] = useState(String(rd.base_salary || 0));
  const [freq, setFreq] = useState<Freq>(rd.payment_frequency || "MONTHLY");
  const [apply, setApply] = useState(true);
  const save = useAction(() => api.put<{ message?: string }>("/api/staff/salary/admin/role-defaults", { role: rd.role, baseSalary: Number(base), paymentFrequency: freq, applyToExistingStaff: apply }), inv);
  const cascade = useAction(() => api.post<{ message?: string }>("/api/staff/salary/admin/role-defaults", { role: rd.role, action: "CASCADE" }), inv);
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]}>{roleLabel(rd.role)}</Text>
        <Badge>{`${count} staff`}</Badge>
      </View>
      {rd.description ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{rd.description}</Text> : null}
      <Field label="Base salary (₹)">
        <Input value={base} onChangeText={(t) => setBase(t.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" />
      </Field>
      <Field label="Default pay cycle">
        <Segmented value={freq} onChange={setFreq} options={(["MONTHLY", "WEEKLY", "DAILY"] as const).map((f) => ({ value: f, label: FREQ[f] }))} />
      </Field>
      <ToggleRow label="Also update staff in this role" value={apply} onChange={setApply} />
      {apply && count > 0 && Number(base) !== rd.base_salary ? <Alert tone="warning">{`${count} staff move to ${inr(base)} ${FREQ[freq].toLowerCase()}.`}</Alert> : null}
      <Button
        label={apply ? `Save and update ${count} staff` : "Save rate"}
        loading={save.isPending}
        onPress={() => {
          const n = Number(base);
          if (!Number.isFinite(n) || n < 0) return show("Enter the base salary in rupees.", "danger");
          save.mutate(undefined, { onSuccess: (r) => show(r?.message || "Rate saved."), onError: (e) => show(errorText(e, "Failed to update benchmark"), "danger") });
        }}
      />
      <Button
        variant="secondary"
        label="Apply this rate to everyone in the role"
        loading={cascade.isPending}
        onPress={() =>
          RNAlert.alert(`Apply ${inr(rd.base_salary)} to every ${roleLabel(rd.role).toLowerCase()}?`, "Their own base pay is replaced by the role rate.", [
            { text: "Cancel", style: "cancel" },
            { text: "Apply", style: "destructive", onPress: () => cascade.mutate(undefined, { onSuccess: (r) => show(r?.message || "Rate applied."), onError: (e) => show(errorText(e, "Failed to cascade benchmark"), "danger") }) },
          ])
        }
      />
    </Card>
  );
}

function Batch({ d, show }: { d: SalaryData; show: Show }) {
  const { colors } = useTheme();
  const [cycle, setCycle] = useState<"ALL" | Freq>("MONTHLY");
  const [result, setResult] = useState<{ message?: string; summary?: { totalDisbursedInr?: number }; results?: { payoutRef: string; staffName: string; netAmount: number; status: string; gatewayPayoutId?: string }[] } | null>(null);
  const run = useAction(() => api.post<any>("/api/staff/salary/admin/disburse", { mode: "BATCH", frequencyFilter: cycle }), inv);
  const inCycle = d.staffList.filter((s) => cycle === "ALL" || s.paymentFrequency === cycle);
  const ready = inCycle.filter((s) => s.isPayoutConfigured && s.netPayable > 0);
  const total = ready.reduce((n, s) => n + s.netPayable, 0);
  return (
    <>
      <Chips label="Pay cycle" value={cycle} onChange={(c) => (setCycle(c), setResult(null))} options={[{ value: "ALL", label: "All cycles" }, ...(["MONTHLY", "WEEKLY", "DAILY"] as const).map((f) => ({ value: f, label: FREQ[f], count: d.staffList.filter((s) => s.paymentFrequency === f).length }))]} />
      <Card>
        <KeyValue
          rows={[
            ["Staff in this cycle", String(inCycle.length)],
            ["Ready to pay", String(ready.length)],
            ["Missing payout details", String(inCycle.filter((s) => !s.isPayoutConfigured).length)],
            ["Total to send", inr(total)],
          ]}
        />
        <Button
          size="lg"
          label={`Pay ${ready.length} staff ${inr(total)}`}
          disabled={ready.length === 0}
          loading={run.isPending}
          onPress={() =>
            RNAlert.alert(`Pay ${ready.length} staff ${inr(total)}?`, "Sent now through RazorpayX to each person's bank or UPI. This cannot be undone here.", [
              { text: "Cancel", style: "cancel" },
              { text: "Pay now", style: "destructive", onPress: () => run.mutate(undefined, { onSuccess: (r) => (setResult(r), show(r?.message || "Payouts sent.")), onError: (e) => show(errorText(e, "Batch execution failed"), "danger") }) },
            ])
          }
        />
      </Card>
      {result ? (
        <Card>
          <Alert tone="success" title={result.message || "Done"}>{`${inr(result.summary?.totalDisbursedInr ?? 0)} sent`}</Alert>
          {(result.results || []).map((r) => (
            <View key={r.payoutRef} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{r.staffName}</Text>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]} selectable>
                  {r.payoutRef}
                  {r.gatewayPayoutId ? ` · ${r.gatewayPayoutId}` : ""}
                </Text>
              </View>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{inr(r.netAmount)}</Text>
              <Badge tone={payoutTone(r.status)}>{sentence(r.status)}</Badge>
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

function History({ d }: { d: SalaryData }) {
  const { colors } = useTheme();
  const [slip, setSlip] = useState<Payout | null>(null);
  const paged = usePaged(d.recentPayouts, 30);
  const name = (id: string) => d.staffList.find((s) => s.staffId === id)?.fullName || "Staff";
  return (
    <>
      {d.recentPayouts.length === 0 ? (
        <Card>
          <EmptyState icon={<Banknote size={22} color={colors.mutedForeground} />} title="No payouts yet" description="Payouts show here after you pay staff." />
        </Card>
      ) : null}
      {paged.items.map((p) => (
        <Pressable key={p.id} onPress={() => setSlip(p)} accessibilityRole="button" accessibilityLabel={`Payslip ${name(p.staff_id)}, ${inr(p.net_amount)}, ${sentence(p.status)}`}>
          <Card>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{name(p.staff_id)}</Text>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                  {p.cycle_period} · {formatDateTime(p.paid_at || p.created_at)}
                </Text>
              </View>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{inr(p.net_amount)}</Text>
              <Badge tone={payoutTone(p.status)}>{sentence(p.status)}</Badge>
            </View>
          </Card>
        </Pressable>
      ))}
      {paged.more}
      <FormSheet open={slip != null} title="Payslip" onClose={() => setSlip(null)}>
        {slip ? (
          <Card>
            <KeyValue
              rows={[
                ["Staff", name(slip.staff_id)],
                ["Role", roleLabel(slip.role)],
                ["Period", slip.cycle_period],
                ["Base", inr(slip.base_amount)],
                ["Bonus", slip.bonus_amount ? `${inr(slip.bonus_amount)}${slip.bonus_reason ? ` (${slip.bonus_reason})` : ""}` : "None"],
                ["Deductions", inr(slip.deductions || 0)],
                ["Net paid", inr(slip.net_amount)],
                ["Paid to", slip.recipient_masked || "Not set"],
                ["Method", slip.payout_method === "UPI" ? "UPI" : "Bank account"],
                ["Status", sentence(slip.status)],
                ["Reference", slip.payout_ref],
                ["Gateway id", slip.gateway_payout_id || "Not set"],
                ["Date", formatDateTime(slip.paid_at || slip.created_at)],
              ]}
            />
          </Card>
        ) : null}
      </FormSheet>
    </>
  );
}
