import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { Camera, QrCode, RefreshCw } from "lucide-react-native";
import QRCode from "react-native-qrcode-svg";
import { Alert, Badge, Button, Card, EmptyState, Segmented } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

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
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [mode, setMode] = useState<"pass" | "scan">("pass");

  const [pass, setPass] = useState<PassData | null>(null);
  const [colours, setColours] = useState<ColourFeed | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [bgShade, setBgShade] = useState("#ede9fe");
  const [bus, setBus] = useState<AssignedBus | null>(null);
  const [passError, setPassError] = useState<string | null>(null);
  const [loadingPass, setLoadingPass] = useState(false);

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
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <EmptyState
          icon={<QrCode size={26} color={colors.mutedForeground} />}
          title="Student boarding pass"
          description="Crew attendance scanner is available on the Duty tab."
        />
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
      <Segmented
        options={[
          { value: "pass", label: "Backup pass" },
          { value: "scan", label: "Scan bus QR" },
        ]}
        value={mode}
        onChange={setMode}
      />

      {mode === "pass" ? (
        <View style={[styles.passCard, { backgroundColor: bgShade }]}>
          <Badge tone="brand">Live boarding pass</Badge>
          <Text style={[TYPE.busHero, { color: "#0f172a" }]}>
            {bus?.busNumber ? `Bus ${bus.busNumber}` : "No bus assigned"}
          </Text>
          {bus?.shiftName ? <Text style={[TYPE.bodyStrong, { color: "#1e293b" }]}>{bus.shiftName}</Text> : null}

          <View style={styles.qrBox}>
            {loadingPass && !pass ? (
              <ActivityIndicator size="large" color="#7c3aed" />
            ) : pass ? (
              <QRCode value={JSON.stringify(pass)} size={212} backgroundColor="#ffffff" color="#0f172a" />
            ) : (
              <Text style={[TYPE.body, { color: "#475569", textAlign: "center" }]}>
                {passError || "Sign in while online to load your pass."}
              </Text>
            )}
          </View>

          <Text style={[TYPE.label, { color: "#1e293b", textAlign: "center" }]}>
            The background shade changes every second as an anti-screenshot check. Show this to the conductor.
          </Text>

          <Button
            variant="secondary"
            loading={loadingPass}
            onPress={() => void fetchPass()}
            icon={!loadingPass ? <RefreshCw size={16} color={colors.foreground} /> : undefined}
            label={loadingPass ? "Refreshing…" : "Refresh pass"}
            style={{ backgroundColor: "rgba(255,255,255,0.92)", borderColor: "rgba(15,23,42,0.18)" }}
          />
        </View>
      ) : (
        <Card style={{ alignItems: "center", gap: 14 }}>
          {!permission ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : !permission.granted ? (
            <EmptyState
              icon={<Camera size={26} color={colors.primary} />}
              title="Camera permission needed"
              description="Allow camera access to scan the QR code inside your bus."
              action={<Button label="Enable camera" onPress={() => void requestPermission()} />}
            />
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
              <Text style={[TYPE.body, { color: colors.mutedForeground, textAlign: "center" }]}>
                Point at the CampusFleet QR code inside the bus.
              </Text>
            </>
          )}

          {scanMsg ? (
            <Alert tone={scanMsg.ok ? "success" : "danger"} style={{ alignSelf: "stretch" }}>
              {scanMsg.text}
            </Alert>
          ) : null}
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 28 },
  center: { flex: 1, justifyContent: "center", padding: 20 },
  passCard: {
    borderRadius: 20,
    padding: 22,
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(15,23,42,0.14)",
  },
  qrBox: {
    backgroundColor: "#ffffff",
    padding: 18,
    borderRadius: RADII.card,
    minWidth: 248,
    minHeight: 248,
    justifyContent: "center",
    alignItems: "center",
    marginVertical: 4,
  },
  cameraWrap: {
    width: "100%",
    aspectRatio: 1,
    maxWidth: 380,
    borderRadius: RADII.card,
    overflow: "hidden",
    backgroundColor: "#000000",
  },
  camera: { flex: 1 },
});
