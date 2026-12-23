import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { RADII } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";

export function BrandMark({ size = "md" }: { size?: "sm" | "md" }) {
  const { colors } = useTheme();
  const boxSize = size === "sm" ? 34 : 42;
  const iconSize = size === "sm" ? 18 : 22;
  const fontSize = size === "sm" ? 18 : 22;
  return (
    <View style={styles.row}>
      <View
        style={[
          styles.iconBox,
          {
            width: boxSize,
            height: boxSize,
            borderRadius: size === "sm" ? 10 : RADII.control,
            backgroundColor: colors.primary,
          },
        ]}
      >
        <PinBus size={iconSize + 6} ink={colors.primary} />
      </View>
      <Text style={[styles.word, { fontSize, color: colors.foreground }]}>
        Campus<Text style={{ color: colors.primary }}>Fleet</Text>
      </Text>
    </View>
  );
}

/** The CampusFleet mark (same drawing as the app icon, scripts/gen-icons.mjs): a map pin with a bus front. */
export function PinBus({ size = 24, ink = "#6d28d9" }: { size?: number; ink?: string }) {
  return (
    <Svg width={size} height={size} viewBox="232 160 560 760" accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M512 900 C 420 770 252 630 252 440 A 260 260 0 1 1 772 440 C 772 630 604 770 512 900 Z" fill="#fff" />
      <Rect x={382} y={300} width={260} height={250} rx={52} fill={ink} />
      <Rect x={414} y={334} width={196} height={96} rx={22} fill="#fff" />
      <Rect x={452} y={312} width={120} height={12} rx={6} fill="#fbbf24" />
      <Circle cx={432} cy={496} r={20} fill="#fbbf24" />
      <Circle cx={592} cy={496} r={20} fill="#fbbf24" />
      <Rect x={404} y={540} width={52} height={46} rx={14} fill={ink} />
      <Rect x={568} y={540} width={52} height={46} rx={14} fill={ink} />
    </Svg>
  );
}

/** Multicolor Google "G" mark matching platform src/components/auth/OtpInput.tsx. */
export function GoogleMark({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <Path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.35 24 12 24Z"
      />
      <Path
        fill="#FBBC05"
        d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.98 0 12s.45 3.82 1.25 5.42l4.03-3.15Z"
      />
      <Path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.35 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98Z"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconBox: { alignItems: "center", justifyContent: "center" },
  word: { fontWeight: "700", letterSpacing: -0.3 },
});
