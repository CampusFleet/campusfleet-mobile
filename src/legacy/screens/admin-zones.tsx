import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Banknote, Layers } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, SectionTitle, Segmented, Stat } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

interface ZoneItem {
  id: string;
  code: string;
  name: string;
  semesterFee: number;
  campusName?: string;
}

interface StaffPayrollRow {
  staffId: string;
  fullName: string;
  role: string;
  netPayable: number;
  isPayoutConfigured: boolean;
}

interface PayrollStats {
  totalStaffCount: number;
  configuredCount: number;
  totalMonthlyObligation: number;
  disbursedThisMonth: number;
}

export default function AdminZonesScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [tab, setTab] = useState<"zones" | "payroll">("zones");
  const [zones, setZones] = useState<ZoneItem[]>([]);
  const [staff, setStaff] = useState<StaffPayrollRow[]>([]);
  const [stats, setStats] = useState<PayrollStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [fee, setFee] = useState("");
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = user?.campusId ? `?campusId=${encodeURIComponent(user.campusId)}` : "";
      const [zRes, pRes] = await Promise.all([
        apiFetch(`/api/zones${qs}`),
        apiFetch("/api/staff/salary/admin").catch(() => null),
      ]);
      if (zRes.ok) {
        const zData = await zRes.json().catch(() => ({}));
        setZones(Array.isArray(zData.zones) ? (zData.zones as ZoneItem[]) : []);
      }
      if (pRes?.ok) {
        const pData = await pRes.json().catch(() => ({}));
        if (pData.success) {
          setStaff(Array.isArray(pData.staffList) ? (pData.staffList as StaffPayrollRow[]) : []);
          setStats((pData.stats ?? null) as PayrollStats | null);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [user?.campusId]);

  useEffect(() => {
    void load();
  }, [load]);

  const addZone = async () => {
    if (!code.trim() || !name.trim() || !fee.trim() || !user?.campusId) {
      setMsg({ tone: "danger", text: "Enter zone code, name, and semester fee." });
      return;
    }
    const res = await apiFetch("/api/zones", {
      method: "POST",
      body: JSON.stringify({
        campusId: user.campusId,
        code: code.trim().toUpperCase(),
        name: name.trim(),
        semesterFee: Number(fee),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      setMsg({ tone: "danger", text: data.error || "Could not save zone." });
      return;
    }
    setCode("");
    setName("");
    setFee("");
    setMsg({ tone: "success", text: "Fee zone saved." });
    void load();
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
      <Segmented
        options={[
          { value: "zones", label: "Fee zones" },
          { value: "payroll", label: "Staff payroll" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}

      {loading && !zones.length && !staff.length ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 32 }} />
      ) : tab === "zones" ? (
        <>
          {user?.campusId ? (
            <Card>
              <SectionTitle>Add fee zone</SectionTitle>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Field label="Code">
                    <Input value={code} onChangeText={setCode} placeholder="ZONE_A" autoCapitalize="characters" />
                  </Field>
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Fee (₹)">
                    <Input value={fee} onChangeText={setFee} placeholder="12000" keyboardType="number-pad" />
                  </Field>
                </View>
              </View>
              <Field label="Zone name">
                <Input value={name} onChangeText={setName} placeholder="e.g. Haldwani City" />
              </Field>
              <Button variant="primary" label="Save zone" onPress={() => void addZone()} />
            </Card>
          ) : null}

          {zones.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Layers size={26} color={colors.mutedForeground} />}
                title="No fee zones"
                description="Add a fee zone above for your campus."
              />
            </Card>
          ) : (
            zones.map((z) => (
              <Card key={z.id}>
                <View style={styles.row}>
                  <Text style={[TYPE.sectionTitle, { flex: 1, color: colors.foreground }]}>{z.name}</Text>
                  <Badge tone="brand">{z.code}</Badge>
                </View>
                <Text style={[TYPE.bodyStrong, { color: colors.success, fontVariant: ["tabular-nums"] }]}>
                  ₹{z.semesterFee.toLocaleString("en-IN")} / semester
                </Text>
              </Card>
            ))
          )}
        </>
      ) : (
        <>
          {stats ? (
            <View style={styles.row}>
              <Stat label="Staff" value={stats.totalStaffCount} tone="primary" />
              <Stat label="Monthly (₹)" value={Math.round(stats.totalMonthlyObligation).toLocaleString("en-IN")} />
              <Stat label="Paid (₹)" value={Math.round(stats.disbursedThisMonth).toLocaleString("en-IN")} tone="success" />
            </View>
          ) : null}

          {staff.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Banknote size={26} color={colors.mutedForeground} />}
                title="No payroll records"
                description="Staff payroll records appear here once configured."
              />
            </Card>
          ) : (
            staff.map((s) => (
              <Card key={s.staffId}>
                <View style={styles.row}>
                  <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>{s.fullName}</Text>
                  <Badge tone={s.isPayoutConfigured ? "green" : "amber"}>
                    {s.isPayoutConfigured ? "Ready" : "Setup needed"}
                  </Badge>
                </View>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                  {s.role.replace(/_/g, " ")} · ₹{s.netPayable.toLocaleString("en-IN")} net
                </Text>
              </Card>
            ))
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
});
