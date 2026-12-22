import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { ShieldAlert } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Segmented } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

interface SeatAlertItem {
  id: string;
  busNumber: number | null;
  registrationNo: string | null;
  routeName: string | null;
  shiftName: string | null;
  channel: string;
  alertKind: string;
  seats: string[];
  peopleCount: number | null;
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED" | string;
  detectedAt: string;
}

interface SecurityIncidentItem {
  id: string;
  busId?: number;
  busNumber?: number | null;
  incidentType?: string;
  severity?: string;
  stopName?: string | null;
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED" | string;
  createdAt?: string;
}

export default function ManagerSecurityScreen() {
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [tab, setTab] = useState<"seats" | "face">("seats");
  const [seatAlerts, setSeatAlerts] = useState<SeatAlertItem[]>([]);
  const [incidents, setIncidents] = useState<SecurityIncidentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [seatRes, incRes] = await Promise.all([
        apiFetch("/api/transport-manager/seat-alerts?limit=60"),
        apiFetch("/api/transport-manager/incidents?limit=60"),
      ]);
      const sData = await seatRes.json().catch(() => ({}));
      const iData = await incRes.json().catch(() => ({}));
      if (seatRes.ok && sData.success) setSeatAlerts(Array.isArray(sData.alerts) ? sData.alerts : []);
      if (incRes.ok && iData.success) setIncidents(Array.isArray(iData.incidents) ? iData.incidents : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const patchSeat = async (
    id: string,
    status: "ACKNOWLEDGED" | "RESOLVED",
    resolutionKind?: "NON_HUMAN_OBJECT" | "FALSE_ALARM" | "OTHER"
  ) => {
    setBusyId(id);
    setMsg(null);
    try {
      const res = await apiFetch(`/api/transport-manager/seat-alerts/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status, ...(resolutionKind ? { resolutionKind } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not update alert.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg({ tone: "success", text: status === "RESOLVED" ? "Seat alert resolved." : "Seat alert acknowledged." });
      void load();
    } catch (e) {
      setMsg({ tone: "danger", text: e instanceof Error ? e.message : "Could not update alert." });
    } finally {
      setBusyId(null);
    }
  };

  const patchIncident = async (id: string, status: "ACKNOWLEDGED" | "RESOLVED", falseAlert = false) => {
    setBusyId(id);
    setMsg(null);
    try {
      const res = await apiFetch(`/api/transport-manager/incidents/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status, ...(falseAlert ? { falseAlert: true } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.message || "Could not update incident.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg({ tone: "success", text: status === "RESOLVED" ? "Face alert resolved." : "Face alert acknowledged." });
      void load();
    } catch (e) {
      setMsg({ tone: "danger", text: e instanceof Error ? e.message : "Could not update incident." });
    } finally {
      setBusyId(null);
    }
  };

  const openSeats = seatAlerts.filter((a) => a.status !== "RESOLVED").length;
  const openFace = incidents.filter((i) => i.status !== "RESOLVED").length;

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
          { value: "seats", label: `Seat alerts (${openSeats})` },
          { value: "face", label: `Face camera (${openFace})` },
        ]}
        value={tab}
        onChange={setTab}
      />

      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}

      {loading && !seatAlerts.length && !incidents.length ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : tab === "seats" ? (
        !seatAlerts.length ? (
          <Card>
            <EmptyState
              icon={<ShieldAlert size={26} color={colors.mutedForeground} />}
              title="No seat alerts"
              description="Camera seat checks will appear here."
            />
          </Card>
        ) : (
          seatAlerts.map((a) => (
            <Card key={a.id}>
              <View style={styles.topRow}>
                <Text style={[TYPE.bodyStrong, { flex: 1, fontSize: 15, color: colors.foreground }]}>
                  {a.busNumber != null ? `Bus ${a.busNumber}` : "Bus"} · {a.alertKind.replace(/_/g, " ")}
                </Text>
                <Badge tone={a.status === "RESOLVED" ? "green" : "amber"}>{a.status}</Badge>
              </View>
              <Text style={[TYPE.body, { fontSize: 13, color: colors.foreground }]}>
                {[
                  a.seats.length ? `Seats: ${a.seats.join(", ")}` : null,
                  a.peopleCount != null ? `${a.peopleCount} in view` : null,
                  a.channel,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                {[
                  a.routeName,
                  a.shiftName,
                  new Date(a.detectedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {a.status !== "RESOLVED" ? (
                <View style={styles.btnRow}>
                  <Button
                    variant="secondary"
                    disabled={busyId === a.id}
                    label="Non-human"
                    onPress={() => void patchSeat(a.id, "RESOLVED", "NON_HUMAN_OBJECT")}
                    style={{ flex: 1 }}
                  />
                  <Button
                    variant="success"
                    disabled={busyId === a.id}
                    label="Resolve"
                    onPress={() => void patchSeat(a.id, "RESOLVED", "OTHER")}
                    style={{ flex: 1 }}
                  />
                </View>
              ) : null}
            </Card>
          ))
        )
      ) : !incidents.length ? (
        <Card>
          <EmptyState
            icon={<ShieldAlert size={26} color={colors.mutedForeground} />}
            title="No face-camera alerts"
            description="Face camera security incidents appear here."
          />
        </Card>
      ) : (
        incidents.map((inc) => (
          <Card key={inc.id}>
            <View style={styles.topRow}>
              <Text style={[TYPE.bodyStrong, { flex: 1, fontSize: 15, color: colors.foreground }]}>
                {inc.busNumber != null ? `Bus ${inc.busNumber}` : inc.busId != null ? `Bus #${inc.busId}` : "Bus"} ·{" "}
                {(inc.incidentType || "Alert").replace(/_/g, " ")}
              </Text>
              <Badge tone={inc.status === "RESOLVED" ? "green" : "amber"}>{inc.status}</Badge>
            </View>
            <Text style={[TYPE.body, { fontSize: 13, color: colors.foreground }]}>
              {[inc.severity, inc.stopName || "Stop unknown"].filter(Boolean).join(" · ")}
            </Text>
            {inc.createdAt ? (
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                {new Date(inc.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
              </Text>
            ) : null}
            {inc.status !== "RESOLVED" ? (
              <View style={styles.btnRow}>
                <Button
                  variant="secondary"
                  disabled={busyId === inc.id}
                  label="False alert"
                  onPress={() => void patchIncident(inc.id, "RESOLVED", true)}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="success"
                  disabled={busyId === inc.id}
                  label="Resolve"
                  onPress={() => void patchIncident(inc.id, "RESOLVED", false)}
                  style={{ flex: 1 }}
                />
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
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 4 },
});
