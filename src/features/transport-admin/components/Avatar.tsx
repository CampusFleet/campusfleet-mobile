/**
 * Person photo with initials as fallback. Relative platform URLs (e.g. /api/biometrics/portrait/<id>) are
 * loaded from the API with the session's Bearer token, so private student photos never need a public link.
 */
import { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { loadStoredSession } from "@/lib/auth";
import { API_BASE_URL } from "@/lib/config";
import { useTheme } from "@/lib/theme-context";

function useToken(needed: boolean): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!needed) return;
    let on = true;
    void loadStoredSession().then((s) => on && setToken(s?.accessToken ?? null));
    return () => {
      on = false;
    };
  }, [needed]);
  return token;
}

export function Avatar({ name, uri, size = 40 }: { name: string; uri?: string | null; size?: number }) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const relative = Boolean(uri && uri.startsWith("/"));
  const token = useToken(relative);
  const initials = (name || "?")
    .split(" ")
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const src =
    uri && !failed
      ? relative
        ? token
          ? { uri: `${API_BASE_URL}${uri}`, headers: { Authorization: `Bearer ${token}` } }
          : null
        : { uri }
      : null;
  return (
    <View
      style={[styles.box, { width: size, height: size, borderRadius: Math.round(size / 3.5), backgroundColor: colors.subtle, borderColor: colors.border }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text style={{ color: colors.mutedForeground, fontWeight: "700", fontSize: Math.max(12, Math.round(size / 3)) }}>{initials}</Text>
      {src ? <Image source={src} style={StyleSheet.absoluteFill} onError={() => setFailed(true)} resizeMode="cover" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 1 },
});
