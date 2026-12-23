/**
 * Take photos with the camera and upload them (repair defects, work done, bills). The app has no photo-library
 * picker in its dependencies, so photos come from the camera (expo-camera, already in the app for scanning).
 */
import { useRef, useState } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Camera, X } from "lucide-react-native";
import { Alert, Button, IconButton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { errorText } from "./ui";

export function PhotoCapture({
  label,
  urls,
  onChange,
  upload,
  max = 6,
}: {
  label: string;
  urls: string[];
  onChange: (urls: string[]) => void;
  upload: (localUri: string) => Promise<string>;
  max?: number;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onShot = async (uri: string) => {
    setOpen(false);
    setUploading(true);
    setError(null);
    try {
      const url = await upload(uri);
      onChange([...urls, url]);
    } catch (e) {
      setError(errorText(e, "Could not upload the photo."));
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={{ gap: SPACING.sm }}>
      <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>{label}</Text>
      {urls.length > 0 ? <PhotoStrip urls={urls} onRemove={(i) => onChange(urls.filter((_, j) => j !== i))} /> : null}
      <Button
        variant="secondary"
        label={uploading ? "Uploading photo" : urls.length ? "Take another photo" : "Take photo"}
        loading={uploading}
        disabled={urls.length >= max}
        icon={<Camera size={16} color={colors.foreground} />}
        onPress={() => setOpen(true)}
      />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {open ? <CameraSheet onClose={() => setOpen(false)} onShot={onShot} /> : null}
    </View>
  );
}

/** Thumbnails; tap to see full size, optional remove button. */
export function PhotoStrip({ urls, onRemove }: { urls: string[]; onRemove?: (index: number) => void }) {
  const { colors } = useTheme();
  const [viewing, setViewing] = useState<string | null>(null);
  return (
    <>
      <View style={styles.strip}>
        {urls.map((u, i) => (
          <View key={`${u}-${i}`}>
            <Pressable accessibilityRole="imagebutton" accessibilityLabel={`Photo ${i + 1}, open full size`} onPress={() => setViewing(u)}>
              <Image source={{ uri: u }} style={[styles.thumb, { borderColor: colors.border, backgroundColor: colors.subtle }]} />
            </Pressable>
            {onRemove ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove photo ${i + 1}`}
                hitSlop={10}
                onPress={() => onRemove(i)}
                style={[styles.remove, { backgroundColor: colors.danger }]}
              >
                <X size={14} color="#fff" />
              </Pressable>
            ) : null}
          </View>
        ))}
      </View>
      <Modal visible={viewing !== null} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <View style={[styles.viewer, { backgroundColor: colors.overlay }]}>
          {viewing ? <Image source={{ uri: viewing }} style={styles.full} resizeMode="contain" accessibilityLabel="Photo" /> : null}
          <IconButton label="Close photo" icon={<X size={20} color={colors.foreground} />} onPress={() => setViewing(null)} style={styles.close} />
        </View>
      </Modal>
    </>
  );
}

function CameraSheet({ onClose, onShot }: { onClose: () => void; onShot: (uri: string) => void }) {
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const ref = useRef<CameraView | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  const shoot = async () => {
    if (!ref.current || busy) return;
    setBusy(true);
    try {
      const pic = await ref.current.takePictureAsync({ quality: 0.6 });
      if (pic?.uri) onShot(pic.uri);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {!permission ? null : !permission.granted ? (
          <View style={[styles.center, { backgroundColor: colors.background }]}>
            <Text style={[TYPE.sectionTitle, { color: colors.foreground, textAlign: "center" }]}>Camera access is off</Text>
            <Text style={[TYPE.body, { color: colors.mutedForeground, textAlign: "center" }]}>Allow the camera to photograph the defect, the work done or the bill.</Text>
            {permission.canAskAgain ? <Button label="Allow camera" onPress={() => void requestPermission()} /> : <Text style={[TYPE.body, { color: colors.foreground, textAlign: "center" }]}>Turn on camera access for CampusFleet Staff in the phone settings.</Text>}
            <Button variant="secondary" label="Close" onPress={onClose} />
          </View>
        ) : (
          <>
            <CameraView ref={ref} style={{ flex: 1 }} facing="back" onCameraReady={() => setReady(true)} />
            <View style={styles.controls}>
              <Button variant="secondary" label="Cancel" onPress={onClose} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Take photo"
                disabled={!ready || busy}
                onPress={shoot}
                style={({ pressed }) => [styles.shutter, { opacity: !ready || busy ? 0.5 : pressed ? 0.8 : 1 }]}
              >
                <View style={styles.shutterInner} />
              </Pressable>
              <View style={{ width: 88 }} />
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  thumb: { width: 76, height: 76, borderRadius: RADII.control, borderWidth: 1 },
  remove: { position: "absolute", top: -6, right: -6, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  viewer: { flex: 1, alignItems: "center", justifyContent: "center", padding: SPACING.lg },
  full: { width: "100%", height: "80%" },
  close: { position: "absolute", top: 56, right: 20 },
  center: { flex: 1, alignItems: "stretch", justifyContent: "center", gap: SPACING.md, padding: SPACING.xl },
  controls: { position: "absolute", bottom: 40, left: 0, right: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-around" },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: "#fff" },
});
