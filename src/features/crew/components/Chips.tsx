import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { RADII, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";

/** Horizontally scrolling filter chips (many options, e.g. one per stop). Selected = filled + checked state. */
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(o.value)}
            style={[styles.chip, on ? { backgroundColor: colors.primary, borderColor: colors.primary } : { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Text style={[TYPE.bodyStrong, { fontSize: 13, color: on ? colors.primaryForeground : colors.foreground }]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 6, paddingVertical: 2 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: RADII.control, borderWidth: 1, justifyContent: "center", maxWidth: 240 },
});
