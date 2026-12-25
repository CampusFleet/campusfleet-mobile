/**
 * Live camera for the fuel bill (expo-camera `CameraView`, rear camera only, no gallery or file picker).
 * The shutter takes the JPEG (quality stepped down until ≤ 2 MB, base64) and the phone location at the same
 * moment (`captureBill`). Location missing → the message stays here with "Open settings" when it cannot ask again.
 */
import { useRef, useState } from "react";
import { Linking, Modal, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Camera, X } from "lucide-react-native";
import { Button, IconButton } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { pickPictureSize } from "@/features/transport-admin/components/CameraCapture";
import { captureFix } from "./api";
import { CAPTURE_ERROR_TEXT, captureBill } from "./capture";
import { FUEL_BILL_COPY, refusalText, type CapturedBill } from "./logic";

/** Bills have small print: prefer a picture at least 1600 px on the long side (still well under 2 MB as JPEG). */
const MIN_BILL_PX = 1600;

export function BillCamera({ open, onClose, onCaptured }: { open: boolean; onClose: () => void; onCaptured: (p: CapturedBill) => void }) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const ref = useRef<CameraView | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [size, setSize] = useState<string | undefined>(undefined);
  const [error, setError] = useState<{ text: string; settings: boolean } | null>(null);

  const take = async () => {
    if (!ref.current || !ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await captureBill((quality) => ref.current!.takePictureAsync({ quality, base64: true, shutterSound: false }), captureFix);
      if (r.ok) onCaptured(r.photo);
      else if (r.reason === "LOCATION_NEEDED") setError({ text: refusalText("LOCATION_NEEDED"), settings: !r.canAskAgain });
      else setError({ text: CAPTURE_ERROR_TEXT[r.reason], settings: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <View style={[styles.wrap, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.head}>
          <IconButton label="Close camera" variant="ghost" icon={<X size={22} color="#ffffff" />} onPress={onClose} />
          <Text style={[TYPE.sectionTitle, { color: "#ffffff", flex: 1 }]} accessibilityRole="header">
            {FUEL_BILL_COPY.cameraTitle}
          </Text>
        </View>
        {!permission ? null : !permission.granted ? (
          <View style={styles.center}>
            <Text style={[TYPE.body, { color: "#ffffff", textAlign: "center" }]}>CampusFleet Staff needs the camera to take the bill photo. Only a live photo is accepted.</Text>
            <Button
              label={permission.canAskAgain ? "Allow camera" : "Open settings"}
              onPress={() => (permission.canAskAgain ? void requestPermission() : void Linking.openSettings())}
            />
          </View>
        ) : (
          <View style={styles.preview}>
            {open ? (
              <CameraView
                ref={ref}
                style={StyleSheet.absoluteFill}
                facing="back"
                mode="picture"
                pictureSize={size}
                onCameraReady={async () => {
                  setReady(true);
                  try {
                    const sizes = (await ref.current?.getAvailablePictureSizesAsync()) || [];
                    setSize(pickPictureSize(sizes, MIN_BILL_PX));
                  } catch {
                    /* keep the default size */
                  }
                }}
              />
            ) : null}
          </View>
        )}
        {error ? (
          <View style={{ gap: 8 }}>
            <Text style={[TYPE.bodyStrong, { color: "#fecdd3", textAlign: "center" }]}>{error.text}</Text>
            {error.settings ? <Button variant="secondary" label="Open settings" onPress={() => void Linking.openSettings()} /> : null}
          </View>
        ) : null}
        {permission?.granted ? (
          <Button size="lg" label={FUEL_BILL_COPY.takePhoto} icon={<Camera size={20} color="#ffffff" />} loading={busy} disabled={!ready} onPress={() => void take()} />
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: "#000000", paddingHorizontal: 16, gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  preview: { flex: 1, borderRadius: 16, overflow: "hidden", backgroundColor: "#111111" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
});
