import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { TicketCheck } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Input } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { to12h } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

interface GatePassItem {
  id: string;
  studentName: string | null;
  className: string | null;
  shiftName: string | null;
  departs: string | null;
  busNumber: number | null;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN" | "EXPIRED" | string;
  teacherRemarks: string | null;
}

export default function TeacherGatePassesScreen() {
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [items, setItems] = useState<GatePassItem[]>([]);
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/teacher/early-departures");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setItems(Array.isArray(data.requests) ? (data.requests as GatePassItem[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const review = async (requestId: string, status: "APPROVED" | "REJECTED") => {
    setBusyId(requestId);
    setMsg(null);
    try {
      const res = await apiFetch("/api/teacher/early-departures", {
        method: "PATCH",
        body: JSON.stringify({
          requestId,
          status,
          remarks: (remarks[requestId] || "").trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not update request.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg({ tone: "success", text: status === "APPROVED" ? "Gate pass approved." : "Gate pass rejected." });
      void load();
    } catch (e) {
      setMsg({ tone: "danger", text: e instanceof Error ? e.message : "Could not update request." });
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
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}

      {loading && !items.length ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : !items.length ? (
        <Card>
          <EmptyState
            icon={<TicketCheck size={26} color={colors.mutedForeground} />}
            title="No gate pass requests"
            description="Leave-early requests from your students appear here."
          />
        </Card>
      ) : (
        items.map((item) => (
          <Card key={item.id}>
            <View style={styles.topRow}>
              <Text style={[TYPE.sectionTitle, { flex: 1, color: colors.foreground }]}>
                {item.studentName || "Student"}
              </Text>
              <Badge
                tone={
                  item.status === "APPROVED"
                    ? "green"
                    : item.status === "REJECTED"
                      ? "red"
                      : item.status === "PENDING"
                        ? "amber"
                        : "neutral"
                }
              >
                {item.status}
              </Badge>
            </View>
            <Text style={[TYPE.labelStrong, { color: colors.primary }]}>
              {[item.className, item.shiftName, item.departs ? `Departs ${to12h(item.departs)}` : null]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <Text style={[TYPE.body, { color: colors.foreground }]}>{item.reason}</Text>
            {item.busNumber ? (
              <Text style={[TYPE.labelStrong, { color: colors.success }]}>Assigned bus: Bus {item.busNumber}</Text>
            ) : null}
            {item.teacherRemarks ? (
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Remarks: {item.teacherRemarks}</Text>
            ) : null}

            {item.status === "PENDING" ? (
              <View style={{ gap: 8, marginTop: 4 }}>
                <Input
                  value={remarks[item.id] || ""}
                  onChangeText={(text) => setRemarks((prev) => ({ ...prev, [item.id]: text }))}
                  placeholder="Optional remark…"
                />
                <View style={styles.btnRow}>
                  <Button
                    variant="success"
                    disabled={busyId === item.id}
                    label="Approve"
                    onPress={() => void review(item.id, "APPROVED")}
                    style={{ flex: 1 }}
                  />
                  <Button
                    variant="danger"
                    disabled={busyId === item.id}
                    label="Reject"
                    onPress={() => void review(item.id, "REJECTED")}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            ) : null}
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  btnRow: { flexDirection: "row", gap: 8 },
});
