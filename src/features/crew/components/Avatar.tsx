import { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { AlertTriangle, ShieldAlert } from "lucide-react-native";
import { RADII } from "@/constants/theme";
import { API_BASE_URL } from "@/lib/config";
import { initialsOf } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";

/** Remote photos load as-is; server-relative paths get the API host. */
export function photoUri(url: string | null | undefined): string | null {
  const u = (url || "").trim();
  if (!u) return null;
  if (u.startsWith("/")) return `${API_BASE_URL}${u}`;
  return /^https?:\/\//i.test(u) || u.startsWith("data:") ? u : null;
}

/**
 * Rider photo. Without a photo: initials, or (`warnMissing`) a "Check ID" tile so the conductor checks the
 * college ID card, as on the web manifest.
 */
export function Avatar({
  url,
  name,
  size = 48,
  warnMissing = false,
  tall = false,
}: {
  url?: string | null;
  name: string;
  size?: number;
  warnMissing?: boolean;
  /** Passport-style 4:5 photo for the face check. */
  tall?: boolean;
}) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const uri = photoUri(url);
  const box = { width: size, height: tall ? Math.round(size * 1.25) : size, borderRadius: RADII.control };
  if (uri && !failed) {
    return (
      <Image
        source={{ uri }}
        onError={() => setFailed(true)}
        accessibilityLabel={tall ? `Photo on file for ${name}` : undefined}
        accessibilityIgnoresInvertColors
        style={[box, { backgroundColor: colors.subtle }]}
      />
    );
  }
  if (warnMissing) {
    const Icon = tall ? ShieldAlert : AlertTriangle;
    return (
      <View
        accessibilityLabel="No photo on file. Check the ID card."
        style={[box, styles.center, { borderWidth: 1, borderStyle: "dashed", borderColor: colors.warningBorder, backgroundColor: colors.warningSoft }]}
      >
        <Icon size={tall ? 28 : 16} color={colors.warning} />
        <Text style={{ fontSize: 12, fontWeight: "600", color: colors.warning, textAlign: "center" }} numberOfLines={2}>
          {tall ? "No photo on file" : "Check ID"}
        </Text>
      </View>
    );
  }
  return (
    <View accessible={false} style={[box, styles.center, { backgroundColor: colors.subtle }]}>
      <Text style={{ fontSize: 13, fontWeight: "700", color: colors.mutedForeground }}>{initialsOf(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ center: { alignItems: "center", justifyContent: "center", padding: 2 } });
