import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import QRCode from "react-native-qrcode-svg";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";

interface PassData {
  type: string;
  studentId: string;
  window: number;
  sig: string;
  refreshInMs: number;
}

interface ColourFeed {
  serverNow: number;
  from: number;
  colours: string[];
}

interface AssignedBus {
  busNumber: number | null;
  shiftName: string | null;
}

function parseBusQr(raw: string): { busId: string; rollingPayload?: string; rollingToken?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      const busId = obj.busId ?? obj.bus_id ?? obj.b;
      if (busId != null) {
        return {
          busId: String(busId),
          ...(typeof obj.rollingPayload === "string" ? { rollingPayload: obj.rollingPayload } : {}),
          ...(typeof obj.rollingToken === "string" ? { rollingToken: obj.rollingToken } : {}),
        };
      }
    } catch {
      return null;
    }
  }
  const urlMatch = trimmed.match(/[?&]busId=([A-Za-z0-9_-]+)/i);
  if (urlMatch) return { busId: urlMatch[1] };
  const numMatch = trimmed.match(/^(?:bus[-_\s]*)?(\d+)$/i);
  if (numMatch) return { busId: numMatch[1] };
  return null;
}

export default function PassScreen() {
  const { user } = useAuth();
  const { contentMaxWidth } = useResponsiveLayout();
  const [mode, setMode] = useState<"pass" | "scan">("pass");

  // My Pass state
  const [pass, setPass] = useState<PassData | null>(null);
  const [colours, setColours] = useState<ColourFeed | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [bgShade, setBgShade] = useState("#ede9fe");
  const [bus, setBus] = useState<AssignedBus | null>(null);
  const [passError, setPassError] = useState<string | null>(null);
  const [loadingPass, setLoadingPass] = useState(false);

  // Scanner state
  const [permission, requestPermission] = useCameraPermissions();
  const [scanBusy, setScanBusy] = useState(false);
  const [scanMsg, setScanMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const fetchPass = useCallback(async () => {
    if (user?.role !== "student") return;
    setLoadingPass(true);
    setPassError(null);
    try {
      const res = await apiFetch("/api/students/pass-token");
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.pass) {
        throw new Error(data.error || "Could not load your pass.");
      }
      setPass(data.pass as PassData);
      setBus((data.bus ?? null) as AssignedBus | null);
      if (data.colours?.colours?.length) {
        setColours(data.colours as ColourFeed);
        setClockOffsetMs(Number(data.colours.serverNow) - Date.now());
      }
    } catch (e) {
      setPassError(e instanceof Error ? e.message : "Could not load your pass.");
    } finally {
      setLoadingPass(false);
    }
  }, [user?.role]);

  useEffect(() => {
    if (mode !== "pass") return;
    void fetchPass();
    const refreshTimer = setInterval(() => void fetchPass(), 45_000);
    return () => clearInterval(refreshTimer);
  }, [mode, fetchPass]);

  useEffect(() => {
    if (!colours?.colours?.length) return;
    const tick = () => {
      const serverSec = Math.floor((Date.now() + clockOffsetMs) / 1000);
      const idx = serverSec - colours.from;
      if (idx >= 0 && idx < colours.colours.length) {
        setBgShade(colours.colours[idx]);
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [colours, clockOffsetMs]);

  const handleBarcodeScanned = async ({ data }: { data: string }) => {
    if (scanBusy) return;
    const parsed = parseBusQr(data);
    if (!parsed) {
      setScanMsg({ ok: false, text: "Not a valid CampusFleet bus QR code." });
      return;
    }
    setScanBusy(true);
    setScanMsg(null);
    try {
      let coords: { latitude: number; longitude: number } | null = null;
      const locPerm = await Location.requestForegroundPermissionsAsync();
      if (locPerm.granted) {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
        if (pos) coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      }

      const res = await apiFetch("/api/students/board-self-service", {
        method: "POST",
        body: JSON.stringify({
          busId: parsed.busId,
          ...(parsed.rollingPayload ? { rollingPayload: parsed.rollingPayload } : {}),
          ...(parsed.rollingToken ? { rollingToken: parsed.rollingToken } : {}),
          ...(coords ? coords : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.success) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setScanMsg({ ok: false, text: body.message || body.error || "Could not verify boarding." });
        return;
      }
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setScanMsg({
        ok: true,
        text: body.seatId
          ? `Boarded! Your seat is ${body.seatId}.`
          : body.message || "Attendance verified. Welcome on board!",
      });
    } catch (e) {
      setScanMsg({ ok: false, text: e instanceof Error ? e.message : "Network error." });
    } finally {
      setTimeout(() => setScanBusy(false), 2500);
    }
  };

  if (user?.role !== "student") {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTitle}>Student boarding pass</Text>
        <Text style={styles.muted}>Crew attendance is available on the Duty tab.</Text>
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
    >
      <View style={styles.segment}>
        <Pressable onPress={() => setMode("pass")} style={[styles.segBtn, mode === "pass" && styles.segActive]}>
          <Text style={[styles.segText, mode === "pass" && styles.segTextActive]}>My Pass</Text>
        </Pressable>
        <Pressable onPress={() => setMode("scan")} style={[styles.segBtn, mode === "scan" && styles.segActive]}>
          <Text style={[styles.segText, mode === "scan" && styles.segTextActive]}>Scan Bus QR</Text>
        </Pressable>
      </View>

      {mode === "pass" ? (
        <View style={[styles.passCard, { backgroundColor: bgShade }]}>
          <Text style={styles.passKicker}>LIVE BOARDING PASS</Text>
          <Text style={styles.passBus}>
            {bus?.busNumber ? `Bus ${bus.busNumber}` : "No bus assigned right now"}
          </Text>
          {bus?.shiftName ? <Text style={styles.passShift}>{bus.shiftName}</Text> : null}

          <View style={styles.qrBox}>
            {loadingPass && !pass ? (
              <ActivityIndicator size="large" color={BRAND_COLOR} />
            ) : pass ? (
              <QRCode value={JSON.stringify(pass)} size={210} backgroundColor="#ffffff" color="#111827" />
            ) : (
              <Text style={styles.muted}>{passError || "Sign in while online to load your pass."}</Text>
            )}
          </View>

          <Text style={styles.passNote}>
            The background shade changes every second as an anti-screenshot check. Show this to the conductor.
          </Text>

          <Pressable onPress={() => void fetchPass()} style={styles.refreshBtn}>
            <Text style={styles.refreshText}>{loadingPass ? "Refreshing…" : "Refresh pass"}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.scanCard}>
          {!permission ? (
            <ActivityIndicator size="large" color={BRAND_COLOR} />
          ) : !permission.granted ? (
            <>
              <Text style={styles.emptyTitle}>Camera permission needed</Text>
              <Text style={styles.muted}>Allow camera access to scan the QR code inside your bus.</Text>
              <Pressable onPress={() => void requestPermission()} style={styles.primaryBtn}>
                <Text style={styles.primaryText}>Enable camera</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.cameraWrap}>
                <CameraView
                  style={styles.camera}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                  onBarcodeScanned={scanBusy ? undefined : (e) => void handleBarcodeScanned(e)}
                />
              </View>
              <Text style={styles.muted}>Point at the CampusFleet QR code on the bus.</Text>
            </>
          )}

          {scanMsg ? (
            <View style={[styles.msgBox, scanMsg.ok ? styles.okBox : styles.errBox]}>
              <Text style={[styles.msgText, scanMsg.ok ? styles.okText : styles.errText]}>
                {scanMsg.text}
              </Text>
            </View>
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 28 },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 28, gap: 8 },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: "#111827", textAlign: "center" },
  muted: { fontSize: 13, color: "#4b5563", textAlign: "center", lineHeight: 19 },
  segment: {
    flexDirection: "row",
    backgroundColor: "#e5e7eb",
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segBtn: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: "center" },
  segActive: { backgroundColor: "#ffffff" },
  segText: { fontSize: 14, fontWeight: "700", color: "#4b5563" },
  segTextActive: { color: BRAND_COLOR },
  passCard: {
    borderRadius: 22,
    padding: 22,
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(17,24,39,0.12)",
  },
  passKicker: { fontSize: 12, fontWeight: "800", color: "#111827", letterSpacing: 1 },
  passBus: { fontSize: 28, fontWeight: "900", color: "#111827" },
  passShift: { fontSize: 14, fontWeight: "700", color: "#1f2937" },
  qrBox: {
    backgroundColor: "#ffffff",
    padding: 18,
    borderRadius: 18,
    minWidth: 246,
    minHeight: 246,
    justifyContent: "center",
    alignItems: "center",
    marginVertical: 6,
  },
  passNote: { fontSize: 12, color: "#1f2937", textAlign: "center", lineHeight: 17 },
  refreshBtn: {
    backgroundColor: "rgba(17,24,39,0.9)",
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginTop: 4,
  },
  refreshText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
  scanCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    alignItems: "center",
  },
  cameraWrap: { width: "100%", aspectRatio: 1, maxWidth: 380, borderRadius: 16, overflow: "hidden", backgroundColor: "#111827" },
  camera: { flex: 1 },
  primaryBtn: { backgroundColor: BRAND_COLOR, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 12 },
  primaryText: { color: "#ffffff", fontWeight: "700", fontSize: 14 },
  msgBox: { width: "100%", borderRadius: 12, padding: 12, borderWidth: 1 },
  okBox: { backgroundColor: "#ecfdf5", borderColor: "#6ee7b7" },
  errBox: { backgroundColor: "#fef2f2", borderColor: "#fecaca" },
  msgText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  okText: { color: "#065f46" },
  errText: { color: "#b91c1c" },
});
