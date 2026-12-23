/**
 * Reports (web /transport-admin/system/reports, StaffReportsView): preview and share as CSV: attendance
 * (latest bookings), fleet and seats, fee revenue (payment submissions), repairs (maintenance tickets).
 * The phone shares the CSV through the system share sheet (mail, Drive, WhatsApp …).
 */
import { useMemo, useState } from "react";
import { Share, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet } from "lucide-react-native";
import { api } from "@/api/client";
import { Badge, Button, Card, EmptyState, QueryState, Screen } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useClientState } from "../api";
import { Chips, errorText, useFlash, usePaged } from "../components/controls";
import { formatDate, inr, sentence, toCsv } from "../lib/format";
import { useApprovals } from "./BillingScreen";

type Report = "ATTENDANCE" | "OCCUPANCY" | "REVENUE" | "MAINTENANCE";

export function ReportsScreen() {
  const { colors } = useTheme();
  const cs = useClientState();
  const approvals = useApprovals();
  const maint = useQuery({ queryKey: taKeys.maintenance, queryFn: async () => (await api.get<{ requests: any[] }>("/api/maintenance/requests")).requests || [] });
  const [type, setType] = useState<Report>("ATTENDANCE");
  const [flash, show] = useFlash();
  const students = useMemo(() => new Map((cs.data?.students || []).map((s) => [s.id, s])), [cs.data]);
  const rows = useMemo((): { title: string; sub: string; badge?: string; tone?: "green" | "blue" | "neutral" | "amber" | "red" }[] => {
    if (type === "ATTENDANCE")
      return (cs.data?.bookings || []).map((b) => {
        const s = students.get(b.studentId);
        return { title: s?.fullName || "Name not set", sub: `${s?.department || "Department not set"} · Seat ${b.seatNumber || (b.waitlistPosition ? `WL-${b.waitlistPosition}` : "not set")} · ${b.bookingCode}`, badge: sentence(b.status), tone: b.status === "BOARDED" ? "green" : b.status === "CONFIRMED" ? "blue" : "neutral" };
      });
    if (type === "OCCUPANCY") return (cs.data?.buses || []).map((b) => ({ title: `Bus ${b.busNumber}`, sub: `${b.registrationNo} · ${b.capacity} seats · GPS ${b.gpsDeviceId || "not set"}`, badge: sentence(b.status), tone: b.status === "ACTIVE" ? "green" : "amber" }));
    if (type === "REVENUE")
      return (approvals.data || []).map((p) => ({ title: p.student_name || p.full_name || "Name not set", sub: `${inr(p.amount)} · ${p.zone_code || "Plan not set"} · ${formatDate(p.created_at)}`, badge: p.status === "APPROVED" ? "Paid" : sentence(p.status), tone: p.status === "APPROVED" ? "green" : "neutral" }));
    return (maint.data || []).map((m) => ({ title: `${m.vehicleNo} · ${m.item}`, sub: `${inr(m.amount)} · ${formatDate(m.date || m.createdAt)}`, badge: sentence(m.status), tone: m.status === "COMPLETED" ? "green" : m.status === "OPEN" ? "red" : "amber" }));
  }, [type, cs.data, approvals.data, maint.data, students]);
  const paged = usePaged(rows, 40);
  const csv = () => {
    if (type === "ATTENDANCE")
      return toCsv(
        ["BookingCode", "StudentName", "Department", "Seat", "Status", "BoardedAt", "CreatedAt"],
        (cs.data?.bookings || []).map((b) => {
          const s = students.get(b.studentId);
          return [b.bookingCode, s?.fullName || "", s?.department || "", b.seatNumber || (b.waitlistPosition ? `WL-${b.waitlistPosition}` : ""), b.status, b.boardedAt || "", b.createdAt];
        })
      );
    if (type === "OCCUPANCY") return toCsv(["BusNumber", "Registration", "Capacity", "Status", "GPS_ID"], (cs.data?.buses || []).map((b) => [b.busNumber, b.registrationNo, b.capacity, b.status, b.gpsDeviceId]));
    if (type === "REVENUE")
      return toCsv(
        ["ReceiptNo", "StudentName", "PlanName", "Amount", "Date", "Status"],
        (approvals.data || []).map((p) => [p.receipt_number || p.transaction_id || p.id, p.student_name || p.full_name || "", p.zone_code || "", Number(p.amount) || 0, p.created_at || "", p.status === "APPROVED" ? "PAID" : p.status])
      );
    return toCsv(["SerialNo", "Vehicle", "Item", "Quantity", "Rate", "Amount", "Status", "Date", "WorkDone"], (maint.data || []).map((m) => [m.serialNo, m.vehicleNo, m.item, m.quantity, m.rate, m.amount, m.status, m.date || m.createdAt, m.workDoneDescription || ""]));
  };
  const loading = type === "REVENUE" ? approvals : type === "MAINTENANCE" ? maint : cs;
  return (
    <Screen onRefresh={() => Promise.all([cs.refetch(), approvals.refetch(), maint.refetch()])}>
      {flash}
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>CSV files for transport audits, safety boards and finance.</Text>
      <Chips<Report>
        label="Report type"
        value={type}
        onChange={setType}
        options={[
          { value: "ATTENDANCE", label: "Attendance" },
          { value: "OCCUPANCY", label: "Fleet and seats" },
          { value: "REVENUE", label: "Fee revenue" },
          { value: "MAINTENANCE", label: "Repairs" },
        ]}
      />
      <Button
        label="Share CSV"
        icon={<Download size={18} color={colors.primaryForeground} />}
        disabled={!loading.data}
        onPress={async () => {
          try {
            await Share.share({ title: `campusfleet_${type.toLowerCase()}_report.csv`, message: csv() });
          } catch (e) {
            show(errorText(e, "Could not share the report."), "danger");
          }
        }}
      />
      <QueryState query={loading as any}>
        {() =>
          rows.length === 0 ? (
            <Card>
              <EmptyState icon={<FileSpreadsheet size={22} color={colors.mutedForeground} />} title="Nothing to report yet" description="Rows appear here when there is data for this report." />
            </Card>
          ) : (
            <>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{rows.length} rows</Text>
              {paged.items.map((r, i) => (
                <Card key={i}>
                  <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                    <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]} numberOfLines={1}>
                      {r.title}
                    </Text>
                    {r.badge ? <Badge tone={r.tone}>{r.badge}</Badge> : null}
                  </View>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{r.sub}</Text>
                </Card>
              ))}
              {paged.more}
            </>
          )
        }
      </QueryState>
    </Screen>
  );
}
