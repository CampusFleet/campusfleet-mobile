/**
 * Small building blocks the engineer and developer screens share and `@/components/ui` does not have yet:
 * a bottom sheet (`Sheet`), a labelled switch row, a number stepper (replaces the web's range sliders),
 * a wrapping choice group, multi-select chips, a key/value list, a card header and time helpers. Other roles may reuse them.
 */
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Minus, Plus, X } from "lucide-react-native";
import { CONTENT_MAX_WIDTH, IconButton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";

export { dateTime, timeAgo } from "../logic";

// ─── Sheet ─────────────────────────────────────────────────────────────────

/** Bottom sheet (system modal). Content scrolls; `footer` stays pinned above the home indicator. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border, paddingBottom: Math.max(insets.bottom, SPACING.lg) }]}>
          <View style={styles.sheetHeader}>
            <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]} accessibilityRole="header" numberOfLines={2}>
              {title}
            </Text>
            <IconButton label="Close" variant="ghost" icon={<X size={20} color={colors.foreground} />} onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
            {children}
          </ScrollView>
          {footer ? <View style={[styles.sheetFooter, { borderColor: colors.border }]}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ─── Form rows ─────────────────────────────────────────────────────────────

export function SwitchRow({
  label,
  description,
  value,
  onChange,
  disabled,
  icon,
  badge,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  icon?: ReactNode;
  /** Shown next to the label, e.g. a "Default" badge. */
  badge?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => !disabled && onChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: value, disabled }}
      style={[
        styles.switchRow,
        { borderColor: value ? colors.brandBorder : colors.border, backgroundColor: value ? colors.brandSoft : colors.card, opacity: disabled ? 0.6 : 1 },
      ]}
    >
      {icon ? <View style={[styles.switchIcon, { backgroundColor: value ? colors.primary : colors.subtle }]}>{icon}</View> : null}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {badge ? (
          <View style={[kitStyles.wrap, { alignItems: "center" }]}>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{label}</Text>
            {badge}
          </View>
        ) : (
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{label}</Text>
        )}
        {description ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{description}</Text> : null}
      </View>
      <Text style={[TYPE.labelStrong, { color: value ? colors.primary : colors.mutedForeground }]}>{value ? "On" : "Off"}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors.primary, false: colors.input }}
        thumbColor="#ffffff"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      />
    </Pressable>
  );
}

/** Number with − / + buttons (44 pt). Replaces the web's range sliders; the value is read out with its unit. */
export function Stepper({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
  hint,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const round = (v: number) => Math.round(v * 100) / 100;
  const set = (v: number) => onChange(round(Math.min(max, Math.max(min, v))));
  return (
    <View
      style={{ gap: 6 }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value, text: `${value} ${unit}` }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => {
        if (disabled) return;
        if (e.nativeEvent.actionName === "increment") set(value + step);
        if (e.nativeEvent.actionName === "decrement") set(value - step);
      }}
    >
      <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>{label}</Text>
      <View style={styles.stepper}>
        <IconButton
          label={`Less ${label}`}
          icon={<Minus size={18} color={colors.foreground} />}
          disabled={disabled || value <= min}
          onPress={() => set(value - step)}
        />
        <View style={[styles.stepperValue, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
          <Text style={[TYPE.stat, { color: colors.foreground }]}>{value}</Text>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{unit}</Text>
        </View>
        <IconButton
          label={`More ${label}`}
          icon={<Plus size={18} color={colors.foreground} />}
          disabled={disabled || value >= max}
          onPress={() => set(value + step)}
        />
      </View>
      {hint ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{hint}</Text> : null}
    </View>
  );
}

/** Wrapping radio group (chips, 44 pt). Use when options do not fit a `Segmented`. */
export function Choices<T extends string | number>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>{label}</Text>
      <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={String(o.value)}
              onPress={() => onChange(o.value)}
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled }}
              style={[
                styles.choice,
                { backgroundColor: on ? colors.primary : colors.card, borderColor: on ? colors.primary : colors.border, opacity: disabled ? 0.55 : 1 },
              ]}
            >
              <Text style={[TYPE.bodyStrong, { fontSize: 13, color: on ? colors.primaryForeground : colors.foreground }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Wrapping multi-select chips (44 pt), e.g. the Face ID pilot buses. */
export function ToggleChips<T extends string | number>({
  label,
  options,
  selected,
  onToggle,
  disabled,
}: {
  label: string;
  options: Array<{ value: T; label: string }>;
  selected: readonly T[];
  onToggle: (v: T) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>{label}</Text>
      <View style={styles.choices} accessibilityLabel={label}>
        {options.map((o) => {
          const on = selected.includes(o.value);
          return (
            <Pressable
              key={String(o.value)}
              onPress={() => onToggle(o.value)}
              disabled={disabled}
              accessibilityRole="checkbox"
              accessibilityLabel={o.label}
              accessibilityState={{ checked: on, disabled }}
              style={[
                styles.choice,
                { backgroundColor: on ? colors.primary : colors.card, borderColor: on ? colors.primary : colors.border, opacity: disabled ? 0.55 : 1 },
              ]}
            >
              <Text style={[TYPE.bodyStrong, { fontSize: 13, color: on ? colors.primaryForeground : colors.foreground }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
/** Label / value pairs, stacked (reads well at 360 pt). */
export function KeyValues({ items }: { items: Array<[string, string]> }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: SPACING.sm }}>
      {items.map(([k, v]) => (
        <View key={k} style={{ gap: 1 }}>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{k}</Text>
          <Text style={[TYPE.body, { color: colors.foreground }]} selectable>
            {v}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Icon + title + subtitle at the top of a card. */
export function CardHeader({ icon, title, subtitle, right }: { icon?: ReactNode; title: string; subtitle?: string; right?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.cardHeader}>
      {icon ? <View style={[styles.cardHeaderIcon, { backgroundColor: colors.brandSoft }]}>{icon}</View> : null}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={[TYPE.sectionTitle, { color: colors.foreground }]} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/** Intro under the native header title: one line on what the screen is for. */
export function Lead({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{children}</Text>;
}

/** Monospace text for MAC addresses, card UIDs and device ids. */
export function Mono({ children, strong }: { children: ReactNode; strong?: boolean }) {
  const { colors } = useTheme();
  return (
    <Text selectable style={{ fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 13, fontWeight: strong ? "700" : "400", color: colors.foreground }}>
      {children}
    </Text>
  );
}

export const kitStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  between: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: SPACING.sm },
});

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: "center",
    maxHeight: "92%",
    borderTopLeftRadius: RADII.sheet,
    borderTopRightRadius: RADII.sheet,
    borderWidth: 1,
  },
  sheetHeader: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, paddingLeft: SPACING.lg, paddingRight: SPACING.sm, paddingTop: SPACING.sm },
  sheetBody: { padding: SPACING.lg, gap: SPACING.md },
  sheetFooter: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.md, borderTopWidth: 1, gap: SPACING.sm },
  switchRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.md, borderRadius: RADII.control, borderWidth: 1 },
  switchIcon: { width: 36, height: 36, borderRadius: RADII.control, alignItems: "center", justifyContent: "center" },
  stepper: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  stepperValue: { flex: 1, minHeight: 52, borderRadius: RADII.control, borderWidth: 1, flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 4, paddingVertical: 8 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  choice: { minHeight: 44, minWidth: 44, paddingHorizontal: 14, borderRadius: RADII.control, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  cardHeader: { flexDirection: "row", alignItems: "flex-start", gap: SPACING.md },
  cardHeaderIcon: { width: 36, height: 36, borderRadius: RADII.control, alignItems: "center", justifyContent: "center" },
});
