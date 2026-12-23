import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams } from "expo-router";
import { Camera } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Input, SectionTitle } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

export default function CrewScannerScreen() {
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const params = useLocalSearchParams<{ tripId?: string; busId?: string; busNumber?: string }>();
  const tripId = typeof params.tripId === "string" ? params.tripId : undefined;
  const busId = typeof params.busId === "string" ? params.busId : undefined;
  const busNumber = typeof params.busNumber === "string" ? params.busNumber : undefined;

  const [permission, requestPermission] = useCameraPermissions();
  const [manualId, setManualId] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; title: string; detail: string } | null>(null);

  const verify = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await apiFetch("/api/boarding/scan", {
        method: "POST",
        body: JSON.stringify({
          rawCode: clean,
          ...(tripId ? { tripId } : {}),
          ...(busId ? { busId: Number(busId) || busId } : {}),
          action: "CONFIRM_BOARDING",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        const studentName = data.student?.fullName || data.studentName || "Rider verified";
        const seat = data.seat || data.assignedSeat || data.student?.seat;
        setResult({
          ok: true,
          title: studentName,
          detail: seat ? `Boarded · Seat ${seat}` : data.message || "Boarding confirmed.",
        });
      } else {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setResult({
          ok: false,
          title: data.studentName || data.status || "Denied",
          detail: data.message || data.error || "Could not verify pass.",
        });
      }
    } catch (e) {
      setResult({
        ok: false,
        title: "Network error",
        detail: e instanceof Error ? e.message : "Could not reach server.",
      });
    } finally {
      setTimeout(() => setBusy(false), 1800);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
    >
      <Card>
        <Badge tone="brand">
          {busNumber ? `Bus ${busNumber} · Pass scanner` : "Crew pass scanner"}
        </Badge>

        {!permission ? (
          <ActivityIndicator size="large" color={colors.primary} />
        ) : !permission.granted ? (
          <EmptyState
            icon={<Camera size={26} color={colors.primary} />}
            title="Camera access required"
            description="Enable camera access to scan student rotating QR passes."
            action={<Button label="Enable camera" onPress={() => void requestPermission()} />}
          />
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={busy ? undefined : (e) => void verify(e.data)}
            />
          </View>
        )}

        {result ? (
          <Alert tone={result.ok ? "success" : "danger"} title={result.title}>
            {result.detail}
          </Alert>
        ) : (
          <Text style={[TYPE.body, { fontSize: 13, color: colors.mutedForeground, textAlign: "center" }]}>
            Scan a student&apos;s live rotating boarding pass QR.
          </Text>
        )}
      </Card>

      <Card>
        <SectionTitle>Manual student ID lookup</SectionTitle>
        <View style={styles.manualRow}>
          <Input
            value={manualId}
            onChangeText={setManualId}
            placeholder="Student ID code…"
            autoCapitalize="none"
            style={{ flex: 1 }}
          />
          <Button
            variant="primary"
            disabled={busy || !manualId.trim()}
            label="Verify"
            onPress={() => void verify(manualId)}
          />
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  cameraWrap: {
    width: "100%",
    maxWidth: 380,
    aspectRatio: 1,
    alignSelf: "center",
    borderRadius: RADII.card,
    overflow: "hidden",
    backgroundColor: "#000000",
  },
  camera: { flex: 1 },
  manualRow: { flexDirection: "row", gap: 8, alignItems: "center" },
});
