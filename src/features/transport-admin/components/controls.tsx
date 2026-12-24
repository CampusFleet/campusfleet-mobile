/**
 * Small building blocks for the transport admin screens that the shared design system does not have yet:
 * filter chips, a search field, a labelled switch, key/value rows, a picker that opens a searchable list,
 * a short-lived result banner, a step indicator and "show more" paging for long lists.
 * Reusable by the other admin portals (see docs/phases/rebuild-phase-4a-transport-admin.md).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { Check, ChevronDown, Search, X } from "lucide-react-native";
import { Alert, Button, EmptyState, Field, Input, useInfoRow, WithInfo, type InfoProp } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { FormSheet } from "./FormSheet";

// ── Filter chips ───────────────────────────────────────────────────────────

export function Chips<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={label} contentContainerStyle={styles.chips}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${o.label}${o.count != null ? `, ${o.count}` : ""}`}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: on ? colors.primary : colors.card,
                borderColor: on ? colors.primary : colors.border,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            {on ? <Check size={14} color={colors.primaryForeground} /> : null}
            <Text style={[TYPE.labelStrong, { fontSize: 13, color: on ? colors.primaryForeground : colors.foreground }]} numberOfLines={1}>
              {o.label}
              {o.count != null ? ` (${o.count})` : ""}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// ── Search ─────────────────────────────────────────────────────────────────

export function SearchField({ value, onChange, placeholder, label = "Search" }: { value: string; onChange: (v: string) => void; placeholder: string; label?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.searchWrap}>
      <Search size={16} color={colors.mutedForeground} style={styles.searchIcon} />
      <Input
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        accessibilityLabel={label}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        style={{ paddingLeft: 38, paddingRight: value ? 44 : 14 }}
      />
      {value ? (
        <Pressable onPress={() => onChange("")} accessibilityRole="button" accessibilityLabel="Clear search" style={styles.searchClear} hitSlop={4}>
          <X size={16} color={colors.mutedForeground} />
        </Pressable>
      ) : null}
    </View>
  );
}

// ── Switch with label ─────────────────────────────────────────────────────

export function ToggleRow({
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
  onChange: (v: boolean) => void;
  disabled?: boolean;
  /** ⓘ after the label (also an "About …" screen reader action on the row). */
  info?: InfoProp;
}) {
  const { colors } = useTheme();
  const tip = useInfoRow(info, label, () => !disabled && onChange(!value));
  return (
    <Pressable
      onPress={() => !disabled && onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={description ? `${label}. ${description}` : label}
      {...tip.a11y}
      style={[styles.toggle, { borderColor: colors.border, opacity: disabled ? 0.55 : 1 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <WithInfo info={info} label={label} open={tip.open} onOpenChange={tip.setOpen}>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{label}</Text>
        </WithInfo>
        {description ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{description}</Text> : null}
      </View>
      <Text style={[TYPE.labelStrong, { color: value ? colors.success : colors.mutedForeground }]}>{value ? "On" : "Off"}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors.success, false: colors.input }}
        importantForAccessibility="no"
        accessibilityElementsHidden
      />
    </Pressable>
  );
}

// ── Key / value rows ───────────────────────────────────────────────────────

export function KeyValue({ rows }: { rows: Array<[string, ReactNode]> }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {rows.map(([k, v]) => (
        <View key={k} style={styles.kv}>
          <Text style={[TYPE.label, { color: colors.mutedForeground, flexShrink: 0 }]}>{k}</Text>
          {typeof v === "string" || typeof v === "number" ? (
            <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1, textAlign: "right" }]} selectable>
              {v}
            </Text>
          ) : (
            <View style={{ flex: 1, alignItems: "flex-end" }}>{v}</View>
          )}
        </View>
      ))}
    </View>
  );
}

// ── Option picker (select) ────────────────────────────────────────────────

export interface PickerOption {
  value: string;
  label: string;
  hint?: string;
}

export function OptionPicker({
  label,
  value,
  options,
  onChange,
  placeholder = "Choose",
  hint,
  error,
  disabled,
  searchable,
  emptyText = "Nothing to choose from yet.",
}: {
  label: string;
  value: string;
  options: PickerOption[];
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string | null;
  disabled?: boolean;
  searchable?: boolean;
  emptyText?: string;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const current = options.find((o) => o.value === value);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? options.filter((o) => `${o.label} ${o.hint || ""}`.toLowerCase().includes(s)) : options;
  }, [options, q]);
  const paged = usePaged(shown, 60);
  return (
    <Field label={label} hint={hint} error={error}>
      <Pressable
        onPress={() => {
          if (disabled) return;
          setQ("");
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current ? current.label : placeholder}`}
        accessibilityState={{ disabled }}
        style={[styles.pickerBtn, { backgroundColor: colors.subtle, borderColor: error ? colors.danger : colors.input, opacity: disabled ? 0.55 : 1 }]}
      >
        <View style={{ flex: 1 }}>
          <Text style={[TYPE.body, { fontSize: 16, color: current ? colors.foreground : colors.mutedForeground }]} numberOfLines={1}>
            {current ? current.label : placeholder}
          </Text>
          {current?.hint ? (
            <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
              {current.hint}
            </Text>
          ) : null}
        </View>
        <ChevronDown size={18} color={colors.mutedForeground} />
      </Pressable>
      <FormSheet open={open} title={label} onClose={() => setOpen(false)}>
        {searchable || options.length > 12 ? <SearchField value={q} onChange={setQ} placeholder="Search" /> : null}
        {shown.length === 0 ? (
          <EmptyState icon={<Search size={22} color={colors.mutedForeground} />} title={options.length ? "Nothing matches" : "Nothing here"} description={options.length ? "Try another search." : emptyText} />
        ) : (
          <View style={{ gap: 8 }}>
            {paged.items.map((o) => {
              const on = o.value === value;
              return (
                <Pressable
                  key={o.value || "__none"}
                  onPress={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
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
            {paged.more}
          </View>
        )}
      </FormSheet>
    </Field>
  );
}

// ── Result banner ─────────────────────────────────────────────────────────

type FlashTone = "success" | "danger" | "info" | "warning";

/** A result message shown at the top of the screen for a few seconds (and read out by screen readers). */
export function useFlash(): [ReactNode, (text: string, tone?: FlashTone) => void] {
  const [msg, setMsg] = useState<{ text: string; tone: FlashTone } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const show = useCallback((text: string, tone: FlashTone = "success") => {
    setMsg({ text, tone });
    AccessibilityInfo.announceForAccessibility(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), tone === "danger" ? 8000 : 5000);
  }, []);
  const node = msg ? (
    <Alert tone={msg.tone} title={msg.tone === "danger" ? "Not saved" : undefined}>
      {msg.text}
    </Alert>
  ) : null;
  return [node, show];
}

/** Error text from anything thrown by the API client. */
export const errorText = (e: unknown, fallback = "Something went wrong. Try again.") => (e instanceof Error && e.message ? e.message : fallback);

// ── Paging ────────────────────────────────────────────────────────────────

/** Shows the first `size` items and a "Show more" button (long lists stay fast on phones). */
export function usePaged<T>(items: T[], size = 40): { items: T[]; more: ReactNode } {
  const [count, setCount] = useState(size);
  useEffect(() => setCount(size), [items.length, size]);
  const left = items.length - count;
  return {
    items: items.slice(0, count),
    more:
      left > 0 ? (
        <Button variant="secondary" label={`Show ${Math.min(left, size)} more (${left} left)`} onPress={() => setCount((c) => c + size)} />
      ) : null,
  };
}

// ── Step indicator ────────────────────────────────────────────────────────

export function Steps({ steps, current }: { steps: string[]; current: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.steps} accessibilityRole="progressbar" accessibilityLabel={`Step ${current + 1} of ${steps.length}: ${steps[current]}`}>
      {steps.map((s, i) => {
        const done = i < current;
        const on = i === current;
        return (
          <View key={s} style={styles.step}>
            <View
              style={[
                styles.stepDot,
                { backgroundColor: on || done ? colors.primary : colors.subtle, borderColor: on || done ? colors.primary : colors.border },
              ]}
            >
              {done ? <Check size={12} color={colors.primaryForeground} /> : <Text style={[TYPE.labelStrong, { color: on ? colors.primaryForeground : colors.mutedForeground }]}>{i + 1}</Text>}
            </View>
            <Text style={[TYPE.label, { color: on ? colors.foreground : colors.mutedForeground, textAlign: "center" }]} numberOfLines={1}>
              {s}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

// ── Weekday toggles ───────────────────────────────────────────────────────

export function DayToggles<T extends string>({ days, value, onToggle, label }: { days: T[]; value: (d: T) => boolean; onToggle: (d: T) => void; label: string }) {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel={label} style={styles.days}>
      {days.map((d) => {
        const on = value(d);
        const name = d.charAt(0).toUpperCase() + d.slice(1).toLowerCase();
        return (
          <Pressable
            key={d}
            onPress={() => onToggle(d)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${name}: ${on ? "on" : "off"}`}
            style={[styles.day, { backgroundColor: on ? colors.primary : colors.card, borderColor: on ? colors.primary : colors.border }]}
          >
            <Text style={[TYPE.labelStrong, { color: on ? colors.primaryForeground : colors.foreground }]}>{name.slice(0, 3)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Section heading with an optional action on the right. `info` adds an ⓘ tip after the title. */
export function SectionHead({ title, action, subtitle, info }: { title: string; action?: ReactNode; subtitle?: string; info?: InfoProp }) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionHead}>
      <View style={{ flex: 1, gap: 2 }}>
        <WithInfo info={info} label={title}>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground }]} accessibilityRole="header">
            {title}
          </Text>
        </WithInfo>
        {subtitle ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{subtitle}</Text> : null}
      </View>
      {action}
    </View>
  );
}

/** Row of equal-width items (stats, buttons) that wraps on narrow phones. */
export function Row({ children, gap = SPACING.sm, wrap = false }: { children: ReactNode; gap?: number; wrap?: boolean }) {
  return <View style={{ flexDirection: "row", gap, flexWrap: wrap ? "wrap" : "nowrap", alignItems: "stretch" }}>{children}</View>;
}

const styles = StyleSheet.create({
  chips: { gap: 8, paddingVertical: 2 },
  chip: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: RADII.pill, borderWidth: 1 },
  searchWrap: { justifyContent: "center" },
  searchIcon: { position: "absolute", left: 14, zIndex: 1 },
  searchClear: { position: "absolute", right: 4, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  toggle: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.md, borderRadius: RADII.control, borderWidth: 1 },
  kv: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: SPACING.md },
  pickerBtn: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADII.control, borderWidth: 1 },
  option: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 8, padding: SPACING.md, borderRadius: RADII.control, borderWidth: 1 },
  steps: { flexDirection: "row", gap: 4 },
  step: { flex: 1, alignItems: "center", gap: 4 },
  stepDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  days: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  day: { minWidth: 48, minHeight: 44, paddingHorizontal: 10, borderRadius: RADII.control, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
});
