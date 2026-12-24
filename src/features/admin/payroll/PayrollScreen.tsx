/**
 * Staff payroll (web: /admin/salary, components/transport-admin/StaffSalaryManagementView.tsx and salary/*).
 * Sections: Staff (pay, bonus, payout details, pay one or a selection), Role rates, Pay a cycle, History.
 * Money actions confirm first and say exactly what will happen; transfers go through RazorpayX on the server.
 */
import { useMemo, useState } from "react";
import { Alert as RNAlert, Pressable, StyleSheet, Text, View } from "react-native";
import { Banknote, CheckCircle2, CircleAlert, History, Users, Zap } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, QueryState, Screen, Segmented, Skeleton, Stat, type Tone, WithInfo } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import {
  useCascadeRoleRate,
  useDisburse,
  usePayroll,
  useSaveBonus,
  useSavePayoutDetails,
  useSaveRoleRate,
  useSaveStaffPay,
  useSyncToRoleRate,
} from "../api";
import type { DisburseResult, Payout, Payroll, PayrollStaff, RoleDefault } from "../schemas";
import { Chips, InfoLine, Muted, SearchInput, Sheet, StatCell, StatGrid, ToggleRow, errorText, formatDateTime, inr, useNotice } from "../shared/ui";
import { freqLabel, payRoleLabel, payoutDestination } from "./format";

const PAYOUT_TONE: Record<string, Tone> = { PAID: "green", PENDING: "amber", PROCESSING: "blue", FAILED: "red" };

type Section = "ROSTER" | "RATES" | "CYCLE" | "HISTORY";

export function PayrollScreen() {
  const query = usePayroll();
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryState query={query} skeleton={<Skeleton lines={5} />}>
        {(data) => <PayrollView data={data} />}
      </QueryState>
    </Screen>
  );
}

function PayrollView({ data }: { data: Payroll }) {
  const { colors } = useTheme();
  const notice = useNotice(8000);
  const [section, setSection] = useState<Section>("ROSTER");
  const stats = data.stats;
  const total = Number(stats.totalStaffCount) || data.staffList.length;
  const configured = Number(stats.configuredCount) || data.staffList.filter((s) => s.isPayoutConfigured).length;
  const readiness = Math.round((configured / (total || 1)) * 100);

  return (
    <>
      <View style={{ gap: SPACING.xs }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>Staff pay</Text>
        <Muted>Salaries, bonuses and RazorpayX payouts for staff.</Muted>
      </View>
      {notice.node}
      <StatGrid>
        <StatCell>
          <Stat label="Monthly pay total" value={inr(stats.totalMonthlyObligation ?? 0)} />
        </StatCell>
        <StatCell>
          <Stat label="Staff" value={total} />
        </StatCell>
        <StatCell>
          <Stat label={`Ready to pay (${configured} of ${total})`} value={`${readiness}%`} tone={readiness === 100 ? "success" : "warning"} />
        </StatCell>
        <StatCell>
          <Stat label={`Paid this month (${data.recentPayouts.length})`} value={inr(stats.disbursedThisMonth ?? 0)} />
        </StatCell>
      </StatGrid>
      <WithInfo label="Ready to pay" info={{ text: "Ready to pay means the person's bank or UPI details are on file." }}>
        <Muted>
          {stats.driverCount ?? 0} drivers · {stats.conductorCount ?? 0} conductors · {stats.managerCount ?? 0} managers
        </Muted>
      </WithInfo>
      <Segmented
        value={section}
        onChange={setSection}
        options={[
          { value: "ROSTER", label: "Staff" },
          { value: "RATES", label: "Rates" },
          { value: "CYCLE", label: "Pay cycle" },
          { value: "HISTORY", label: "History" },
        ]}
      />
      {section === "ROSTER" ? <Roster data={data} notify={notice.show} /> : null}
      {section === "RATES" ? <RoleRates data={data} notify={notice.show} /> : null}
      {section === "CYCLE" ? <PayCycle data={data} notify={notice.show} /> : null}
      {section === "HISTORY" ? <Ledger data={data} /> : null}
    </>
  );
}

type Notify = (tone: "success" | "danger" | "info" | "warning", text: string) => void;

function Roster({ data, notify }: { data: Payroll; notify: Notify }) {
  const { colors } = useTheme();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("ALL");
  const [freq, setFreq] = useState("ALL");
  const [selected, setSelected] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [bulkBonus, setBulkBonus] = useState(false);
  const disburse = useDisburse();
  const sync = useSyncToRoleRate();
  const rates = useMemo(() => new Map(data.roleDefaults.map((r) => [r.role.toLowerCase(), r])), [data.roleDefaults]);
  const roles = useMemo(() => Array.from(new Set(data.staffList.map((s) => s.role.toLowerCase()))).sort(), [data.staffList]);
  const outOfSync = data.staffList.filter((s) => {
    const rd = rates.get(s.role.toLowerCase());
    return rd && s.baseSalary !== rd.base_salary;
  });
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.staffList.filter((x) => {
      if (role !== "ALL" && x.role.toLowerCase() !== role) return false;
      if (freq !== "ALL" && x.paymentFrequency !== freq) return false;
      if (!s) return true;
      return [x.fullName, x.employeeCode, x.licenseNo].some((v) => (v ?? "").toLowerCase().includes(s)) || Boolean(x.phone && x.phone.includes(q.trim()));
    });
  }, [data.staffList, q, role, freq]);
  const selectedRows = data.staffList.filter((s) => selected.includes(s.staffId));
  const selectedTotal = selectedRows.reduce((a, s) => a + s.netPayable, 0);
  const open = data.staffList.find((s) => s.staffId === openId) ?? null;
  const toggle = (id: string) => setSelected((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const confirmSync = (ids: string[]) =>
    RNAlert.alert(ids.length === 1 ? "Match role pay rate?" : `Match role pay rate for ${ids.length} staff?`, "Their base salary is changed to the current rate for their role.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Change pay",
        onPress: () =>
          sync.mutate(ids, {
            onSuccess: (res) => {
              setSelected([]);
              notify("success", res?.message || "Pay matched to the role rate.");
            },
            onError: (e) => notify("danger", errorText(e)),
          }),
      },
    ]);

  const paySelected = () =>
    RNAlert.alert(
      `Pay ${selected.length} staff ${inr(selectedTotal)}?`,
      "Salary is sent now through RazorpayX to each person's bank account or UPI ID. This cannot be undone here.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: `Pay ${selected.length} staff`,
          onPress: () =>
            disburse.mutate(
              { mode: "SELECTED", staffIds: selected },
              {
                onSuccess: (res) => {
                  setSelected([]);
                  notify("success", res.message || "Payouts sent.");
                },
                onError: (e) => notify("danger", errorText(e, "Payout failed.")),
              }
            ),
        },
      ]
    );

  return (
    <>
      {outOfSync.length > 0 ? (
        <Alert tone="warning" title={`${outOfSync.length} staff on a different rate than their role`}>
          Their base salary differs from the role pay rate. Match it from their pay details, or all at once.
        </Alert>
      ) : null}
      {outOfSync.length > 0 ? <Button variant="secondary" label={`Match role rate for all ${outOfSync.length}`} loading={sync.isPending} onPress={() => confirmSync(outOfSync.map((s) => s.staffId))} /> : null}

      <SearchInput value={q} onChangeText={setQ} placeholder="Search name, staff code, licence or phone" />
      <Chips
        label="Filter by role"
        value={role}
        onChange={setRole}
        options={[{ value: "ALL", label: "All roles" }, ...roles.map((r) => ({ value: r, label: payRoleLabel(r) }))]}
      />
      <Chips
        label="Filter by pay cycle"
        value={freq}
        onChange={setFreq}
        options={[
          { value: "ALL", label: "All cycles" },
          { value: "MONTHLY", label: "Monthly" },
          { value: "WEEKLY", label: "Weekly" },
          { value: "DAILY", label: "Daily" },
        ]}
      />

      {selected.length > 0 ? (
        <Card style={{ borderColor: colors.primary }}>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
            {selected.length} selected · {inr(selectedTotal)}
          </Text>
          <Button label={`Pay ${selected.length} staff`} loading={disburse.isPending} icon={<Banknote size={16} color={colors.primaryForeground} />} onPress={paySelected} />
          <View style={{ flexDirection: "row", gap: SPACING.sm }}>
            <Button variant="secondary" label="Add bonus" style={{ flex: 1 }} onPress={() => setBulkBonus(true)} />
            <Button variant="secondary" label="Match role rate" style={{ flex: 1 }} onPress={() => confirmSync(selected)} />
          </View>
          <Button variant="ghost" label="Clear selection" onPress={() => setSelected([])} />
        </Card>
      ) : null}

      {filtered.length === 0 ? (
        <Card>
          <EmptyState icon={<Users size={24} color={colors.mutedForeground} />} title="No staff match" description="Try another name, role or pay cycle." />
        </Card>
      ) : (
        <>
          <Button
            variant="ghost"
            label={selected.length === filtered.length ? "Clear selection" : `Select all ${filtered.length}`}
            onPress={() => setSelected(selected.length === filtered.length ? [] : filtered.map((s) => s.staffId))}
          />
          {filtered.map((s) => (
            <StaffRow key={s.staffId} staff={s} selected={selected.includes(s.staffId)} onToggle={() => toggle(s.staffId)} onOpen={() => setOpenId(s.staffId)} outOfSync={outOfSync.includes(s)} />
          ))}
        </>
      )}

      {open ? <StaffSheet staff={open} rate={rates.get(open.role.toLowerCase())} onClose={() => setOpenId(null)} notify={notify} payouts={data.recentPayouts.filter((p) => p.staff_id === open.staffId)} /> : null}
      {bulkBonus ? (
        <BonusSheet
          title={`Bonus for ${selected.length} staff`}
          staffIds={selected}
          onClose={() => setBulkBonus(false)}
          onDone={(text) => {
            setBulkBonus(false);
            setSelected([]);
            notify("success", text);
          }}
          onPartial={(failed, text) => {
            setSelected(failed);
            notify("danger", text);
          }}
        />
      ) : null}
    </>
  );
}

function StaffRow({ staff, selected, onToggle, onOpen, outOfSync }: { staff: PayrollStaff; selected: boolean; onToggle: () => void; onOpen: () => void; outOfSync: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.staffRow, { borderColor: selected ? colors.primary : colors.border, backgroundColor: colors.card }]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={`Select ${staff.fullName}`}
        onPress={onToggle}
        style={styles.check}
        hitSlop={6}
      >
        <View style={[styles.box, { borderColor: selected ? colors.primary : colors.input, backgroundColor: selected ? colors.primary : "transparent" }]}>
          {selected ? <CheckCircle2 size={14} color={colors.primaryForeground} /> : null}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${staff.fullName}, ${payRoleLabel(staff.role)}, net ${inr(staff.netPayable)}${staff.isPayoutConfigured ? "" : ", payout details missing"}`}
        accessibilityHint="Opens pay details"
        onPress={onOpen}
        style={({ pressed }) => [{ flex: 1, minWidth: 0, gap: 4, paddingVertical: SPACING.md, paddingRight: SPACING.md, opacity: pressed ? 0.75 : 1 }]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACING.sm }}>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground, flexShrink: 1 }]} numberOfLines={1}>
            {staff.fullName}
          </Text>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground, fontVariant: ["tabular-nums"] }]}>{inr(staff.netPayable)}</Text>
        </View>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
          {payRoleLabel(staff.role)} · {freqLabel(staff.paymentFrequency)}
          {staff.employeeCode ? ` · ${staff.employeeCode}` : ""}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {staff.isPayoutConfigured ? <Badge tone="green">Payout ready</Badge> : <Badge tone="amber">Payout details missing</Badge>}
          {staff.activeBonusAmount > 0 ? <Badge tone="blue">Bonus {inr(staff.activeBonusAmount)}</Badge> : null}
          {outOfSync ? <Badge tone="amber">Not on role rate</Badge> : null}
        </View>
      </Pressable>
    </View>
  );
}

function StaffSheet({ staff, rate, onClose, notify, payouts }: { staff: PayrollStaff; rate?: RoleDefault; onClose: () => void; notify: Notify; payouts: Payout[] }) {
  const { colors } = useTheme();
  const [mode, setMode] = useState<"detail" | "pay" | "bonus" | "payout" | "slip">("detail");
  const [slip, setSlip] = useState<Payout | null>(null);
  const disburse = useDisburse();
  const sync = useSyncToRoleRate();
  const outOfSync = Boolean(rate && rate.base_salary !== staff.baseSalary);

  const payNow = () =>
    RNAlert.alert(
      `Pay ${staff.fullName} ${inr(staff.netPayable)}?`,
      [
        `Role: ${payRoleLabel(staff.role)}`,
        `Base pay: ${inr(staff.baseSalary)}`,
        staff.activeBonusAmount > 0 ? `Bonus: +${inr(staff.activeBonusAmount)}` : null,
        `Net transfer: ${inr(staff.netPayable)}`,
        `Paid to: ${staff.isPayoutConfigured ? payoutDestination(staff) : "Not set"}`,
        "",
        "Sent now through RazorpayX. This cannot be undone here.",
      ]
        .filter((l) => l !== null)
        .join("\n"),
      [
        { text: "Cancel", style: "cancel" },
        {
          text: `Pay ${inr(staff.netPayable)}`,
          onPress: () =>
            disburse.mutate(
              { mode: "SINGLE", staffId: staff.staffId },
              { onSuccess: (res) => notify("success", res.message || `Salary sent to ${staff.fullName}.`), onError: (e) => notify("danger", errorText(e, "Payout failed.")) }
            ),
        },
      ]
    );

  const back = () => setMode("detail");
  const done = (t: string) => {
    setMode("detail");
    notify("success", t);
  };
  // Sub-sheets open on top of this one (nested modals present reliably on iOS; swapping them does not).
  const sub =
    mode === "pay" ? (
      <EditPaySheet staff={staff} onClose={back} onDone={done} />
    ) : mode === "bonus" ? (
      <BonusSheet
        title={`Bonus: ${staff.fullName}`}
        staffIds={[staff.staffId]}
        initialAmount={staff.activeBonusAmount}
        initialReason={staff.activeBonusReason ?? ""}
        onClose={back}
        onDone={done}
        onPartial={(_, t) => notify("danger", t)}
      />
    ) : mode === "payout" ? (
      <PayoutDetailsSheet staff={staff} onClose={back} onDone={done} />
    ) : mode === "slip" ? (
      <PayslipSheet staff={staff} tx={slip} onClose={back} />
    ) : null;

  return (
    <Sheet open onClose={onClose} title="Pay details" subtitle={`${staff.fullName} · ${payRoleLabel(staff.role)}`}>
      <Card>
        <InfoLine label="Staff code" value={staff.employeeCode || "Not set"} />
        <InfoLine label="Phone" value={staff.phone || "Not set"} />
        {staff.licenseNo ? <InfoLine label="Driving licence" value={staff.licenseNo} /> : null}
        <InfoLine label="Trips this month" value={String(staff.completedTripsMonth ?? 0)} />
        <InfoLine label="Paid this year" value={inr(staff.totalPaidYtd ?? 0)} />
        <InfoLine label="Last payout" value={staff.lastPayoutAt ? `${inr(staff.lastPayoutAmount)} · ${formatDateTime(staff.lastPayoutAt)}` : "None yet"} />
      </Card>
      <Card>
        <InfoLine label={`Base pay (${freqLabel(staff.paymentFrequency)})`} value={inr(staff.baseSalary)} />
        <InfoLine label="Bonus" value={staff.activeBonusAmount > 0 ? `+${inr(staff.activeBonusAmount)}` : "None"} />
        {staff.activeBonusReason ? <Muted>Reason: {staff.activeBonusReason}</Muted> : null}
        <InfoLine label="Net payable" value={inr(staff.netPayable)} />
        {rate ? <InfoLine label="Role rate" value={`${inr(rate.base_salary)} · ${freqLabel(rate.payment_frequency)}`} /> : null}
        <Muted>Deductions (PF, TDS) are not recorded here.</Muted>
      </Card>
      <Card>
        <InfoLine label="Paid by" value={staff.payoutMethod === "UPI" ? "UPI" : "Bank transfer"} />
        <InfoLine label="Paid to" value={payoutDestination(staff, true)} />
        <InfoLine label="Account holder" value={staff.accountHolderName || "Not set"} />
        {staff.isPayoutConfigured ? <Badge tone="green">Payout ready</Badge> : <Badge tone="amber">Payout details missing</Badge>}
      </Card>
      <Button label={`Pay now ${inr(staff.netPayable)}`} loading={disburse.isPending} disabled={!staff.isPayoutConfigured} icon={<Banknote size={16} color={colors.primaryForeground} />} onPress={payNow} />
      {!staff.isPayoutConfigured ? <Muted>Add bank or UPI details before paying.</Muted> : null}
      <View style={{ flexDirection: "row", gap: SPACING.sm }}>
        <Button variant="secondary" label="Edit pay" style={{ flex: 1 }} onPress={() => setMode("pay")} />
        <Button variant="secondary" label="Bonus" style={{ flex: 1 }} onPress={() => setMode("bonus")} />
      </View>
      <Button variant="secondary" label={staff.isPayoutConfigured ? "Change bank or UPI" : "Add bank or UPI"} onPress={() => setMode("payout")} />
      {outOfSync && rate ? (
        <Button
          variant="secondary"
          label={`Match role rate (${inr(rate.base_salary)})`}
          loading={sync.isPending}
          onPress={() =>
            sync.mutate([staff.staffId], { onSuccess: (r) => notify("success", r?.message || "Pay matched to the role rate."), onError: (e) => notify("danger", errorText(e)) })
          }
        />
      ) : null}
      <Button
        variant="ghost"
        label="Payslip (current pay)"
        onPress={() => {
          setSlip(null);
          setMode("slip");
        }}
      />
      {payouts.length > 0 ? (
        <View style={{ gap: SPACING.sm }}>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Recent payouts</Text>
          {payouts.map((p) => (
            <PayoutRow
              key={p.id}
              payout={p}
              name={staff.fullName}
              onPress={() => {
                setSlip(p);
                setMode("slip");
              }}
            />
          ))}
        </View>
      ) : null}
      {sub}
    </Sheet>
  );
}

function EditPaySheet({ staff, onClose, onDone }: { staff: PayrollStaff; onClose: () => void; onDone: (t: string) => void }) {
  const save = useSaveStaffPay();
  const [base, setBase] = useState(String(staff.baseSalary || ""));
  const [freq, setFreq] = useState(staff.paymentFrequency || "MONTHLY");
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    setError(null);
    const n = Number(base);
    if (!(n > 0)) return setError("Base salary must be a positive number.");
    save.mutate({ staffId: staff.staffId, baseSalary: n, paymentFrequency: freq }, { onSuccess: () => onDone(`Pay updated for ${staff.fullName}.`), onError: (e) => setError(errorText(e)) });
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Edit pay: ${staff.fullName}`}
      footer={
        <>
          <Button variant="secondary" label="Back" style={{ flex: 1 }} onPress={onClose} />
          <Button label="Save pay" style={{ flex: 1 }} loading={save.isPending} onPress={submit} />
        </>
      }
    >
      <Field label="Base salary (₹)">
        <Input value={base} onChangeText={(v) => setBase(v.replace(/[^0-9]/g, ""))} keyboardType="number-pad" accessibilityLabel="Base salary in rupees" />
      </Field>
      <Field label="Pay cycle">
        <Segmented value={freq} onChange={setFreq} options={[{ value: "MONTHLY", label: "Monthly" }, { value: "WEEKLY", label: "Weekly" }, { value: "DAILY", label: "Daily" }]} />
      </Field>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Sheet>
  );
}

function BonusSheet({
  title,
  staffIds,
  initialAmount = 0,
  initialReason = "",
  onClose,
  onDone,
  onPartial,
}: {
  title: string;
  staffIds: string[];
  initialAmount?: number;
  initialReason?: string;
  onClose: () => void;
  onDone: (t: string) => void;
  onPartial: (failed: string[], t: string) => void;
}) {
  const save = useSaveBonus();
  const [amount, setAmount] = useState(initialAmount ? String(initialAmount) : "");
  const [reason, setReason] = useState(initialReason);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setError(null);
    const n = Number(amount);
    if (!(n >= 0) || amount === "") return setError("Enter the bonus amount (0 removes the bonus).");
    setBusy(true);
    const failed: string[] = [];
    let lastError = "";
    for (const id of staffIds) {
      try {
        await save.mutateAsync({ staffId: id, bonusAmount: n, bonusReason: reason.trim() });
      } catch (e) {
        failed.push(id);
        lastError = errorText(e);
      }
    }
    setBusy(false);
    if (failed.length === 0) return onDone(staffIds.length === 1 ? `Bonus of ${inr(n)} saved.` : `Bonus of ${inr(n)} added for ${staffIds.length} staff.`);
    if (staffIds.length === 1) return setError(lastError);
    onPartial(failed, `Bonus added for ${staffIds.length - failed.length} of ${staffIds.length} staff. ${failed.length} failed; try them again.`);
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" label="Back" style={{ flex: 1 }} onPress={onClose} />
          <Button label="Save bonus" style={{ flex: 1 }} loading={busy} onPress={submit} />
        </>
      }
    >
      <Field label="Bonus amount (₹)">
        <Input value={amount} onChangeText={(v) => setAmount(v.replace(/[^0-9]/g, ""))} keyboardType="number-pad" accessibilityLabel="Bonus amount in rupees" />
      </Field>
      <Field label="Reason">
        <Input value={reason} onChangeText={setReason} placeholder="Festival bonus, extra trips" accessibilityLabel="Bonus reason" />
      </Field>
      <Muted>The bonus is added to the next payout.</Muted>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Sheet>
  );
}

function PayoutDetailsSheet({ staff, onClose, onDone }: { staff: PayrollStaff; onClose: () => void; onDone: (t: string) => void }) {
  const save = useSavePayoutDetails();
  const [method, setMethod] = useState<"BANK_ACCOUNT" | "UPI">(staff.payoutMethod === "UPI" ? "UPI" : "BANK_ACCOUNT");
  const [holder, setHolder] = useState(staff.accountHolderName || staff.fullName);
  const [bank, setBank] = useState(staff.bankName || "");
  const [ifsc, setIfsc] = useState(staff.bankIfsc || "");
  const [acct, setAcct] = useState("");
  const [acct2, setAcct2] = useState("");
  const [upi, setUpi] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    setError(null);
    if (method === "BANK_ACCOUNT") {
      const clean = acct.replace(/\s+/g, "");
      if (!bank.trim()) return setError("Enter the bank name.");
      if (clean.length < 8) return setError("Enter a bank account number with at least 8 digits.");
      if (clean !== acct2.replace(/\s+/g, "")) return setError("The two account numbers do not match.");
      if (ifsc.trim().length !== 11) return setError("Enter an 11-character IFSC code, for example SBIN0000726.");
    } else if (!upi.includes("@")) {
      return setError("Enter a UPI ID, for example driver@oksbi.");
    }
    save.mutate(
      {
        staffId: staff.staffId,
        userId: staff.userId,
        payoutMethod: method,
        accountHolderName: holder.trim() || staff.fullName,
        bankName: bank.trim(),
        bankIfsc: ifsc.trim().toUpperCase(),
        bankAccount: acct.replace(/\s+/g, ""),
        upiId: upi.trim().toLowerCase(),
      },
      { onSuccess: (r) => onDone(r?.message || `Payout details saved for ${staff.fullName}.`), onError: (e) => setError(errorText(e, "Could not save the payout details.")) }
    );
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Payout details"
      subtitle={staff.fullName}
      footer={
        <>
          <Button variant="secondary" label="Back" style={{ flex: 1 }} onPress={onClose} />
          <Button label="Save details" style={{ flex: 1 }} loading={save.isPending} onPress={submit} />
        </>
      }
    >
      <Segmented value={method} onChange={setMethod} options={[{ value: "BANK_ACCOUNT", label: "Bank account" }, { value: "UPI", label: "UPI" }]} />
      <Field label="Account holder name" hint="Must match the bank's records or the transfer is rejected.">
        <Input value={holder} onChangeText={setHolder} accessibilityLabel="Account holder name" />
      </Field>
      {method === "BANK_ACCOUNT" ? (
        <>
          <Field label="Bank name">
            <Input value={bank} onChangeText={setBank} placeholder="State Bank of India" accessibilityLabel="Bank name" />
          </Field>
          <Field label="IFSC code">
            <Input value={ifsc} onChangeText={(v) => setIfsc(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} maxLength={11} placeholder="SBIN0000726" accessibilityLabel="IFSC code" />
          </Field>
          <Field label="Account number" hint={staff.bankAccountMasked ? `On file: ${staff.bankAccountMasked}. Enter the full number to change it.` : undefined}>
            <Input value={acct} onChangeText={setAcct} keyboardType="number-pad" secureTextEntry autoComplete="off" accessibilityLabel="Account number" />
          </Field>
          <Field label="Confirm account number">
            <Input value={acct2} onChangeText={setAcct2} keyboardType="number-pad" secureTextEntry autoComplete="off" accessibilityLabel="Confirm account number" />
          </Field>
        </>
      ) : (
        <Field label="UPI ID" hint={staff.upiIdMasked ? `On file: ${staff.upiIdMasked}` : undefined}>
          <Input value={upi} onChangeText={setUpi} autoCapitalize="none" autoCorrect={false} placeholder="name@oksbi" accessibilityLabel="UPI ID" />
        </Field>
      )}
      <Muted>Bank details are encrypted on the server and only shown masked.</Muted>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Sheet>
  );
}

function PayslipSheet({ staff, tx, onClose }: { staff: PayrollStaff; tx: Payout | null; onClose: () => void }) {
  const base = tx ? tx.base_amount : staff.baseSalary;
  const bonus = tx ? tx.bonus_amount : staff.activeBonusAmount;
  const net = tx ? tx.net_amount : staff.netPayable;
  return (
    <Sheet open onClose={onClose} title="Payslip" subtitle={`Salary advice${tx?.cycle_period ? ` · ${tx.cycle_period}` : " · current pay"}`}>
      <Card>
        <InfoLine label="Name" value={staff.fullName} />
        <InfoLine label="Role" value={payRoleLabel(staff.role)} />
        <InfoLine label="Staff code" value={staff.employeeCode || "Not set"} />
        <InfoLine label="Pay cycle" value={freqLabel(staff.paymentFrequency)} />
      </Card>
      <Card>
        <InfoLine label="Base pay" value={inr(base ?? 0)} />
        <InfoLine label="Bonus" value={inr(bonus ?? 0)} />
        <InfoLine label="Deductions" value="Not recorded" />
        <InfoLine label="Net pay" value={inr(net ?? 0)} />
      </Card>
      <Card>
        <InfoLine label="Paid to" value={tx?.recipient_masked || payoutDestination(staff)} />
        {tx ? <InfoLine label="Status" value={<Badge tone={PAYOUT_TONE[tx.status] ?? "neutral"}>{tx.status}</Badge>} /> : <Muted>Not paid yet. This shows the next payout.</Muted>}
        {tx?.payout_ref ? <InfoLine label="Reference" value={tx.payout_ref} mono /> : null}
        {tx ? <InfoLine label="Date" value={formatDateTime(tx.paid_at || tx.created_at)} /> : null}
      </Card>
    </Sheet>
  );
}

function RoleRates({ data, notify }: { data: Payroll; notify: Notify }) {
  const { colors } = useTheme();
  const [editing, setEditing] = useState<RoleDefault | null>(null);
  const cascade = useCascadeRoleRate();
  if (data.roleDefaults.length === 0)
    return (
      <Card>
        <EmptyState icon={<Banknote size={24} color={colors.mutedForeground} />} title="No role rates set up" description="Role pay rates appear here once they are added." />
      </Card>
    );
  return (
    <>
      <Muted>The default pay for each role. New staff start on their role rate.</Muted>
      {data.roleDefaults.map((rd) => {
        const inRole = data.staffList.filter((s) => s.role.toLowerCase() === rd.role.toLowerCase());
        const off = inRole.filter((s) => s.baseSalary !== rd.base_salary);
        const per = rd.payment_frequency === "DAILY" ? "day" : rd.payment_frequency === "WEEKLY" ? "week" : "month";
        return (
          <Card key={rd.role}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{payRoleLabel(rd.role)}</Text>
              <Badge>{inRole.length} staff</Badge>
            </View>
            {rd.description ? <Muted>{rd.description}</Muted> : null}
            <InfoLine label={`Base pay per ${per}`} value={inr(rd.base_salary)} />
            {off.length > 0 ? (
              <Alert tone="warning" title={`${off.length} staff on a different rate`}>
                Apply the role rate to everyone in this role to match.
              </Alert>
            ) : null}
            <View style={{ flexDirection: "row", gap: SPACING.sm }}>
              <Button variant="secondary" label="Change rate" style={{ flex: 1 }} onPress={() => setEditing(rd)} />
              {off.length > 0 ? (
                <Button
                  variant="secondary"
                  label="Apply to everyone"
                  style={{ flex: 1 }}
                  loading={cascade.isPending && cascade.variables === rd.role}
                  onPress={() =>
                    RNAlert.alert(`Apply ${inr(rd.base_salary)} to every ${payRoleLabel(rd.role).toLowerCase()}?`, "Base salary changes for everyone in this role.", [
                      { text: "Cancel", style: "cancel" },
                      { text: "Change pay", onPress: () => cascade.mutate(rd.role, { onSuccess: (r) => notify("success", r?.message || "Role rate applied."), onError: (e) => notify("danger", errorText(e)) }) },
                    ])
                  }
                />
              ) : null}
            </View>
          </Card>
        );
      })}
      {editing ? <RateSheet rate={editing} onClose={() => setEditing(null)} onDone={(t) => { setEditing(null); notify("success", t); }} /> : null}
    </>
  );
}

function RateSheet({ rate, onClose, onDone }: { rate: RoleDefault; onClose: () => void; onDone: (t: string) => void }) {
  const save = useSaveRoleRate();
  const [base, setBase] = useState(String(rate.base_salary || ""));
  const [freq, setFreq] = useState(rate.payment_frequency || "MONTHLY");
  const [apply, setApply] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    setError(null);
    const n = Number(base);
    if (!(n > 0)) return setError("Base salary must be a valid positive amount.");
    save.mutate({ role: rate.role, baseSalary: n, paymentFrequency: freq, applyToExistingStaff: apply }, { onSuccess: (r) => onDone(r?.message || "Role rate saved."), onError: (e) => setError(errorText(e)) });
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Role rate: ${payRoleLabel(rate.role)}`}
      footer={
        <>
          <Button variant="secondary" label="Cancel" style={{ flex: 1 }} onPress={onClose} />
          <Button label="Save rate" style={{ flex: 1 }} loading={save.isPending} onPress={submit} />
        </>
      }
    >
      <Field label="Base salary (₹)">
        <Input value={base} onChangeText={(v) => setBase(v.replace(/[^0-9]/g, ""))} keyboardType="number-pad" accessibilityLabel="Base salary in rupees" />
      </Field>
      <Field label="Default pay cycle">
        <Segmented value={freq} onChange={setFreq} options={[{ value: "MONTHLY", label: "Monthly" }, { value: "WEEKLY", label: "Weekly" }, { value: "DAILY", label: "Daily" }]} />
      </Field>
      <ToggleRow label="Also change current staff" description="Everyone in this role moves to the new rate." value={apply} onChange={setApply} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Sheet>
  );
}

function PayCycle({ data, notify }: { data: Payroll; notify: Notify }) {
  const { colors } = useTheme();
  const [cycle, setCycle] = useState<"MONTHLY" | "WEEKLY" | "DAILY" | "ALL">("MONTHLY");
  const [result, setResult] = useState<DisburseResult | null>(null);
  const disburse = useDisburse();
  const inCycle = data.staffList.filter((s) => cycle === "ALL" || s.paymentFrequency === cycle);
  const ready = inCycle.filter((s) => s.isPayoutConfigured);
  const missing = inCycle.length - ready.length;
  const total = inCycle.reduce((a, s) => a + s.netPayable, 0);

  const send = () =>
    RNAlert.alert(`Pay ${inCycle.length} staff ${inr(total)}?`, "Every staff member in this pay cycle is paid now through RazorpayX. Staff without payout details are skipped. This cannot be undone here.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Send payouts",
        onPress: () =>
          disburse.mutate(
            { mode: "BATCH", frequencyFilter: cycle },
            {
              onSuccess: (res) => {
                setResult(res);
                notify("success", res.message || "Payouts sent.");
              },
              onError: (e) => notify("danger", errorText(e, "Batch payout failed.")),
            }
          ),
      },
    ]);

  if (result)
    return (
      <>
        <Alert tone="success" title="Payouts sent">
          {result.message}
        </Alert>
        {result.summary ? (
          <StatGrid>
            <StatCell>
              <Stat label="Paid" value={result.summary.successCount} tone="success" />
            </StatCell>
            <StatCell>
              <Stat label="Not paid" value={result.summary.failedCount} tone={result.summary.failedCount ? "danger" : "default"} />
            </StatCell>
            <StatCell>
              <Stat label="Total sent" value={inr(result.summary.totalDisbursedInr)} />
            </StatCell>
          </StatGrid>
        ) : null}
        {result.results.map((r, i) => (
          <Card key={`${r.staffId}-${i}`}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SPACING.sm }}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground, flexShrink: 1 }]}>{r.staffName || "Staff"}</Text>
              <Badge tone={PAYOUT_TONE[r.status] ?? (r.status === "SKIPPED" ? "amber" : "neutral")}>{r.status}</Badge>
            </View>
            {r.netAmount ? <InfoLine label="Amount" value={inr(r.netAmount)} /> : null}
            {r.failureReason ? <Muted>{r.failureReason}</Muted> : null}
          </Card>
        ))}
        <Button variant="secondary" label="Start another cycle" onPress={() => setResult(null)} />
      </>
    );

  return (
    <>
      <Muted>Choose the pay cycle, check the totals, then send the payouts through RazorpayX.</Muted>
      <Segmented
        value={cycle}
        onChange={setCycle}
        options={[
          { value: "MONTHLY", label: "Monthly" },
          { value: "WEEKLY", label: "Weekly" },
          { value: "DAILY", label: "Daily" },
          { value: "ALL", label: "All" },
        ]}
      />
      <StatGrid>
        <StatCell>
          <Stat label="Staff in cycle" value={inCycle.length} />
        </StatCell>
        <StatCell>
          <Stat label="Total to pay" value={inr(total)} />
        </StatCell>
      </StatGrid>
      {missing > 0 ? (
        <Alert tone="warning" title={`${missing} without payout details`}>
          They are skipped. Add their bank or UPI details in Staff first.
        </Alert>
      ) : null}
      {inCycle.length === 0 ? (
        <Card>
          <EmptyState icon={<Zap size={24} color={colors.mutedForeground} />} title="No staff in this cycle" description="Pick another pay cycle." />
        </Card>
      ) : (
        inCycle.map((s) => (
          <View key={s.staffId} style={[styles.cycleRow, { borderColor: colors.border, backgroundColor: colors.card }]}>
            {s.isPayoutConfigured ? <CheckCircle2 size={16} color={colors.success} /> : <CircleAlert size={16} color={colors.warning} />}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                {s.fullName}
              </Text>
              <Muted>{s.isPayoutConfigured ? payoutDestination(s) : "Skipped: payout details missing"}</Muted>
            </View>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{inr(s.netPayable)}</Text>
          </View>
        ))
      )}
      <Button label="Send payouts" size="lg" loading={disburse.isPending} disabled={ready.length === 0} icon={<Zap size={18} color={colors.primaryForeground} />} onPress={send} />
    </>
  );
}

function PayoutRow({ payout, name, onPress }: { payout: Payout; name: string; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.cycleRow, { borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card }]}
    >
      <History size={16} color={colors.mutedForeground} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
          {name}
        </Text>
        <Muted>
          {formatDateTime(payout.paid_at || payout.created_at)}
          {payout.cycle_period ? ` · ${payout.cycle_period}` : ""}
          {payout.recipient_masked ? ` · ${payout.recipient_masked}` : ""}
        </Muted>
      </View>
      <View style={{ alignItems: "flex-end", gap: 4 }}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{inr(payout.net_amount ?? 0)}</Text>
        <Badge tone={PAYOUT_TONE[payout.status] ?? "neutral"}>{payout.status}</Badge>
      </View>
    </Pressable>
  );
}

function Ledger({ data }: { data: Payroll }) {
  const { colors } = useTheme();
  const [slip, setSlip] = useState<{ staff: PayrollStaff; tx: Payout } | null>(null);
  const byId = useMemo(() => new Map(data.staffList.map((s) => [s.staffId, s])), [data.staffList]);
  if (data.recentPayouts.length === 0)
    return (
      <Card>
        <EmptyState icon={<History size={24} color={colors.mutedForeground} />} title="No payouts yet" description="Payouts show here after you pay staff." />
      </Card>
    );
  return (
    <>
      <Muted>The last {data.recentPayouts.length} payouts.</Muted>
      {data.recentPayouts.map((p) => {
        const staff = p.staff_id ? byId.get(p.staff_id) : undefined;
        return <PayoutRow key={p.id} payout={p} name={staff?.fullName || payRoleLabel(p.role)} onPress={staff ? () => setSlip({ staff, tx: p }) : undefined} />;
      })}
      {slip ? <PayslipSheet staff={slip.staff} tx={slip.tx} onClose={() => setSlip(null)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  staffRow: { flexDirection: "row", alignItems: "stretch", borderWidth: 1, borderRadius: RADII.card, overflow: "hidden" },
  check: { width: 52, alignItems: "center", justifyContent: "center" },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  cycleRow: { flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.md, borderRadius: RADII.card, borderWidth: 1, minHeight: 56 },
});
