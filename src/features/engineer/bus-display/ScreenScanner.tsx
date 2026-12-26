/**
 * Camera view that reads one QR code from a door screen (expo-camera, rear camera). Codes that are not door display
 * codes are answered on the phone without a request. Works on iOS and Android.
 */
import { useRef } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useIsFocused } from "expo-router";
import { Camera } from "lucide-react-native";
import { Button, Skeleton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { parseDisplayCode } from "@/core/bus-display/protocol";
import { useTheme } from "@/lib/theme-context";
import { CAMERA_PERMISSION_TEXT, SCAN_HINT } from "./logic";

/** The server's words for a code that is not from a door display. */
export const NOT_A_DISPLAY_CODE = "This is not a door display code.";

export function ScreenScanner({ onCode, onNotDisplayCode }: { onCode: (code: string) => void; onNotDisplayCode: (text: string) => void }) {
  const { colors } = useTheme();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  if (!permission) return <Skeleton lines={1} height={240} />;
  if (!permission.granted) {
    return (
      <View style={{ gap: SPACING.sm }}>
        <Text style={[TYPE.body, { color: colors.foreground }]}>{CAMERA_PERMISSION_TEXT}</Text>
        <Button
          label={permission.canAskAgain ? "Allow camera" : "Open settings"}
          icon={<Camera size={16} color={colors.primaryForeground} />}
          onPress={() => (permission.canAskAgain ? void requestPermission() : void Linking.openSettings())}
        />
      </View>
    );
  }

  const onScanned = (data: string) => {
    const code = data.trim();
    const now = Date.now();
    // The camera reports the same code many times a second.
    if (code === last.current.code && now - last.current.at < 2500) return;
    last.current = { code, at: now };
    if (parseDisplayCode(code)) onCode(code);
    else onNotDisplayCode(NOT_A_DISPLAY_CODE);
  };

  return (
    <View style={{ gap: SPACING.sm }}>
      <View style={styles.camera} accessible accessibilityLabel="Camera picture. Point it at the door screen.">
        {focused ? (
          <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={({ data }) => onScanned(data)} />
        ) : null}
        <View pointerEvents="none" style={styles.frame} />
      </View>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{SCAN_HINT}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  camera: { width: "100%", aspectRatio: 4 / 3, maxHeight: 360, borderRadius: RADII.card, overflow: "hidden", backgroundColor: "#000000" },
  frame: { position: "absolute", top: "12%", left: "18%", right: "18%", bottom: "12%", borderWidth: 2, borderColor: "rgba(255,255,255,0.8)", borderRadius: 16 },
});
