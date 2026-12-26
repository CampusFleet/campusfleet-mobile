/**
 * "Board log": what the board and the installer print during a setup or USB check (last 200 lines). Closed by
 * default; the text can be selected for a support request. Same as the website's BoardLog.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ChevronDown, ChevronUp, Terminal } from "lucide-react-native";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";

export const BOARD_LOG_LINES = 200;

/** Collects onLog lines and re-renders at most every 150 ms while the installer prints. */
export function useBoardLog() {
  const buffer = useRef<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const add = useCallback((line: string) => {
    const b = buffer.current;
    b.push(line);
    if (b.length > BOARD_LOG_LINES) b.splice(0, b.length - BOARD_LOG_LINES);
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      setLines(buffer.current.slice());
    }, 150);
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );
  return { lines, add };
}

export function BoardLog({ lines }: { lines: string[] }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={[styles.box, { borderColor: colors.border }]}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel={`Board log, ${lines.length} lines`}
        accessibilityState={{ expanded: open }}
        style={styles.header}
      >
        <Terminal size={16} color={colors.mutedForeground} />
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Board log</Text>
        <Text style={[TYPE.label, { color: colors.mutedForeground, flex: 1 }]}>({lines.length} lines)</Text>
        <Chevron size={16} color={colors.mutedForeground} />
      </Pressable>
      {open ? (
        <ScrollView style={[styles.body, { backgroundColor: colors.subtle }]} nestedScrollEnabled>
          <Text selectable style={[styles.mono, { color: colors.foreground }]}>
            {lines.length ? lines.join("\n") : "Nothing from the board yet."}
          </Text>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: RADII.control },
  header: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: SPACING.sm, paddingHorizontal: SPACING.md },
  body: { maxHeight: 220, marginHorizontal: SPACING.md, marginBottom: SPACING.md, padding: SPACING.sm, borderRadius: 8 },
  mono: { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 12, lineHeight: 16 },
});
