import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert as NativeAlert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { useLocalSearchParams } from "expo-router";
import { Alert, Badge, Button, Card, Input, SectionTitle } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";
import type { DutyHalt } from "@/lib/types";

export default function CrewHaltsScreen() {
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const params = useLocalSearchParams<{ tripId?: string }>();
  const tripId = typeof params.tripId === "string" ? params.tripId : undefined;

  const [halts, setHalts] = useState<DutyHalt[]>([]);
  const [loading, setLoading] = useState(false);
  const [sosNote, setSosNote] = useState("");
  const [sosBusy, setSosBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!tripId) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/dispatch/halt-requests?tripId=${encodeURIComponent(tripId)}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setHalts(Array.isArray(data.requests) ? (data.requests as DutyHalt[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateHalt = async (studentId: string, status: "APPROVED" | "REJECTED" | "COMPLETED") => {
    if (!tripId) return;
    try {
      const res = await apiFetch("/api/dispatch/halt-requests", {
        method: "PATCH",
        body: JSON.stringify({ tripId, studentId, status }),
      });
      if (!res.ok) throw new Error("Could not update request.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setHalts((prev) => prev.map((h) => (h.studentId === studentId ? { ...h, status } : h)));
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not update request." });
    }
  };

  const triggerSos = (type: "BREAKDOWN" | "TRAFFIC" | "MEDICAL", label: string) => {
    if (!tripId) return;
    NativeAlert.alert(
      `Send ${label}?`,
      type === "TRAFFIC"
        ? "This notifies the transport office of the delay."
        : "This rings transport managers' phones immediately like an emergency call.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Send now",
          style: type === "TRAFFIC" ? "default" : "destructive",
          onPress: async () => {
            setSosBusy(true);
            setMsg(null);
            try {
              let coords: { latitude: number; longitude: number } | null = null;
              const perm = await Location.getForegroundPermissionsAsync();
              if (perm.granted) {
                const pos = await Location.getCurrentPositionAsync({
                  accuracy: Location.Accuracy.Balanced,
                }).catch(() => null);
                if (pos) coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
              }
              const res = await apiFetch("/api/crew/sos", {
                method: "POST",
                body: JSON.stringify({
                  tripId,
                  type,
                  note: sosNote.trim() || undefined,
                  ...(coords ? coords : {}),
                }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok || !data.success) throw new Error(data.error || "Could not send alert.");
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
              setSosNote("");
              setMsg({ ok: true, text: `${label} sent to the transport office.` });
            } catch (e) {
              setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not send alert." });
            } finally {
              setSosBusy(false);
            }
          },
        },
      ]
    );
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
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}

      <Card style={{ backgroundColor: colors.dangerSoft, borderColor: colors.dangerBorder, borderWidth: 1.5 }}>
        <Badge tone="red" dot>Emergency &amp; incidents</Badge>
        <Text style={[TYPE.body, { fontSize: 13, color: colors.foreground }]}>
          Medical and breakdown alerts ring transport managers loudly like a phone call.
        </Text>
        <Input
          value={sosNote}
          onChangeText={setSosNote}
          placeholder="Optional details (landmark, issue)…"
          maxLength={500}
        />
        <View style={styles.sosRow}>
          <Button
            variant="danger"
            size="lg"
            disabled={sosBusy || !tripId}
            label="Medical SOS"
            onPress={() => triggerSos("MEDICAL", "Medical SOS")}
            style={{ flex: 1, backgroundColor: "#991b1b", borderColor: "#991b1b" }}
          >
            <Text style={[TYPE.bodyStrong, { color: "#ffffff" }]}>Medical</Text>
          </Button>
          <Button
            variant="danger"
            size="lg"
            disabled={sosBusy || !tripId}
            onPress={() => triggerSos("BREAKDOWN", "Breakdown SOS")}
            style={{ flex: 1, backgroundColor: "#dc2626", borderColor: "#dc2626" }}
          >
            <Text style={[TYPE.bodyStrong, { color: "#ffffff" }]}>Breakdown</Text>
          </Button>
          <Button
            variant="secondary"
            size="lg"
            disabled={sosBusy || !tripId}
            onPress={() => triggerSos("TRAFFIC", "Traffic delay")}
            style={{ flex: 1, backgroundColor: colors.warningSoft, borderColor: colors.warningBorder }}
          >
            <Text style={[TYPE.bodyStrong, { color: colors.warning }]}>Traffic</Text>
          </Button>
        </View>
        {sosBusy ? <ActivityIndicator color={colors.danger} /> : null}
      </Card>

      <Card>
        <SectionTitle>Wait-for-me requests ({halts.length})</SectionTitle>
        {!halts.length ? (
          <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No active halt requests right now.</Text>
        ) : (
          halts.map((h) => (
            <View
              key={h.studentId}
              style={[styles.haltCard, { backgroundColor: colors.subtle, borderColor: colors.border }]}
            >
              <View style={styles.haltTop}>
                <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>
                  {h.studentName || "Student"}
                </Text>
                <Badge tone={h.status === "APPROVED" ? "green" : h.status === "REJECTED" ? "red" : "brand"}>
                  {h.status}
                </Badge>
              </View>
              <Text style={[TYPE.label, { color: colors.mutedForeground, fontVariant: ["tabular-nums"] }]}>
                GPS: {h.latitude.toFixed(4)}, {h.longitude.toFixed(4)}
              </Text>
              {h.status === "PENDING" ? (
                <View style={styles.sosRow}>
                  <Button
                    variant="success"
                    label="Wait"
                    onPress={() => void updateHalt(h.studentId, "APPROVED")}
                    style={{ flex: 1 }}
                  />
                  <Button
                    variant="danger"
                    label="Cannot wait"
                    onPress={() => void updateHalt(h.studentId, "REJECTED")}
                    style={{ flex: 1 }}
                  />
                </View>
              ) : h.status === "APPROVED" ? (
                <Button
                  variant="success"
                  label="Picked up / Done"
                  onPress={() => void updateHalt(h.studentId, "COMPLETED")}
                />
              ) : null}
            </View>
          ))
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  sosRow: { flexDirection: "row", gap: 8 },
  haltCard: {
    borderRadius: RADII.control,
    padding: 12,
    borderWidth: 1,
    gap: 8,
  },
  haltTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
});
