/**
 * Small building blocks the transport manager screens need that `@/components/ui` does not have yet:
 * a bottom sheet, a picker (native replacement for the web's <Select>), scrollable section tabs, info tiles,
 * a private-image loader and a checkbox row. Other roles can reuse them (listed in the phase notes).
 */
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Check, ChevronDown, ImageOff, Square, SquareCheck, X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconButton, WithInfo, type InfoProp } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useAuthedImage } from "../api";

/** Bottom sheet (page sheet on iOS). Content scrolls; `footer` stays above the keyboard. */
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
    <Modal
      visible={open}
      onRequestClose={onClose}
      animationType="slide"
      presentationStyle={Platform.OS === "ios" ? "pageSheet" : undefined}
      transparent={Platform.OS !== "ios"}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[styles.sheetRoot, Platform.OS !== "ios" && { backgroundColor: colors.overlay, justifyContent: "flex-end" }]}
      >
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.background, paddingBottom: Math.max(insets.bottom, SPACING.md) },
            Platform.OS === "ios" ? { flex: 1 } : { maxHeight: "92%", borderTopLeftRadius: RADII.sheet, borderTopRightRadius: RADII.sheet },
          ]}
        >
          <View style={[styles.sheetHeader, { borderBottomColor: colors.border }]}>
            <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]} accessibilityRole="header" numberOfLines={2}>
              {title}
            </Text>
            <IconButton label="Close" variant="ghost" icon={<X size={20} color={colors.foreground} />} onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={[styles.sheetFooter, { borderTopColor: colors.border }]}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export interface PickerOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

/** A field that opens a list to pick one value (replaces the web <Select>). */
export function PickerField<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder = "Choose",
  disabled = false,
  hint,
}: {
  label: string;
  value: T | "";
  options: PickerOption<T>[];
  onChange: (v: T) => void;
  placeholder?: string;
  disabled?: boolean;
  hint?: string;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={{ gap: 6 }}>
      <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? placeholder}`}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.picker,
          { backgroundColor: colors.subtle, borderColor: colors.input, opacity: disabled ? 0.55 : pressed ? 0.85 : 1 },
        ]}
      >
        <Text style={[TYPE.body, { flex: 1, fontSize: 16, color: current ? colors.foreground : colors.mutedForeground }]} numberOfLines={1}>
          {current?.label ?? placeholder}
        </Text>
        <ChevronDown size={18} color={colors.mutedForeground} />
      </Pressable>
      {hint ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{hint}</Text> : null}
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <View style={{ gap: SPACING.sm }}>
          {options.map((o) => {
            const on = o.value === value;
            return (
              <Pressable
                key={o.value || "__empty"}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                style={({ pressed }) => [
                  styles.option,
                  { borderColor: on ? colors.primary : colors.border, backgroundColor: pressed ? colors.subtle : colors.card },
                ]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{o.label}</Text>
                  {o.hint ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{o.hint}</Text> : null}
                </View>
                {on ? <Check size={18} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </View>
  );
}

/** Section tabs that scroll sideways when they do not fit (5 tabs on a 360 pt phone). */
export function ChipTabs<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const { colors } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      accessibilityLabel={label}
      contentContainerStyle={{ gap: SPACING.sm, paddingVertical: 2 }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: on ? colors.primary : colors.card,
                borderColor: on ? colors.primary : colors.border,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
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

/** Label + value tile (the web's InfoTile). */
export function InfoTile({ label, value, hint, style }: { label: string; value: ReactNode; hint?: string; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: colors.subtle }, style]}>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{label}</Text>
      {typeof value === "string" || typeof value === "number" ? (
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={2}>
          {value}
        </Text>
      ) : (
        value
      )}
      {hint ? (
        <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={2}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** Two tiles per row on phones. */
export function TileGrid({ children }: { children: ReactNode }) {
  return <View style={styles.tileGrid}>{children}</View>;
}

/** Stats wrap two per row on phones, four on tablets. */
export function StatGrid({ children }: { children: ReactNode }) {
  return <View style={styles.statGrid}>{children}</View>;
}

export function StatCell({ children }: { children: ReactNode }) {
  return <View style={styles.statCell}>{children}</View>;
}

/** Text row that wraps badges. */
export function BadgeRow({ children }: { children: ReactNode }) {
  return <View style={styles.badgeRow}>{children}</View>;
}

/** Muted one-line text. */
export function Muted({ children, numberOfLines }: { children: ReactNode; numberOfLines?: number }) {
  const { colors } = useTheme();
  return (
    <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

export function Body({ children, strong = false, numberOfLines }: { children: ReactNode; strong?: boolean; numberOfLines?: number }) {
  const { colors } = useTheme();
  return (
    <Text style={[strong ? TYPE.bodyStrong : TYPE.body, { color: colors.foreground }]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

/** Section heading. `info` adds an ⓘ tip after it (sheet title = the heading text). */
export function Title({ children, info }: { children: ReactNode; info?: InfoProp }) {
  const { colors } = useTheme();
  return (
    <WithInfo info={info} label={typeof children === "string" ? children : "this section"}>
      <Text style={[TYPE.sectionTitle, { color: colors.foreground }]} accessibilityRole="header">
        {children}
      </Text>
    </WithInfo>
  );
}

/** A checkbox row (44 pt). */
export function CheckRow({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  const { colors } = useTheme();
  const Icon = checked ? SquareCheck : Square;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      onPress={() => onChange(!checked)}
      style={({ pressed }) => [styles.checkRow, { borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card }]}
    >
      <Icon size={22} color={checked ? colors.primary : colors.mutedForeground} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{label}</Text>
        {hint ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{hint}</Text> : null}
      </View>
    </Pressable>
  );
}

/**
 * Photo served by the API behind the session (evidence crops, private portraits). A full https URL is shown
 * as-is; an `/api/...` path is loaded with the token. Never written to the offline cache.
 */
export function AuthImage({
  uri,
  alt,
  size,
  aspectRatio,
  style,
}: {
  uri: string | null | undefined;
  alt: string;
  size?: number;
  aspectRatio?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const isApi = Boolean(uri && uri.startsWith("/"));
  const q = useAuthedImage(isApi ? uri! : null);
  const [failed, setFailed] = useState(false);
  const src = isApi ? q.data : uri || null;
  const box: StyleProp<ViewStyle> = [
    styles.img,
    { backgroundColor: colors.subtle, borderColor: colors.border },
    size ? { width: size, height: size } : { width: "100%", aspectRatio: aspectRatio ?? 4 / 3 },
    style,
  ];
  if (isApi && q.isLoading) {
    return (
      <View style={[box, styles.center]} accessibilityLabel={`Loading ${alt}`}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (!src || failed || (isApi && q.isError)) {
    return (
      <View style={[box, styles.center]} accessibilityLabel={`${alt} not available`}>
        <ImageOff size={20} color={colors.mutedForeground} />
        <Text style={[TYPE.label, { color: colors.mutedForeground, textAlign: "center" }]}>Photo not available</Text>
      </View>
    );
  }
  return (
    <View style={box}>
      <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={alt} onError={() => setFailed(true)} />
    </View>
  );
}

const styles = StyleSheet.create({
  sheetRoot: { flex: 1 },
  sheet: { width: "100%" },
  sheetHeader: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, paddingLeft: SPACING.lg, paddingRight: SPACING.sm, paddingVertical: SPACING.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  sheetBody: { padding: SPACING.lg, gap: SPACING.md, width: "100%", maxWidth: 720, alignSelf: "center" },
  sheetFooter: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.md, gap: SPACING.sm, borderTopWidth: StyleSheet.hairlineWidth, width: "100%", maxWidth: 720, alignSelf: "center" },
  picker: { minHeight: 46, borderWidth: 1, borderRadius: RADII.control, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  option: { minHeight: 52, borderWidth: 1, borderRadius: RADII.control, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, flexDirection: "row", alignItems: "center", gap: SPACING.md },
  chip: { minHeight: 44, borderWidth: 1, borderRadius: RADII.pill, paddingHorizontal: SPACING.lg, alignItems: "center", justifyContent: "center" },
  tile: { flexGrow: 1, flexBasis: "45%", minWidth: 140, borderRadius: RADII.control, padding: SPACING.md, gap: 2 },
  tileGrid: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  statCell: { flexGrow: 1, flexBasis: "45%", minWidth: 140, flexDirection: "row" },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" },
  checkRow: { minHeight: 56, borderWidth: 1, borderRadius: RADII.control, padding: SPACING.md, flexDirection: "row", alignItems: "center", gap: SPACING.md },
  img: { borderRadius: RADII.control, borderWidth: 1, overflow: "hidden" },
  center: { alignItems: "center", justifyContent: "center", gap: 4, padding: 6 },
});
