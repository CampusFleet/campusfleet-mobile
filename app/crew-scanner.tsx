import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams } from "expo-router";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";

export default function CrewScannerScreen() {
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
      <View style={styles.card}>
        <Text style={styles.kicker}>
          {busNumber ? `BUS ${busNumber} · PASS SCANNER` : "CREW PASS SCANNER"}
        </Text>

        {!permission ? (
          <ActivityIndicator size="large" color={BRAND_COLOR} />
        ) : !permission.granted ? (
          <View style={styles.permBox}>
            <Text style={styles.title}>Camera access required</Text>
            <Text style={styles.muted}>Enable camera access to scan student rotating QR passes.</Text>
            <Pressable onPress={() => void requestPermission()} style={styles.primaryBtn}>
              <Text style={styles.primaryText}>Enable camera</Text>
            </Pressable>
          </View>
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
          <View style={[styles.resultBox, result.ok ? styles.okBox : styles.errBox]}>
            <Text style={[styles.resultTitle, result.ok ? styles.okText : styles.errText]}>
              {result.title}
            </Text>
            <Text style={[styles.resultDetail, result.ok ? styles.okText : styles.errText]}>
              {result.detail}
            </Text>
          </View>
        ) : (
          <Text style={styles.muted}>Scan a student&apos;s live rotating boarding pass QR.</Text>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Manual student ID lookup</Text>
        <View style={styles.manualRow}>
          <TextInput
            value={manualId}
            onChangeText={setManualId}
            placeholder="Student ID code…"
            placeholderTextColor="#9ca3af"
            autoCapitalize="none"
            style={styles.input}
          />
          <Pressable
            disabled={busy || !manualId.trim()}
            onPress={() => void verify(manualId)}
            style={styles.verifyBtn}
          >
            <Text style={styles.verifyText}>Verify</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  kicker: { fontSize: 11, fontWeight: "800", color: BRAND_COLOR, letterSpacing: 0.6 },
  title: { fontSize: 18, fontWeight: "800", color: "#111827", textAlign: "center" },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: "#111827" },
  muted: { fontSize: 13, color: "#6b7280", textAlign: "center" },
  permBox: { alignItems: "center", gap: 10, paddingVertical: 16 },
  cameraWrap: {
    width: "100%",
    maxWidth: 380,
    aspectRatio: 1,
    alignSelf: "center",
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#111827",
  },
  camera: { flex: 1 },
  primaryBtn: { backgroundColor: BRAND_COLOR, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 12 },
  primaryText: { color: "#ffffff", fontWeight: "700", fontSize: 14 },
  resultBox: { borderRadius: 12, padding: 14, borderWidth: 1, gap: 3 },
  okBox: { backgroundColor: "#ecfdf5", borderColor: "#6ee7b7" },
  errBox: { backgroundColor: "#fef2f2", borderColor: "#fecaca" },
  resultTitle: { fontSize: 16, fontWeight: "800" },
  resultDetail: { fontSize: 13, fontWeight: "600" },
  okText: { color: "#065f46" },
  errText: { color: "#b91c1c" },
  manualRow: { flexDirection: "row", gap: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#111827",
    backgroundColor: "#f9fafb",
  },
  verifyBtn: { backgroundColor: BRAND_COLOR, borderRadius: 10, paddingHorizontal: 16, justifyContent: "center" },
  verifyText: { color: "#ffffff", fontWeight: "700", fontSize: 14 },
});
