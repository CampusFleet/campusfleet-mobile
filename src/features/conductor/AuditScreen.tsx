/** /conductor/audit (platform AuditTab): every scan, card tap and manual mark on this run (duty.attendance). */
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { FileText, X } from "lucide-react-native";
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { Avatar } from "@/features/crew/components/Avatar";
import { Chips } from "@/features/crew/components/Chips";
import { NoTrip, StatGrid } from "@/features/crew/components/CrewCards";
import { auditMethodOf, type AuditMethod } from "@/features/crew/derive";
import { useConductor } from "./useConductor";

const METHODS: Record<AuditMethod, { label: string; tone: "green" | "blue" | "neutral" }> = {
  FACE_ID: { label: "Face ID", tone: "green" },
  QR_SCAN: { label: "QR", tone: "blue" },
  RFID: { label: "RFID card", tone: "blue" },
  MANUAL: { label: "Manual", tone: "neutral" },
};
const KEYS = Object.keys(METHODS) as AuditMethod[];

export function AuditScreen() {
  const { duty } = useConductor();
  return (
    <Screen onRefresh={() => duty.refetch()}>
      <QueryState query={duty}>{(d) => (d.trip ? <Audit /> : <NoTrip duty={d} role="conductor" what="The audit appears here once you have a trip for today." />)}</QueryState>
    </Screen>
  );
}

function Audit() {
  const { duty } = useConductor();
  const { colors } = useTheme();
  const d = duty.data!;
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState<"ALL" | AuditMethod>("ALL");
  const people = useMemo(() => new Map(d.manifest.map((p) => [p.studentId, p] as const)), [d.manifest]);
  const records = useMemo(() => [...d.attendance].sort((a, b) => b.timestamp.localeCompare(a.timestamp)), [d.attendance]);
  const counts = useMemo(() => {
    const c: Record<AuditMethod, number> = { FACE_ID: 0, QR_SCAN: 0, RFID: 0, MANUAL: 0 };
    for (const r of records) c[auditMethodOf(r.method)]++;
    return c;
  }, [records]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((r) => {
      if (method !== "ALL" && auditMethodOf(r.method) !== method) return false;
      if (!q) return true;
      const p = people.get(r.studentId);
      return [p?.fullName, p?.studentIdCode, r.studentId, r.verifiedBy].some((v) => (v || "").toLowerCase().includes(q));
    });
  }, [records, method, query, people]);
  const filtersOn = method !== "ALL" || Boolean(query);

  return (
    <>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" style={[TYPE.pageTitle, { color: colors.foreground }]}>Attendance audit</Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Every scan, card tap and manual mark on this run. Pull down to refresh.</Text>
      </View>
      <StatGrid items={[{ label: "Total", value: records.length }, ...KEYS.map((k) => ({ label: METHODS[k].label, value: counts[k] }))]} />
      <Card>
        <Chips<"ALL" | AuditMethod>
          label="Filter by method"
          value={method}
          onChange={setMethod}
          options={[{ value: "ALL", label: `All (${records.length})` }, ...KEYS.map((k) => ({ value: k, label: `${METHODS[k].label} (${counts[k]})` }))]}
        />
        <Field label="Search records">
          <View>
            <Input value={query} onChangeText={setQuery} placeholder="Name, ID or who marked" autoCapitalize="none" autoCorrect={false} style={{ paddingRight: 52 }} />
            {query ? <IconButton label="Clear search" variant="ghost" icon={<X size={18} color={colors.mutedForeground} />} onPress={() => setQuery("")} style={styles.clear} /> : null}
          </View>
        </Field>
        {filtered.length === 0 ? (
          <EmptyState
            icon={<FileText size={24} color={colors.mutedForeground} />}
            title="No records"
            description={filtersOn ? "Nothing matches this filter." : "Nobody has been marked on this run yet."}
            action={filtersOn ? <Button variant="secondary" label="Clear filters" onPress={() => { setMethod("ALL"); setQuery(""); }} /> : undefined}
          />
        ) : (
          filtered.map((r) => {
            const p = people.get(r.studentId);
            const name = p?.fullName || "Name not set";
            const m = METHODS[auditMethodOf(r.method)];
            const at = new Date(r.timestamp);
            return (
              <View key={r.id} style={[styles.row, { borderColor: colors.border }]}>
                <Avatar url={p?.photoUrl} name={name} size={44} />
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <View style={styles.line}>
                    <Text style={[TYPE.bodyStrong, { color: colors.foreground, flexShrink: 1 }]} numberOfLines={1}>{name}</Text>
                    <Badge tone={r.status === "BOARDED" ? "green" : "neutral"}>{r.status.toLowerCase().replace(/_/g, " ")}</Badge>
                  </View>
                  <View style={styles.line}>
                    <Badge tone={m.tone}>{m.label}</Badge>
                    {p?.studentIdCode ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{p.studentIdCode}</Text> : null}
                  </View>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>{`By ${r.verifiedBy || "Not set"}`}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>
                    {at.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                  </Text>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{at.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}</Text>
                </View>
              </View>
            );
          })
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  clear: { position: "absolute", right: 2, top: 1 },
  row: { flexDirection: "row", gap: SPACING.md, alignItems: "flex-start", borderWidth: 1, borderRadius: RADII.control, padding: SPACING.md },
  line: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
});
