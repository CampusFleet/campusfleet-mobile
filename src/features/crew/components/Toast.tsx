/**
 * Short result messages ("Riya boarded · Seat 4A"), like the web's toast (design.md section 8).
 * `toast()` can be called from any crew screen or hook; `<ToastHost />` is rendered once by the conductor and
 * driver portal layouts. Each message has a symbol and words, never colour alone, and is announced to screen readers.
 * (No icon library here: portal layouts load this file, and the route tests load layouts without transforming lucide.)
 */
import { useEffect, useSyncExternalStore } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RADII, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";

export type ToastTone = "success" | "error" | "info";
interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}
let current: ToastItem | null = null;
let seq = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(message: string, tone: ToastTone = "success") {
  current = { id: ++seq, message, tone };
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    current = null;
    emit();
  }, tone === "error" ? 6000 : 3500);
  emit();
  AccessibilityInfo.announceForAccessibility(message);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function ToastHost() {
  const item = useSyncExternalStore(subscribe, () => current, () => current);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  useEffect(() => () => {
    if (timer) clearTimeout(timer);
  }, []);
  if (!item) return null;
  const t = {
    success: { bg: colors.successSoft, border: colors.successBorder, fg: colors.success, glyph: "✓" },
    error: { bg: colors.dangerSoft, border: colors.dangerBorder, fg: colors.danger, glyph: "!" },
    info: { bg: colors.infoSoft, border: colors.infoBorder, fg: colors.info, glyph: "i" },
  }[item.tone];
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 8 }]}>
      <Pressable
        accessibilityRole="alert"
        accessibilityLabel={item.message}
        accessibilityHint="Tap to close"
        onPress={() => {
          current = null;
          emit();
        }}
        style={[styles.toast, { backgroundColor: t.bg, borderColor: t.border }]}
      >
        <View style={[styles.glyph, { backgroundColor: t.fg }]} accessible={false}>
          <Text style={[styles.glyphText, { color: colors.card }]}>{t.glyph}</Text>
        </View>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{item.message}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  glyph: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  glyphText: { fontSize: 13, fontWeight: "800", lineHeight: 16 },
  wrap: { position: "absolute", left: 12, right: 12, alignItems: "center", zIndex: 1000, elevation: 1000 },
  toast: {
    width: "100%",
    maxWidth: 560,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADII.card,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
