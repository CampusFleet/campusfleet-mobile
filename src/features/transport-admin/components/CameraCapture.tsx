/**
 * Take one photo with the phone camera (expo-camera): student pass photo, repair proof. Uses a small picture
 * size when the device offers one so uploads stay light, and returns the file URI plus base64 JPEG.
 */
import { useRef, useState } from "react";
import { Modal, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions, type CameraType } from "expo-camera";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Camera, RefreshCw, X } from "lucide-react-native";
import { Button, IconButton } from "@/components/ui";
import { TYPE } from "@/constants/theme";

export interface CapturedPhoto {
  uri: string;
  base64: string;
  width: number;
  height: number;
}

/** Smallest offered size that is still at least `min` px wide ("1280x720", "640x480" …). */
export function pickPictureSize(sizes: string[], min = 640): string | undefined {
  const parsed = sizes
    .map((s) => {
      const m = /^(\d+)x(\d+)$/.exec(s);
      return m ? { s, w: Math.max(Number(m[1]), Number(m[2])) } : null;
    })
    .filter((x): x is { s: string; w: number } => Boolean(x))
    .sort((a, b) => a.w - b.w);
  return (parsed.find((p) => p.w >= min) || parsed[parsed.length - 1])?.s;
}

export function CameraCapture({
  open,
  title,
  facing: initialFacing = "back",
  onClose,
  onCaptured,
}: {
  open: boolean;
  title: string;
  facing?: CameraType;
  onClose: () => void;
  onCaptured: (p: CapturedPhoto) => void;
}) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const ref = useRef<CameraView | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [size, setSize] = useState<string | undefined>(undefined);
  const [facing, setFacing] = useState<CameraType>(initialFacing);
  const [error, setError] = useState<string | null>(null);
  const take = async () => {
    if (!ref.current || !ready) return;
    setBusy(true);
    setError(null);
    try {
      const p = await ref.current.takePictureAsync({ quality: 0.6, base64: true, shutterSound: false });
      if (!p?.base64) throw new Error("No picture");
      onCaptured({ uri: p.uri, base64: p.base64, width: p.width, height: p.height });
    } catch {
      setError("Could not take the photo. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <View style={[styles.wrap, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.head}>
          <IconButton label="Close camera" variant="ghost" icon={<X size={22} color="#ffffff" />} onPress={onClose} />
          <Text style={[TYPE.sectionTitle, { color: "#ffffff", flex: 1 }]}>{title}</Text>
          <IconButton label="Switch camera" variant="ghost" icon={<RefreshCw size={20} color="#ffffff" />} onPress={() => setFacing((f) => (f === "back" ? "front" : "back"))} />
        </View>
        {!permission ? null : !permission.granted ? (
          <View style={styles.center}>
            <Text style={[TYPE.body, { color: "#ffffff", textAlign: "center" }]}>CampusFleet Staff needs the camera to take this photo.</Text>
            <Button label="Allow camera" onPress={() => void requestPermission()} />
          </View>
        ) : (
          <View style={styles.preview}>
            {open ? (
              <CameraView
                ref={ref}
                style={StyleSheet.absoluteFill}
                facing={facing}
                pictureSize={size}
                onCameraReady={async () => {
                  setReady(true);
                  try {
                    const sizes = (await ref.current?.getAvailablePictureSizesAsync()) || [];
                    setSize(pickPictureSize(sizes));
                  } catch {
                    /* keep the default size */
                  }
                }}
              />
            ) : null}
          </View>
        )}
        {error ? <Text style={[TYPE.bodyStrong, { color: "#fecdd3", textAlign: "center" }]}>{error}</Text> : null}
        {permission?.granted ? <Button size="lg" label="Take photo" icon={<Camera size={20} color="#ffffff" />} loading={busy} disabled={!ready} onPress={take} /> : null}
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
