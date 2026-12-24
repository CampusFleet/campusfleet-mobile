/**
 * Small building blocks the shared, student and teacher screens need on top of `@/components/ui`
 * (which this phase may not edit). Other roles can reuse them at merge.
 *
 * - `CardHeader`: icon + title + subtitle + right action, the web's CardHeader. `info` adds an ⓘ tip after the title.
 * - `InfoRows`: label/value list (the web's <dl>), "Not set" for empty values.
 * - `Toggle`: labelled switch row, 44 pt. `info` adds an ⓘ tip after the label.
 * - `PickerField`: the web's <Select>: a field that opens a sheet with the options.
 * - `ChoiceList`: radio rows (stop list, earlier bus).
 * - `Sheet`: bottom sheet modal with a title and close button.
 * - `Avatar`: photo (authed `/api/...` paths load through the API client) or initials.
 * - `TextArea`, `Chip`, `useNow`.
 */
import { useEffect, useState, type ReactNode } from "react";
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, X } from "lucide-react-native";
import { IconButton, Input, useInfoRow, WithInfo, type InfoProp } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { initialsOf } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";

export function CardHeader({
  icon,
  title,
  subtitle,
  action,
  info,
}: {
  icon?: ReactNode;
  title: string;
  subtitle?: string | null;
  action?: ReactNode;
  /** ⓘ after the title: 1–2 sentences + "Learn more" (default: this portal's help screen). */
  info?: InfoProp;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.cardHeader}>
      {icon ? <View style={[styles.cardHeaderIcon, { backgroundColor: colors.brandSoft }]}>{icon}</View> : null}
      <View style={styles.flex}>
        <WithInfo info={info} label={title}>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground }]} accessibilityRole="header">
            {title}
          </Text>
        </WithInfo>
        {subtitle ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{subtitle}</Text> : null}
      </View>
      {action ? <View style={styles.cardHeaderAction}>{action}</View> : null}
    </View>
  );
}

export interface InfoRow {
  label: string;
  value: string | number | null | undefined;
  /** Shown when value is empty. */
  empty?: string;
  strong?: boolean;
}

export function InfoRows({ rows }: { rows: InfoRow[] }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: SPACING.sm }}>
      {rows.map((r) => {
        const v = r.value === null || r.value === undefined || r.value === "" ? r.empty ?? "Not set" : String(r.value);
        return (
          <View key={r.label} style={styles.infoRow} accessible accessibilityLabel={`${r.label}: ${v}`}>
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{r.label}</Text>
            <Text
              style={[r.strong ? TYPE.sectionTitle : TYPE.bodyStrong, styles.infoValue, { color: colors.foreground }]}
              numberOfLines={2}
            >
              {v}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function Toggle({
  label,
  description,
  value,
  onChange,
  disabled,
  info,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (next: boolean) => void;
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
      {...tip.a11y}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[styles.toggleRow, { opacity: disabled ? 0.55 : 1 }]}
    >
      <View style={styles.flex}>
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
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </Pressable>
  );
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  scroll = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Wrap the body in a ScrollView (off when the body is itself a list). */
  scroll?: boolean;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[styles.sheetBackdrop, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel="Close" />
      <View
        style={[
          styles.sheet,
          { backgroundColor: colors.card, borderColor: colors.border, paddingBottom: Math.max(insets.bottom, SPACING.lg) },
        ]}
      >
        <View style={styles.sheetHeader}>
          <Text style={[TYPE.sectionTitle, styles.flex, { color: colors.foreground }]} accessibilityRole="header">
            {title}
          </Text>
          <IconButton variant="ghost" label="Close" icon={<X size={20} color={colors.foreground} />} onPress={onClose} />
        </View>
        {scroll ? (
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        ) : (
          <View style={styles.sheetBody}>{children}</View>
        )}
        {footer ? <View style={{ paddingHorizontal: SPACING.lg, paddingTop: SPACING.md }}>{footer}</View> : null}
      </View>
    </Modal>
  );
}

export interface PickerOption {
  value: string;
  label: string;
  hint?: string;
  disabled?: boolean;
}

/** The web's native <select>: a 46 pt field showing the choice; tapping opens a sheet with the options. */
export function PickerField({
  value,
  options,
  onChange,
  placeholder,
  disabled,
  title,
  accessibilityLabel,
}: {
  value: string;
  options: PickerOption[];
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean;
  /** Sheet title (defaults to the placeholder). */
  title?: string;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value) || null;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel ?? title ?? placeholder}: ${selected?.label ?? "not chosen"}`}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[
          styles.picker,
          { backgroundColor: colors.subtle, borderColor: colors.input, opacity: disabled ? 0.55 : 1 },
        ]}
      >
        <Text style={[TYPE.body, styles.flex, { fontSize: 16, color: selected ? colors.foreground : colors.mutedForeground }]} numberOfLines={1}>
          {selected?.label ?? placeholder}
        </Text>
        <ChevronDown size={18} color={colors.mutedForeground} />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={title ?? placeholder} scroll={false}>
        <FlatList
          data={options}
          keyExtractor={(o) => o.value}
          style={{ maxHeight: 420 }}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const on = item.value === value;
            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled: item.disabled }}
                disabled={item.disabled}
                onPress={() => {
                  onChange(item.value);
                  setOpen(false);
                }}
                style={({ pressed }) => [
                  styles.option,
                  { backgroundColor: pressed || on ? colors.subtle : "transparent", opacity: item.disabled ? 0.5 : 1 },
                ]}
              >
                <View style={styles.flex}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{item.label}</Text>
                  {item.hint ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{item.hint}</Text> : null}
                </View>
                {on ? <Check size={18} color={colors.primary} /> : null}
              </Pressable>
            );
          }}
        />
      </Sheet>
    </>
  );
}

/** Radio rows, 56 pt, for short lists shown in place (pickup stops, earlier buses). */
export function ChoiceList<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; title: string; subtitle?: string | null; right?: string | null; disabled?: boolean }>;
  value: T | "";
  onChange: (v: T) => void;
  label: string;
}) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: SPACING.sm }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled: o.disabled }}
            accessibilityLabel={[o.title, o.subtitle, o.right].filter(Boolean).join(", ")}
            disabled={o.disabled}
            onPress={() => onChange(o.value)}
            style={[
              styles.choice,
              {
                borderColor: on ? colors.primary : colors.border,
                backgroundColor: on ? colors.brandSoft : colors.card,
                opacity: o.disabled ? 0.5 : 1,
              },
            ]}
          >
            <View style={[styles.radio, { borderColor: on ? colors.primary : colors.input, backgroundColor: on ? colors.primary : "transparent" }]}>
              {on ? <Check size={12} color={colors.primaryForeground} /> : null}
            </View>
            <View style={styles.flex}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                {o.title}
              </Text>
              {o.subtitle ? (
                <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={2}>
                  {o.subtitle}
                </Text>
              ) : null}
            </View>
            {o.right ? <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{o.right}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function TextArea(props: TextInputProps) {
  return <Input multiline textAlignVertical="top" {...props} style={[{ minHeight: 96 }, props.style]} />;
}

export function Chip({ label, selected, onPress, accessibilityLabel }: { label: string; selected: boolean; onPress: () => void; accessibilityLabel?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={[
        styles.chip,
        { backgroundColor: selected ? colors.primary : colors.card, borderColor: selected ? colors.primary : colors.border },
      ]}
    >
      <Text style={[TYPE.bodyStrong, { color: selected ? colors.primaryForeground : colors.foreground }]}>{label}</Text>
    </Pressable>
  );
}

/** Current time, refreshed every `ms` (for countdowns and "Today/Tomorrow"). */
export function useNow(ms = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/**
 * Photo URL the app can display. Web-relative paths (`/api/biometrics/portrait/...`) need the session, so they
 * are fetched through `apiFetch` once and kept as a data URI in the query cache (the pass photo shows offline).
 */
export function usePhotoSource(url: string | null | undefined): string | null {
  const trimmed = (url || "").trim();
  const needsAuth = trimmed.startsWith("/");
  const q = useQuery({
    queryKey: ["photo", trimmed],
    enabled: needsAuth,
    staleTime: 6 * 60 * 60 * 1000,
    gcTime: 7 * 24 * 60 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      const res = await apiFetch(trimmed);
      if (!res.ok) throw new Error("Photo not available.");
      const blob = await res.blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Photo not readable.")));
        reader.onerror = () => reject(new Error("Photo not readable."));
        reader.readAsDataURL(blob);
      });
    },
  });
  if (!trimmed) return null;
  if (trimmed.startsWith("data:") || /^https?:\/\//i.test(trimmed)) return trimmed;
  return q.data ?? null;
}

export function Avatar({
  name,
  photoUrl,
  size = 48,
  style,
}: {
  name: string | null | undefined;
  photoUrl?: string | null;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const src = usePhotoSource(photoUrl);
  const [failed, setFailed] = useState(false);
  const box = { width: size, height: size, borderRadius: size * 0.3 };
  if (src && !failed) {
    return (
      <Image
        source={{ uri: src }}
        onError={() => setFailed(true)}
        accessibilityLabel={name ? `Photo of ${name}` : "Photo"}
        style={[box, { backgroundColor: colors.subtle }, style as any]}
      />
    );
  }
  return (
    <View style={[box, styles.avatarFallback, { backgroundColor: colors.brandSoft }, style]} accessibilityLabel={name ? `${name}, no photo` : "No photo"}>
      <Text style={{ color: colors.brandText, fontWeight: "700", fontSize: Math.max(12, size * 0.34) }}>{initialsOf(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
  cardHeaderIcon: { width: 40, height: 40, borderRadius: RADII.control, alignItems: "center", justifyContent: "center" },
  cardHeaderAction: { flexShrink: 0 },
  infoRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: SPACING.lg },
  infoValue: { flexShrink: 1, textAlign: "right" },
  toggleRow: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: SPACING.md },
  sheetBackdrop: { flex: 1 },
  sheet: {
    borderTopLeftRadius: RADII.sheet,
    borderTopRightRadius: RADII.sheet,
    borderWidth: 1,
    paddingTop: SPACING.sm,
    maxHeight: "88%",
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
  },
  sheetHeader: { flexDirection: "row", alignItems: "center", paddingLeft: SPACING.lg, paddingRight: SPACING.sm, gap: SPACING.sm },
  sheetBody: { paddingHorizontal: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.sm },
  sheetScroll: { flexGrow: 0 },
  picker: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: RADII.control,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  option: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: SPACING.md, paddingHorizontal: SPACING.md, borderRadius: RADII.control },
  choice: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.md, borderRadius: RADII.control, borderWidth: 1 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  chip: { minHeight: 44, minWidth: 44, paddingHorizontal: SPACING.md, borderRadius: RADII.control, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
});
