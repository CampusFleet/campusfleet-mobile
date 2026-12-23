import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert as NativeAlert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { Cpu, Radio, ShieldCheck, Trash2 } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, SectionTitle, Segmented } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

type TabKey = "settings" | "sources" | "devices" | "rfid";

interface SourceRow {
  busId: number;
  busNumber: number;
  locationSource: string;
}

interface GateDevice {
  id: string;
  device_mac: string;
  kind: string;
  busNumber: number | null;
  online: boolean;
  label?: string | null;
}

interface BusDevice {
  id: number;
  busNumber: number;
  rfidDeviceId?: string | null;
  gpsDeviceId?: string | null;
  isOnline?: boolean;
}

const SOURCE_MODES = ["AUTO", "MDVR", "PHONE", "HARDWARE"] as const;

export default function EngineerHardwareScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [tab, setTab] = useState<TabKey>("settings");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  // Boarding policy locks
  const [faceId, setFaceId] = useState(true);
  const [rfid, setRfid] = useState(true);
  const [staticQr, setStaticQr] = useState(true);

  // Data sources
  const [sources, setSources] = useState<SourceRow[]>([]);
  // Gate & ESP32 devices
  const [gateDevices, setGateDevices] = useState<GateDevice[]>([]);
  const [busDevices, setBusDevices] = useState<BusDevice[]>([]);
  const [pairMac, setPairMac] = useState("");
  const [pairBusId, setPairBusId] = useState("");
  const [issuedKey, setIssuedKey] = useState<string | null>(null);
  // RFID map
  const [studentId, setStudentId] = useState("");
  const [rfidUid, setRfidUid] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [setRes, gRes, dRes, srcRes] = await Promise.all([
        apiFetch("/api/fleet/settings").catch(() => null),
        apiFetch("/api/gate/devices").catch(() => null),
        apiFetch("/api/telematics/devices").catch(() => null),
        user?.role === "transport_engineer"
          ? apiFetch("/api/transport-admin/data-sources").catch(() => null)
          : Promise.resolve(null),
      ]);
      if (setRes?.ok) {
        const sData = await setRes.json().catch(() => ({}));
        const locks = sData?.settings?.validationLocks;
        if (locks) {
          setFaceId(Boolean(locks.faceId));
          setRfid(Boolean(locks.rfid));
          setStaticQr(Boolean(locks.staticQr));
        }
      }
      if (gRes?.ok) {
        const gData = await gRes.json().catch(() => ({}));
        setGateDevices(Array.isArray(gData.devices) ? (gData.devices as GateDevice[]) : []);
      }
      if (dRes?.ok) {
        const dData = await dRes.json().catch(() => ({}));
        setBusDevices(Array.isArray(dData.buses) ? (dData.buses as BusDevice[]) : []);
      }
      if (srcRes?.ok) {
        const srData = await srcRes.json().catch(() => ({}));
        setSources(Array.isArray(srData.rows) ? (srData.rows as SourceRow[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveLocks = async () => {
    if (!faceId && !rfid && !staticQr) {
      setMsg({ tone: "danger", text: "Keep at least one boarding method active." });
      return;
    }
    setMsg(null);
    const res = await apiFetch("/api/fleet/settings", {
      method: "POST",
      body: JSON.stringify({
        ...(user?.campusId ? { campusId: user.campusId } : {}),
        validationLocks: { faceId, rfid, staticQr },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      setMsg({ tone: "danger", text: data.error || data.message || "Could not save settings." });
      return;
    }
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setMsg({ tone: "success", text: "Boarding locks updated." });
  };

  const setBusSource = async (busId: number, locationSource: string) => {
    setMsg(null);
    const res = await apiFetch("/api/transport-admin/data-sources", {
      method: "PUT",
      body: JSON.stringify({ busId, locationSource }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      setMsg({ tone: "danger", text: data.error || "Could not update location source." });
      return;
    }
    setSources((prev) => prev.map((r) => (r.busId === busId ? { ...r, locationSource } : r)));
    setMsg({ tone: "success", text: `Updated source to ${locationSource}.` });
  };

  const pairDevice = async () => {
    setMsg(null);
    setIssuedKey(null);
    const busId = Number(pairBusId);
    if (!pairMac.trim() || !Number.isFinite(busId)) {
      setMsg({ tone: "danger", text: "Enter device MAC and numeric Bus ID." });
      return;
    }
    const res = await apiFetch("/api/gate/devices", {
      method: "POST",
      body: JSON.stringify({ mac: pairMac.trim(), busId, kind: "ESP32_RFID" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.deviceKey) {
      setMsg({ tone: "danger", text: data.error || "Pairing failed." });
      return;
    }
    setIssuedKey(String(data.deviceKey));
    setMsg({ tone: "success", text: `Paired to Bus ${data.busNumber}. Copy key below immediately.` });
    setPairMac("");
    void load();
  };

  const revokeDevice = (id: string, mac: string) => {
    NativeAlert.alert("Revoke device?", `Disconnect ${mac} immediately?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Revoke",
        style: "destructive",
        onPress: async () => {
          const res = await apiFetch(`/api/gate/devices?id=${encodeURIComponent(id)}`, { method: "DELETE" });
          if (res.ok) {
            setMsg({ tone: "success", text: "Device revoked." });
            void load();
          }
        },
      },
    ]);
  };

  const mapRfid = async () => {
    setMsg(null);
    if (!studentId.trim()) {
      setMsg({ tone: "danger", text: "Enter student ID." });
      return;
    }
    const res = await apiFetch("/api/telematics/rfid/map", {
      method: "POST",
      body: JSON.stringify({
        studentId: studentId.trim(),
        rfidCardId: rfidUid.trim() || null,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      setMsg({ tone: "danger", text: data.message || data.error || "Could not map RFID card." });
      return;
    }
    setMsg({ tone: "success", text: data.message || "RFID card updated." });
    setRfidUid("");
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
      <Segmented<TabKey>
        options={[
          { value: "settings", label: "Locks" },
          { value: "sources", label: "Sources" },
          { value: "devices", label: "ESP32" },
          { value: "rfid", label: "RFID" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
      {issuedKey ? (
        <Alert tone="warning" title="One-time device key (copy now)">
          {issuedKey}
        </Alert>
      ) : null}

      {loading && tab === "devices" && !gateDevices.length ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 24 }} />
      ) : tab === "settings" ? (
        <Card>
          <View style={styles.titleRow}>
            <ShieldCheck size={18} color={colors.primary} />
            <SectionTitle>Boarding validation locks</SectionTitle>
          </View>
          <View style={[styles.switchRow, { borderColor: colors.border }]}>
            <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>Face ID camera</Text>
            <Switch value={faceId} onValueChange={setFaceId} trackColor={{ true: colors.primary }} />
          </View>
          <View style={[styles.switchRow, { borderColor: colors.border }]}>
            <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>RFID smart card</Text>
            <Switch value={rfid} onValueChange={setRfid} trackColor={{ true: colors.primary }} />
          </View>
          <View style={[styles.switchRow, { borderColor: colors.border }]}>
            <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>Bus QR poster / screen</Text>
            <Switch value={staticQr} onValueChange={setStaticQr} trackColor={{ true: colors.primary }} />
          </View>
          <Button variant="primary" size="lg" block label="Save boarding locks" onPress={() => void saveLocks()} />
        </Card>
      ) : tab === "sources" ? (
        sources.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Radio size={26} color={colors.mutedForeground} />}
              title="No location sources"
              description="Data source settings are available to transport engineers for their assigned campus buses."
            />
          </Card>
        ) : (
          sources.map((s) => (
            <Card key={s.busId}>
              <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>Bus {s.busNumber}</Text>
              <View style={styles.chipRow}>
                {SOURCE_MODES.map((m) => (
                  <Button
                    key={m}
                    variant={s.locationSource === m ? "primary" : "secondary"}
                    label={m}
                    onPress={() => void setBusSource(s.busId, m)}
                    style={{ flex: 1, minWidth: 72, paddingHorizontal: 6 }}
                  />
                ))}
              </View>
            </Card>
          ))
        )
      ) : tab === "devices" ? (
        <>
          <Card>
            <View style={styles.titleRow}>
              <Cpu size={18} color={colors.primary} />
              <SectionTitle>Pair ESP32 reader</SectionTitle>
            </View>
            <Field label="Device MAC">
              <Input value={pairMac} onChangeText={setPairMac} placeholder="AA:BB:CC:DD:EE:FF" autoCapitalize="characters" />
            </Field>
            <Field label="Bus ID (numeric)">
              <Input value={pairBusId} onChangeText={setPairBusId} placeholder="e.g. 4" keyboardType="number-pad" />
            </Field>
            <Button variant="primary" label="Pair & generate key" onPress={() => void pairDevice()} />
          </Card>

          {gateDevices.map((d) => (
            <Card key={d.id}>
              <View style={styles.titleRow}>
                <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>{d.device_mac}</Text>
                <Badge tone={d.online ? "green" : "neutral"} dot={d.online}>
                  {d.online ? "Online" : "Offline"}
                </Badge>
              </View>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                {[d.kind, d.busNumber != null ? `Bus ${d.busNumber}` : null, d.label].filter(Boolean).join(" · ")}
              </Text>
              <Button
                variant="danger"
                label="Revoke"
                icon={<Trash2 size={15} color={colors.danger} />}
                onPress={() => revokeDevice(d.id, d.device_mac)}
              />
            </Card>
          ))}

          {busDevices.length > 0 ? (
            <Card>
              <SectionTitle>Fleet readers ({busDevices.length})</SectionTitle>
              {busDevices.slice(0, 20).map((b) => (
                <View key={b.id} style={[styles.switchRow, { borderColor: colors.border }]}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Bus {b.busNumber}</Text>
                  <Text style={[TYPE.label, { flex: 1, textAlign: "right", color: colors.mutedForeground }]}>
                    {b.rfidDeviceId || "No RFID"}
                  </Text>
                </View>
              ))}
            </Card>
          ) : null}
        </>
      ) : (
        <Card>
          <SectionTitle>Pair or unlink student RFID card</SectionTitle>
          <Field label="Student ID or user ID">
            <Input value={studentId} onChangeText={setStudentId} placeholder="Student UUID or ID" autoCapitalize="none" />
          </Field>
          <Field label="RFID card UID" hint="Leave empty to unlink the current card.">
            <Input value={rfidUid} onChangeText={setRfidUid} placeholder="23BDEB2C" autoCapitalize="characters" />
          </Field>
          <Button variant="primary" size="lg" block label="Save RFID mapping" onPress={() => void mapRfid()} />
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 48,
    borderBottomWidth: 1,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
