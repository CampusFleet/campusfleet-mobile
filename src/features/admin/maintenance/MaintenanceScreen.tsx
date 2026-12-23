/**
 * Maintenance register (web: /admin/maintenance, components/admin/AdminMaintenanceView.tsx).
 * Log a repair, approve it for the workshop, close it with work-done photos and the bill, or cancel it.
 * The web's Excel export becomes "Share as CSV" (system share sheet).
 */
import { useMemo, useState } from "react";
import { Alert as RNAlert, Share, Text, View } from "react-native";
import { AlertCircle, Ban, Check, CheckCircle2, Clock, Plus, Receipt, Share2, Wrench } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Skeleton, Stat, type Tone } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { uploadMaintenancePhoto, useCreateMaintenance, useMaintenance, useUpdateMaintenance } from "../api";
import type { MaintenanceRequest } from "../schemas";
import { PhotoCapture, PhotoStrip } from "../shared/PhotoCapture";
import { Chips, InfoLine, Muted, SearchInput, SelectField, Sheet, StatCell, StatGrid, errorText, formatDay, inr, useNotice } from "../shared/ui";
import { maintenanceCsv } from "./csv";

export const MAINTENANCE_STATUS: Record<string, { tone: Tone; label: string; Icon: typeof Clock }> = {
  OPEN: { tone: "amber", label: "Open", Icon: AlertCircle },
  IN_PROGRESS: { tone: "blue", label: "In workshop", Icon: Clock },
  COMPLETED: { tone: "green", label: "Completed", Icon: CheckCircle2 },
  CANCELLED: { tone: "red", label: "Cancelled", Icon: Ban },
};

const STATUS_WORD: Record<string, string> = { OPEN: "open", IN_PROGRESS: "in workshop", COMPLETED: "completed", CANCELLED: "cancelled" };

function StatusBadge({ status }: { status: string }) {
  const { colors } = useTheme();
  const s = MAINTENANCE_STATUS[status] ?? { tone: "neutral" as Tone, label: status, Icon: AlertCircle };
  const fg = { amber: colors.warning, blue: colors.info, green: colors.success, red: colors.danger, neutral: colors.mutedForeground, brand: colors.brandText }[s.tone];
  return (
    <Badge tone={s.tone} icon={<s.Icon size={12} color={fg} />}>
      {s.label}
    </Badge>
  );
}

export function MaintenanceScreen() {
  const query = useMaintenance();
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryState query={query} skeleton={<Skeleton lines={4} height={120} />}>
        {(data) => <Register requests={data.requests} />}
      </QueryState>
    </Screen>
  );
}

function Register({ requests }: { requests: MaintenanceRequest[] }) {
  const { colors } = useTheme();
  const notice = useNotice();
  const update = useUpdateMaintenance();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [bus, setBus] = useState("ALL");
  const [newOpen, setNewOpen] = useState(false);
  const [completing, setCompleting] = useState<MaintenanceRequest | null>(null);

  const vehicles = useMemo(() => Array.from(new Set(requests.map((r) => r.vehicleNo).filter((v): v is string => Boolean(v)))).sort(), [requests]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return requests.filter((r) => {
      if (status !== "ALL" && r.status !== status) return false;
      if (bus !== "ALL" && r.vehicleNo !== bus) return false;
      if (!s) return true;
      return [r.vehicleNo, r.item, r.defectDescription, String(r.serialNo ?? ""), r.requestedByName].some((v) => (v ?? "").toLowerCase().includes(s));
    });
  }, [requests, q, status, bus]);
  const stats = useMemo(
    () => ({
      total: requests.length,
      open: requests.filter((r) => r.status === "OPEN").length,
      inProgress: requests.filter((r) => r.status === "IN_PROGRESS").length,
      spend: requests.filter((r) => r.status === "COMPLETED").reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    }),
    [requests]
  );

  const setStatusOf = (r: MaintenanceRequest, next: string) =>
    update.mutate(
      { id: r.id, status: next },
      {
        onSuccess: () => notice.show("success", `Request marked ${STATUS_WORD[next] ?? next}.`),
        onError: (e) => notice.show("danger", `Could not update the request: ${errorText(e)}`),
      }
    );

  const cancel = (r: MaintenanceRequest) =>
    RNAlert.alert(`Cancel request #${r.serialNo ?? ""}?`, `${r.item} for ${r.vehicleNo || "this bus"} will be marked cancelled.`, [
      { text: "Keep", style: "cancel" },
      { text: "Cancel request", style: "destructive", onPress: () => setStatusOf(r, "CANCELLED") },
    ]);

  const share = async () => {
    if (filtered.length === 0) return notice.show("info", "No records to export.");
    try {
      await Share.share({ title: "Maintenance register", message: maintenanceCsv(filtered) });
    } catch (e) {
      notice.show("danger", errorText(e, "Could not open the share sheet."));
    }
  };

  return (
    <>
      <View style={{ gap: SPACING.xs }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>Maintenance register</Text>
        <Muted>Repairs, spare parts, defect photos, approvals and bills.</Muted>
      </View>
      {notice.node}
      <View style={{ flexDirection: "row", gap: SPACING.sm }}>
        <Button label="New entry" style={{ flex: 1 }} icon={<Plus size={18} color={colors.primaryForeground} />} onPress={() => setNewOpen(true)} />
        <Button variant="secondary" label="Share as CSV" style={{ flex: 1 }} icon={<Share2 size={16} color={colors.foreground} />} onPress={share} />
      </View>
      <StatGrid>
        <StatCell>
          <Stat label="Entries" value={stats.total} />
        </StatCell>
        <StatCell>
          <Stat label="Open" value={stats.open} tone={stats.open ? "warning" : "default"} />
        </StatCell>
        <StatCell>
          <Stat label="In workshop" value={stats.inProgress} />
        </StatCell>
        <StatCell>
          <Stat label="Spent on completed" value={inr(stats.spend)} />
        </StatCell>
      </StatGrid>

      <SearchInput value={q} onChangeText={setQ} placeholder="Search bus, item or text" />
      <Chips
        label="Filter by status"
        value={status}
        onChange={setStatus}
        options={[
          { value: "ALL", label: "All" },
          { value: "OPEN", label: "Open" },
          { value: "IN_PROGRESS", label: "In workshop" },
          { value: "COMPLETED", label: "Completed" },
          { value: "CANCELLED", label: "Cancelled" },
        ]}
      />
      {vehicles.length > 1 ? (
        <Field label="Bus">
          <SelectField
            accessibilityLabel="Filter by bus"
            value={bus}
            onChange={setBus}
            searchable={vehicles.length > 8}
            options={[{ value: "ALL", label: "All buses" }, ...vehicles.map((v) => ({ value: v, label: v }))]}
          />
        </Field>
      ) : null}

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Wrench size={24} color={colors.mutedForeground} />}
            title={requests.length === 0 ? "No entries yet" : "No entries match"}
            description={requests.length === 0 ? "Log the first repair, spare part or defect." : "Try another search or status."}
          />
        </Card>
      ) : (
        filtered.map((r) => (
          <Card key={r.id}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACING.sm }}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
                #{r.serialNo ?? ""} · {r.vehicleNo || "Bus not set"}
              </Text>
              <StatusBadge status={r.status} />
            </View>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{r.item}</Text>
            <InfoLine label="Date" value={formatDay(r.date || r.createdAt)} />
            <InfoLine label="Quantity × rate" value={`${r.quantity ?? 1} × ${inr(r.rate ?? 0)}`} />
            <InfoLine label="Amount" value={inr(r.amount ?? 0)} />
            <InfoLine label="Reported by" value={r.requestedByName || "Not set"} />
            {r.defectDescription ? <Muted>Defect: {r.defectDescription}</Muted> : null}
            {r.defectImageUrls?.length ? <PhotoStrip urls={r.defectImageUrls} /> : null}
            {r.workDoneDescription ? <Muted>Work done: {r.workDoneDescription}</Muted> : null}
            {r.workDoneImageUrls?.length ? <PhotoStrip urls={r.workDoneImageUrls} /> : null}
            {r.paymentReceiptUrl ? (
              <View style={{ gap: 4 }}>
                <Muted>Bill</Muted>
                <PhotoStrip urls={[r.paymentReceiptUrl]} />
              </View>
            ) : null}
            {r.paymentTransactionId ? <InfoLine label="Payment reference" value={r.paymentTransactionId} mono /> : null}
            {r.remarks ? <Muted>Notes: {r.remarks}</Muted> : null}
            <View style={{ flexDirection: "row", gap: SPACING.sm, alignItems: "center" }}>
              {r.status === "OPEN" ? <Button label="Approve" style={{ flex: 1 }} loading={update.isPending && update.variables?.id === r.id} onPress={() => setStatusOf(r, "IN_PROGRESS")} /> : null}
              {r.status === "IN_PROGRESS" ? <Button variant="success" label="Complete" style={{ flex: 1 }} onPress={() => setCompleting(r)} /> : null}
              {r.status === "OPEN" || r.status === "IN_PROGRESS" ? (
                <IconButton label={`Cancel request #${r.serialNo ?? ""}`} icon={<Ban size={18} color={colors.danger} />} onPress={() => cancel(r)} />
              ) : null}
              {r.status === "COMPLETED" ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Check size={16} color={colors.success} />
                  <Text style={[TYPE.labelStrong, { color: colors.success }]}>Closed</Text>
                </View>
              ) : null}
            </View>
          </Card>
        ))
      )}

      <NewEntrySheet open={newOpen} onClose={() => setNewOpen(false)} vehicles={vehicles} onDone={() => notice.show("success", "Entry added to the register.")} />
      {completing ? (
        <CompleteSheet
          request={completing}
          onClose={() => setCompleting(null)}
          onDone={() => {
            setCompleting(null);
            notice.show("success", "Request marked completed.");
          }}
        />
      ) : null}
    </>
  );
}

function NewEntrySheet({ open, onClose, vehicles, onDone }: { open: boolean; onClose: () => void; vehicles: string[]; onDone: () => void }) {
  const { colors } = useTheme();
  const create = useCreateMaintenance();
  const [vehicleNo, setVehicleNo] = useState("");
  const [item, setItem] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [rate, setRate] = useState("");
  const [defect, setDefect] = useState("");
  const [remarks, setRemarks] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const qty = Number(quantity) || 1;
  const rt = Number(rate) || 0;
  const suggestions = vehicleNo.trim() ? vehicles.filter((v) => v.toLowerCase().includes(vehicleNo.trim().toLowerCase()) && v !== vehicleNo.trim()).slice(0, 5) : [];

  const submit = () => {
    setError(null);
    if (!vehicleNo.trim() || !item.trim()) return setError("Enter the vehicle number and the item.");
    create.mutate(
      { vehicleNo: vehicleNo.trim(), item: item.trim(), quantity: qty, rate: rt, amount: qty * rt, defectDescription: defect.trim(), defectImageUrls: photos, remarks: remarks.trim() },
      {
        onSuccess: () => {
          setVehicleNo("");
          setItem("");
          setQuantity("1");
          setRate("");
          setDefect("");
          setRemarks("");
          setPhotos([]);
          onClose();
          onDone();
        },
        onError: (e) => setError(errorText(e, "Could not add the entry.")),
      }
    );
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="New entry"
      subtitle="Repair, spare part or defect"
      footer={
        <>
          <Button variant="secondary" label="Cancel" style={{ flex: 1 }} onPress={onClose} />
          <Button label="Save entry" style={{ flex: 1 }} loading={create.isPending} onPress={submit} />
        </>
      }
    >
      <Field label="Vehicle number" hint="Type the bus registration number. Buses already in the register are suggested.">
        <Input value={vehicleNo} onChangeText={setVehicleNo} autoCapitalize="characters" autoCorrect={false} placeholder="UK07-PA-1234" accessibilityLabel="Vehicle number" />
      </Field>
      {suggestions.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm }}>
          {suggestions.map((v) => (
            <Button key={v} variant="secondary" label={v} onPress={() => setVehicleNo(v)} />
          ))}
        </View>
      ) : null}
      <Field label="Item, part or task">
        <Input value={item} onChangeText={setItem} placeholder="Brake pads (front)" accessibilityLabel="Item, part or task" />
      </Field>
      <View style={{ flexDirection: "row", gap: SPACING.sm }}>
        <View style={{ flex: 1 }}>
          <Field label="Quantity">
            <Input value={quantity} onChangeText={(v) => setQuantity(v.replace(/[^0-9]/g, ""))} keyboardType="number-pad" accessibilityLabel="Quantity" />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Rate (₹)">
            <Input value={rate} onChangeText={(v) => setRate(v.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" placeholder="0" accessibilityLabel="Rate in rupees" />
          </Field>
        </View>
      </View>
      <Card>
        <InfoLine label="Amount" value={inr(qty * rt)} />
      </Card>
      <Field label="Defect details">
        <Input value={defect} onChangeText={setDefect} multiline style={{ minHeight: 72, textAlignVertical: "top" }} placeholder="What is wrong, when it started" accessibilityLabel="Defect details" />
      </Field>
      <PhotoCapture label="Defect photos" urls={photos} onChange={setPhotos} upload={uploadMaintenancePhoto} />
      <Field label="Notes">
        <Input value={remarks} onChangeText={setRemarks} placeholder="Optional" accessibilityLabel="Notes" />
      </Field>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Muted style={{ color: colors.mutedForeground }}>The entry starts as Open. Approve it to send it to the workshop.</Muted>
    </Sheet>
  );
}

function CompleteSheet({ request, onClose, onDone }: { request: MaintenanceRequest; onClose: () => void; onDone: () => void }) {
  const { colors } = useTheme();
  const update = useUpdateMaintenance();
  const [work, setWork] = useState(request.workDoneDescription || "");
  const [photos, setPhotos] = useState<string[]>(request.workDoneImageUrls || []);
  const [bill, setBill] = useState<string[]>(request.paymentReceiptUrl ? [request.paymentReceiptUrl] : []);
  const [txn, setTxn] = useState(request.paymentTransactionId || "");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    setError(null);
    if (!work.trim()) return setError("Describe the work done.");
    update.mutate(
      {
        id: request.id,
        status: "COMPLETED",
        workDoneDescription: work.trim(),
        workDoneImageUrls: photos,
        paymentReceiptUrl: bill[0] || undefined,
        paymentTransactionId: txn.trim() || undefined,
      },
      { onSuccess: onDone, onError: (e) => setError(`Could not update the request: ${errorText(e)}`) }
    );
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Complete #${request.serialNo ?? ""} · ${request.vehicleNo || "Bus"}`}
      subtitle={request.item}
      footer={
        <>
          <Button variant="secondary" label="Cancel" style={{ flex: 1 }} onPress={onClose} />
          <Button variant="success" label="Mark completed" style={{ flex: 1 }} loading={update.isPending} onPress={submit} />
        </>
      }
    >
      <Field label="Work done">
        <Input value={work} onChangeText={setWork} multiline style={{ minHeight: 72, textAlignVertical: "top" }} placeholder="Parts replaced, checks done, road test result" accessibilityLabel="Work done" />
      </Field>
      <PhotoCapture label="Work photos" urls={photos} onChange={setPhotos} upload={uploadMaintenancePhoto} />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Receipt size={16} color={colors.success} />
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Invoice or payment voucher</Text>
        </View>
        <PhotoCapture label="Bill" urls={bill} onChange={(u) => setBill(u.slice(-1))} upload={uploadMaintenancePhoto} max={1} />
        <Field label="Payment or cheque reference (optional)">
          <Input value={txn} onChangeText={setTxn} autoCapitalize="characters" autoCorrect={false} placeholder="UPI reference or cheque number" accessibilityLabel="Payment or cheque reference" />
        </Field>
      </Card>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Sheet>
  );
}
