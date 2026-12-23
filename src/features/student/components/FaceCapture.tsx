/**
 * Live camera capture for onboarding (web: LiveFaceCapture). Front camera only, no file upload.
 *
 * mode "photo": the student frames their face, takes the picture, reviews it (Use / Retake); it is saved through
 *   POST /api/students/portrait (server stores it behind /api/biometrics/portrait, locked once the pass is paid).
 * mode "faceid" (only with consent): GET /api/biometrics/challenge gives the side to turn to first; the student
 *   takes six guided frames (straight → challenge side → other side → up → down → straight). They are never
 *   shown and go to /api/biometrics/enroll-v2, which checks liveness, same person and the head turn order.
 *
 * The web checks framing with an on-device face model before each shot; the app has no face model, so each step
 * is a prompted shutter press and the server's pose and liveness checks decide (it rejects wrong or blurry frames).
 * Pictures are taken at a small size (≤ 600 KB each, the server's limit).
 */
import { useRef, useState } from "react";
import { Image, Linking, Modal, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { Camera, X } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Button, IconButton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { CONSENT_VERSION } from "../consent";
import { faceSteps, pickPictureSize, type Side } from "./FaceCaptureLogic";

export type CaptureMode = "photo" | "faceid";

const MAX_B64 = 800_000;

export function FaceCapture({
  open,
  mode,
  append,
  onClose,
  onDone,
}: {
  open: boolean;
  mode: CaptureMode;
  /** Face ID: add another look (glasses on/off) instead of replacing. */
  append?: boolean;
  onClose: () => void;
  onDone: (r: { photoUrl?: string; preview?: string; faceId?: boolean }) => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [size, setSize] = useState<string | undefined>();
  const [review, setReview] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<{ token: string; turn: Side } | null>(null);
  const [frames, setFrames] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setReview(null);
    setFrames([]);
    setChallenge(null);
    setError(null);
    setReady(false);
    setBusy(false);
  };
  const close = () => {
    reset();
    onClose();
  };

  const onReady = async () => {
    setReady(true);
    try {
      const sizes = (await cam.current?.getAvailablePictureSizesAsync()) ?? [];
      setSize(pickPictureSize(sizes));
    } catch {
      /* default size */
    }
    if (mode === "faceid" && !challenge) {
      try {
        const d = await api.get<{ token: string; turn: Side }>("/api/biometrics/challenge");
        setChallenge({ token: d.token, turn: d.turn === "LEFT" ? "LEFT" : "RIGHT" });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not start Face ID. Please try again.");
      }
    }
  };

  const shoot = async (): Promise<string | null> => {
    const pic = await cam.current?.takePictureAsync({ base64: true, quality: 0.55, shutterSound: false });
    if (!pic?.base64) throw new Error("The camera did not return a picture. Try again.");
    if (pic.base64.length > MAX_B64) throw new Error("The picture is too large. Hold the phone a little further away and try again.");
    return `data:image/jpeg;base64,${pic.base64}`;
  };

  const takePhoto = async () => {
    setBusy(true);
    setError(null);
    try {
      setReview(await shoot());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not take the picture.");
    } finally {
      setBusy(false);
    }
  };

  const savePhoto = async () => {
    if (!review) return;
    setBusy(true);
    setError(null);
    try {
      const d = await api.post<{ photoUrl: string }>("/api/students/portrait", { portrait: review });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onDone({ photoUrl: d.photoUrl, preview: review });
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your photo. Please try again.");
      setBusy(false);
    }
  };

  const takeFrame = async () => {
    if (!challenge) return;
    setBusy(true);
    setError(null);
    try {
      const f = await shoot();
      const next = [...frames, f!];
      setFrames(next);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (next.length === 6) {
        await api.post("/api/biometrics/enroll-v2", {
          consentGiven: true,
          consentVersion: CONSENT_VERSION,
          challenge: challenge.token,
          frames: next,
          ...(append ? { mode: "add" } : {}),
        });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        onDone({ faceId: true });
        close();
        return;
      }
      setBusy(false);
    } catch (e) {
      // A failed check needs a fresh challenge and a fresh set of frames.
      setFrames([]);
      setChallenge(null);
      setError(e instanceof Error ? e.message : "Face ID setup failed. Please try again.");
      setBusy(false);
    }
  };

  const restartFaceId = async () => {
    setError(null);
    setFrames([]);
    try {
      const d = await api.get<{ token: string; turn: Side }>("/api/biometrics/challenge");
      setChallenge({ token: d.token, turn: d.turn === "LEFT" ? "LEFT" : "RIGHT" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start Face ID. Please try again.");
    }
  };

  const steps = challenge ? faceSteps(challenge.turn) : [];
  const prompt = mode === "photo" ? (review ? "Check your photo" : "Centre your face in the oval, then take the photo") : challenge ? steps[frames.length] : error ? "Face ID needs a new start" : "Starting Face ID…";

  return (
    <Modal visible={open} animationType="slide" onRequestClose={close} presentationStyle="fullScreen">
      <View style={[styles.fill, { backgroundColor: "#000", paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, SPACING.lg) }]}>
        <View style={styles.top}>
          <Text style={[TYPE.sectionTitle, styles.flex, { color: "#fff" }]}>{mode === "photo" ? "Pass photo" : append ? "Add a second look" : "Face ID"}</Text>
          <IconButton variant="ghost" label="Close camera" icon={<X size={22} color="#fff" />} onPress={close} />
        </View>
        {!perm ? null : !perm.granted ? (
          <View style={styles.center}>
            <Text style={[TYPE.body, { color: "#fff", textAlign: "center" }]}>Allow the camera to take your pass photo and set up Face ID.</Text>
            <Button label={perm.canAskAgain ? "Allow camera" : "Open settings"} onPress={() => (perm.canAskAgain ? void requestPerm() : void Linking.openSettings())} />
          </View>
        ) : (
          <View style={styles.fill}>
            {review ? (
              <Image source={{ uri: review }} style={styles.fill} resizeMode="contain" accessibilityLabel="Your pass photo" />
            ) : (
              <CameraView ref={cam} style={styles.fill} facing="front" mirror pictureSize={size} onCameraReady={() => void onReady()} animateShutter={false} />
            )}
            {!review ? <View pointerEvents="none" style={styles.oval} /> : null}
          </View>
        )}
        <View style={styles.panel}>
          <Text style={[TYPE.sectionTitle, { color: "#fff", textAlign: "center" }]} accessibilityLiveRegion="polite">
            {prompt}
          </Text>
          {mode === "faceid" && challenge ? (
            <Text style={[TYPE.label, { color: "#cbd5e1", textAlign: "center" }]}>Step {Math.min(frames.length + 1, 6)} of 6 · Good light, phone at eye level</Text>
          ) : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {mode === "photo" ? (
            review ? (
              <View style={styles.row}>
                <Button style={styles.flex} variant="secondary" label="Retake" disabled={busy} onPress={() => setReview(null)} />
                <Button style={styles.flex} label="Use this photo" loading={busy} onPress={() => void savePhoto()} />
              </View>
            ) : (
              <Button size="lg" label="Take photo" icon={<Camera size={20} color={colors.primaryForeground} />} loading={busy} disabled={!ready} onPress={() => void takePhoto()} />
            )
          ) : challenge ? (
            <Button size="lg" label={frames.length === 5 ? "Take last picture and check" : "Take picture"} icon={<Camera size={20} color={colors.primaryForeground} />} loading={busy} disabled={!ready} onPress={() => void takeFrame()} />
          ) : error ? (
            <Button size="lg" label="Start again" onPress={() => void restartFaceId()} />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: SPACING.lg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: SPACING.lg, padding: SPACING.xxl },
  oval: { position: "absolute", alignSelf: "center", top: "12%", width: "62%", aspectRatio: 0.78, borderRadius: 999, borderWidth: 3, borderColor: "rgba(255,255,255,0.85)" },
  panel: { padding: SPACING.lg, gap: SPACING.md, width: "100%", maxWidth: 560, alignSelf: "center", borderRadius: RADII.card },
  row: { flexDirection: "row", gap: SPACING.sm },
});
