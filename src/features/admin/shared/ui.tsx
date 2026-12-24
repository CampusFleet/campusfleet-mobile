/**
 * Small building blocks the admin and super admin screens share (sheet, select, toggle, chips, notices).
 * Built here because src/components is owned by the foundation; other roles may copy or promote them at merge.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Check, ChevronDown, Search, X } from "lucide-react-native";
import { Alert as InlineAlert, IconButton, Input, useInfoRow, WithInfo, type InfoProp } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";

export { errorText, formatDateTime, formatDay, inr, isDay, isHm, todayIst } from "./format";

/** Full-height sheet (page sheet on iOS, full screen on Android) with a title, close button and sticky footer. */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  scroll = true,
  onDismiss,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  /** iOS: called after the close animation ends (safe point to show an alert). */
  onDismiss?: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const ios = Platform.OS === "ios";
  return (
    <Modal visible={open} onRequestClose={onClose} onDismiss={onDismiss} animationType="slide" presentationStyle={ios ? "pageSheet" : "fullScreen"}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={ios ? "padding" : undefined}>
        <View
          style={[
            styles.sheetHeader,
            { borderBottomColor: colors.border, backgroundColor: colors.card, paddingTop: ios ? SPACING.md : insets.top + SPACING.sm },
          ]}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text accessibilityRole="header" style={[TYPE.sectionTitle, { color: colors.foreground }]} numberOfLines={2}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={2}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          <IconButton label="Close" variant="ghost" icon={<X size={20} color={colors.foreground} />} onPress={onClose} />
        </View>
        {scroll ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.sheetBody, { flex: 1 }]}>{children}</View>
        )}
        {footer ? (
          <View
            style={[
              styles.sheetFooter,
              { borderTopColor: colors.border, backgroundColor: colors.card, paddingBottom: Math.max(insets.bottom, SPACING.md) },
            ]}
          >
            {footer}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  hint?: string;
}

/** Looks like an input; opens a sheet with the options (works for long lists, unlike a segmented control). */
export function SelectField<T extends string>({
  value,
  options,
  onChange,
  placeholder = "Choose",
  disabled = false,
  accessibilityLabel,
  searchable = false,
  title,
}: {
  value: T | "" | null | undefined;
  options: SelectOption<T>[];
  onChange: (v: T) => void;
  placeholder?: string;
  disabled?: boolean;
  accessibilityLabel: string;
  searchable?: boolean;
  title?: string;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  // The choice is applied after the sheet has closed: on iOS an alert (e.g. "Change role?") cannot appear
  // while a modal is still animating away.
  const pending = useRef<T | null>(null);
  const flush = () => {
    const v = pending.current;
    pending.current = null;
    if (v !== null && v !== value) onChange(v);
  };
  const current = options.find((o) => o.value === value);
  const shown = q.trim() ? options.filter((o) => `${o.label} ${o.hint ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())) : options;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel}: ${current?.label ?? placeholder}`}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => {
          setQ("");
          setOpen(true);
        }}
        style={({ pressed }) => [
          styles.select,
          { backgroundColor: colors.subtle, borderColor: colors.input, opacity: disabled ? 0.55 : pressed ? 0.85 : 1 },
        ]}
      >
        <Text style={[TYPE.body, { flex: 1, color: current ? colors.foreground : colors.mutedForeground, fontSize: 15 }]} numberOfLines={1}>
          {current?.label ?? placeholder}
        </Text>
        <ChevronDown size={18} color={colors.mutedForeground} />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} onDismiss={flush} title={title ?? accessibilityLabel}>
        {searchable ? <SearchInput value={q} onChangeText={setQ} placeholder="Search" /> : null}
        <View style={{ gap: SPACING.sm }}>
          {shown.map((o) => {
            const selected = o.value === value;
            return (
              <Pressable
                key={o.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  pending.current = o.value;
                  setOpen(false);
                  if (Platform.OS !== "ios") flush();
                }}
                style={({ pressed }) => [
                  styles.option,
                  {
                    borderColor: selected ? colors.primary : colors.border,
                    backgroundColor: selected ? colors.brandSoft : pressed ? colors.subtle : colors.card,
                  },
                ]}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{o.label}</Text>
                  {o.hint ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{o.hint}</Text> : null}
                </View>
                {selected ? <Check size={18} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
          {shown.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Nothing matches.</Text> : null}
        </View>
      </Sheet>
    </>
  );
}

/** Label, optional description and a native switch; the whole row toggles. */
export function ToggleRow({
  label,
  description,
  value,
  onChange,
  disabled = false,
  info,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  /** ⓘ after the label (also an "About …" screen reader action on the row). */
  info?: InfoProp;
}) {
  const { colors } = useTheme();
  const tip = useInfoRow(info, label, () => !disabled && onChange(!value));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={label}
      accessibilityHint={description}
      {...tip.a11y}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[styles.toggle, { borderColor: colors.border, backgroundColor: colors.card, opacity: disabled ? 0.55 : 1 }]}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <WithInfo info={info} label={label} open={tip.open} onOpenChange={tip.setOpen}>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{label}</Text>
        </WithInfo>
        {description ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{description}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors.primary, false: colors.input }}
        thumbColor="#ffffff"
        importantForAccessibility="no"
        accessibilityElementsHidden
      />
    </Pressable>
  );
}

/** Horizontally scrolling filter chips (a role list is too long for a segmented control on a phone). */
export function Chips<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={label} contentContainerStyle={{ gap: SPACING.sm }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[
              styles.chip,
              { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.brandSoft : colors.card },
            ]}
          >
            {active ? <Check size={14} color={colors.primary} /> : null}
            <Text style={[TYPE.labelStrong, { fontSize: 13, color: active ? colors.brandText : colors.foreground }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function SearchInput({ value, onChangeText, placeholder }: { value: string; onChangeText: (v: string) => void; placeholder: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ justifyContent: "center" }}>
      <Search size={16} color={colors.mutedForeground} style={{ position: "absolute", left: 14, zIndex: 1 }} />
      <Input
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
        style={{ paddingLeft: 38 }}
      />
    </View>
  );
}

/** Checkbox-style row for multi-select lists (stops in a zone, riders on a trip). */
export function CheckRow({
  checked,
  onPress,
  title,
  subtitle,
  right,
}: {
  checked: boolean;
  onPress: () => void;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.checkRow,
        {
          borderColor: checked ? colors.primary : colors.border,
          backgroundColor: checked ? colors.brandSoft : pressed ? colors.subtle : colors.card,
        },
      ]}
    >
      <View style={[styles.box, { borderColor: checked ? colors.primary : colors.input, backgroundColor: checked ? colors.primary : "transparent" }]}>
        {checked ? <Check size={14} color={colors.primaryForeground} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}

/** Two-column label/value line used in detail cards. */
export function InfoLine({ label, value, mono = false }: { label: string; value: ReactNode; mono?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={styles.infoLine}>
      <Text style={[TYPE.label, { color: colors.mutedForeground, flexShrink: 0 }]}>{label}</Text>
      {typeof value === "string" || typeof value === "number" ? (
        <Text
          style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1, textAlign: "right", fontVariant: ["tabular-nums"] }, mono && { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) }]}
          selectable
        >
          {value}
        </Text>
      ) : (
        <View style={{ flex: 1, alignItems: "flex-end" }}>{value}</View>
      )}
    </View>
  );
}

/** A row of Stat tiles that wraps on narrow phones. */
export function StatGrid({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.statGrid, style]}>{children}</View>;
}

export function StatCell({ children }: { children: ReactNode }) {
  return <View style={styles.statCell}>{children}</View>;
}

export function Muted({ children, style }: { children: ReactNode; style?: StyleProp<any> }) {
  const { colors } = useTheme();
  return <Text style={[TYPE.label, { color: colors.mutedForeground }, style]}>{children}</Text>;
}

/** Section heading. `info` adds an ⓘ tip after it (sheet title = the heading text). */
export function Title({ children, info }: { children: ReactNode; info?: InfoProp }) {
  const { colors } = useTheme();
  return (
    <WithInfo info={info} label={typeof children === "string" ? children : "this section"}>
      <Text accessibilityRole="header" style={[TYPE.sectionTitle, { color: colors.foreground }]}>
        {children}
      </Text>
    </WithInfo>
  );
}

export function Body({ children, strong = false, style }: { children: ReactNode; strong?: boolean; style?: StyleProp<any> }) {
  const { colors } = useTheme();
  return <Text style={[strong ? TYPE.bodyStrong : TYPE.body, { color: colors.foreground }, style]}>{children}</Text>;
}

export type Notice = { tone: "success" | "danger" | "info" | "warning"; text: string } | null;

/** Short-lived success / error message shown at the top of a screen (the app has no toast). */
export function useNotice(ms = 6000) {
  const [notice, setNotice] = useState<Notice>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback(
    (tone: NonNullable<Notice>["tone"], text: string) => {
      if (timer.current) clearTimeout(timer.current);
      setNotice({ tone, text });
      timer.current = setTimeout(() => setNotice(null), ms);
    },
    [ms]
  );
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const node = notice ? <InlineAlert tone={notice.tone}>{notice.text}</InlineAlert> : null;
  return { show, node, clear: () => setNotice(null) };
}

const styles = StyleSheet.create({
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetBody: { padding: SPACING.lg, gap: SPACING.lg, paddingBottom: 40, width: "100%", maxWidth: 720, alignSelf: "center" },
  sheetFooter: { flexDirection: "row", gap: SPACING.sm, padding: SPACING.md, borderTopWidth: StyleSheet.hairlineWidth, flexWrap: "wrap" },
  select: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: RADII.control,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  option: { minHeight: 52, borderWidth: 1, borderRadius: RADII.control, paddingHorizontal: SPACING.md, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: SPACING.md },
  toggle: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: SPACING.md, borderWidth: 1, borderRadius: RADII.control, padding: SPACING.md },
  chip: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: RADII.pill, borderWidth: 1 },
  checkRow: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: SPACING.md, borderWidth: 1, borderRadius: RADII.control, paddingHorizontal: SPACING.md, paddingVertical: 8 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  infoLine: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: SPACING.md, minHeight: 22 },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  statCell: { flexBasis: "47%", flexGrow: 1, minWidth: 140 },
});
