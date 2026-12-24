import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react-native";
import { RADII, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "success";
export type ButtonSize = "md" | "lg";

export function Button({
  children,
  label,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  block = false,
  icon,
  style,
  ...rest
}: Omit<PressableProps, "style" | "children"> & {
  children?: ReactNode;
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  block?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const isDisabled = disabled || loading;

  const palette = {
    primary: { bg: colors.primary, border: colors.primary, fg: colors.primaryForeground },
    secondary: { bg: colors.card, border: colors.border, fg: colors.foreground },
    ghost: { bg: "transparent", border: "transparent", fg: colors.foreground },
    danger: { bg: colors.dangerSoft, border: colors.dangerBorder, fg: colors.danger },
    success: { bg: colors.success, border: colors.success, fg: "#ffffff" },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      {...rest}
      style={({ pressed }) => [
        styles.btnBase,
        {
          minHeight: size === "lg" ? 56 : 44,
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderWidth: variant === "ghost" ? 0 : 1,
          opacity: isDisabled ? 0.55 : pressed ? 0.84 : 1,
          alignSelf: block ? "stretch" : undefined,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} />
      ) : (
        icon
      )}
      {label ? (
        <Text style={[styles.btnText, { color: palette.fg, fontSize: size === "lg" ? 16 : 14 }]} numberOfLines={1}>
          {label}
        </Text>
      ) : typeof children === "string" ? (
        <Text style={[styles.btnText, { color: palette.fg, fontSize: size === "lg" ? 16 : 14 }]} numberOfLines={1}>
          {children}
        </Text>
      ) : (
        children
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  label,
  variant = "secondary",
  size = 44,
  disabled = false,
  style,
  ...rest
}: Omit<PressableProps, "style"> & {
  icon: ReactNode;
  label: string;
  variant?: "primary" | "secondary" | "ghost";
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const bg = variant === "primary" ? colors.primary : variant === "secondary" ? colors.card : "transparent";
  const borderColor = variant === "secondary" ? colors.border : "transparent";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={4}
      {...rest}
      style={({ pressed }) => [
        styles.iconBtn,
        {
          width: Math.max(44, size),
          height: Math.max(44, size),
          borderRadius: RADII.control,
          backgroundColor: bg,
          borderColor,
          borderWidth: variant === "secondary" ? 1 : 0,
          opacity: disabled ? 0.45 : pressed ? 0.82 : 1,
        },
        style,
      ]}
    >
      {icon}
    </Pressable>
  );
}

export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{children}</Text>;
}

export type Tone = "neutral" | "brand" | "green" | "amber" | "red" | "blue";

export function Badge({
  children,
  tone = "neutral",
  dot = false,
  icon,
}: {
  children: ReactNode;
  tone?: Tone;
  dot?: boolean;
  icon?: ReactNode;
}) {
  const { colors } = useTheme();
  const t = {
    neutral: { bg: colors.subtle, fg: colors.mutedForeground, border: colors.border },
    brand: { bg: colors.brandSoft, fg: colors.brandText, border: colors.brandBorder },
    green: { bg: colors.successSoft, fg: colors.success, border: colors.successBorder },
    amber: { bg: colors.warningSoft, fg: colors.warning, border: colors.warningBorder },
    red: { bg: colors.dangerSoft, fg: colors.danger, border: colors.dangerBorder },
    blue: { bg: colors.infoSoft, fg: colors.info, border: colors.infoBorder },
  }[tone];

  return (
    <View style={[styles.badge, { backgroundColor: t.bg, borderColor: t.border }]}>
      {dot ? <View style={[styles.dot, { backgroundColor: t.fg }]} /> : null}
      {icon}
      <Text style={[TYPE.labelStrong, { color: t.fg }]} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

export function Alert({
  tone = "info",
  title,
  children,
  style,
}: {
  tone?: "info" | "success" | "warning" | "danger";
  title?: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const t = {
    info: { bg: colors.infoSoft, border: colors.infoBorder, fg: colors.info, Icon: Info },
    success: { bg: colors.successSoft, border: colors.successBorder, fg: colors.success, Icon: CheckCircle2 },
    warning: { bg: colors.warningSoft, border: colors.warningBorder, fg: colors.warning, Icon: TriangleAlert },
    danger: { bg: colors.dangerSoft, border: colors.dangerBorder, fg: colors.danger, Icon: AlertCircle },
  }[tone];

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.alert,
        { backgroundColor: t.bg, borderColor: t.border },
        style,
      ]}
    >
      <t.Icon size={18} color={t.fg} style={{ marginTop: 1 }} />
      <View style={styles.alertBody}>
        {title ? <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{title}</Text> : null}
        <Text style={[TYPE.body, { color: tone === "danger" ? t.fg : colors.foreground, fontSize: 13, lineHeight: 19 }]}>
          {children}
        </Text>
      </View>
    </View>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>{label}</Text>
      {children}
      {hint && !error ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{hint}</Text> : null}
      {error ? <Text style={[TYPE.labelStrong, { color: colors.danger }]}>{error}</Text> : null}
    </View>
  );
}

export function Input({
  style,
  ...rest
}: TextInputProps) {
  const { colors } = useTheme();
  return (
    <TextInput
      placeholderTextColor={colors.mutedForeground}
      {...rest}
      style={[
        styles.input,
        {
          backgroundColor: colors.subtle,
          borderColor: colors.input,
          color: colors.foreground,
        },
        style,
      ]}
    />
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.seg,
        { backgroundColor: colors.subtle, borderColor: colors.border },
      ]}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.value)}
            style={[
              styles.segBtn,
              active && { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
            ]}
          >
            <Text
              style={[
                TYPE.bodyStrong,
                { fontSize: 13, color: active ? colors.primary : colors.mutedForeground },
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string | number;
  tone?: "default" | "primary" | "success" | "warning" | "danger";
}) {
  const { colors } = useTheme();
  const fg =
    tone === "primary"
      ? colors.primary
      : tone === "success"
        ? colors.success
        : tone === "warning"
          ? colors.warning
          : tone === "danger"
            ? colors.danger
            : colors.foreground;

  return (
    <View style={[styles.stat, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
      <Text style={[TYPE.stat, { color: fg }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
        {icon}
      </View>
      <Text style={[TYPE.sectionTitle, { color: colors.foreground, textAlign: "center" }]}>{title}</Text>
      <Text style={[TYPE.body, { color: colors.mutedForeground, textAlign: "center", maxWidth: 320 }]}>
        {description}
      </Text>
      {action ? <View style={{ marginTop: 6 }}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  btnBase: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
    borderRadius: RADII.control,
  },
  btnText: {
    fontWeight: "600",
  },
  iconBtn: {
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    borderRadius: RADII.card,
    padding: 16,
    gap: 10,
    borderWidth: 1,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  alert: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: RADII.control,
    borderWidth: 1,
  },
  alertBody: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  field: {
    gap: 6,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: RADII.control,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16, // Prevents iOS auto-zoom per design.md section 5
  },
  seg: {
    flexDirection: "row",
    borderRadius: RADII.control,
    padding: 4,
    gap: 4,
    borderWidth: 1,
  },
  segBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  stat: {
    flex: 1,
    minWidth: 0,
    borderRadius: RADII.control,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderWidth: 1,
    alignItems: "center",
    gap: 2,
  },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 28,
    paddingHorizontal: 16,
    gap: 8,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
});
export { CONTENT_MAX_WIDTH, ListRow, QueryState, Screen, Skeleton } from "./screen";
export { InfoTip, useInfoRow, WithInfo, type InfoProp } from "./InfoTip";
