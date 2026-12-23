/**
 * Date and time inputs without a native picker dependency: typed YYYY-MM-DD / HH:MM with validation, a day
 * stepper and quick "Today / Tomorrow" chips. Values are IST calendar days, like the web's <input type=date>.
 */
import { View } from "react-native";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { Field, IconButton, Input } from "@/components/ui";
import { SPACING } from "@/constants/theme";
import { to12h } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import { formatDay, isDay, isHm, todayIst } from "./ui";

function shift(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function DayField({
  label,
  value,
  onChange,
  min,
  max,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  min?: string;
  max?: string;
}) {
  const { colors } = useTheme();
  const ok = isDay(value);
  const tooEarly = ok && min ? value < min : false;
  const tooLate = ok && max ? value > max : false;
  const error = !ok ? "Use YYYY-MM-DD" : tooEarly ? `On or after ${formatDay(min!)}` : tooLate ? `On or before ${formatDay(max!)}` : null;
  const step = (n: number) => {
    const base = ok ? value : min || todayIst();
    let next = shift(base, n);
    if (min && next < min) next = min;
    if (max && next > max) next = max;
    onChange(next);
  };
  return (
    <Field label={label} hint={ok ? formatDay(value) : undefined} error={error}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.xs }}>
        <IconButton label={`${label}: previous day`} icon={<ChevronLeft size={18} color={colors.foreground} />} onPress={() => step(-1)} />
        <Input
          value={value}
          onChangeText={onChange}
          keyboardType="numbers-and-punctuation"
          maxLength={10}
          placeholder="2026-12-31"
          accessibilityLabel={label}
          style={{ flex: 1, textAlign: "center" }}
        />
        <IconButton label={`${label}: next day`} icon={<ChevronRight size={18} color={colors.foreground} />} onPress={() => step(1)} />
      </View>
    </Field>
  );
}

export function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const ok = isHm(value);
  return (
    <Field label={label} hint={ok ? (to12h(value) ?? undefined) : undefined} error={ok ? null : "Use 24-hour HH:MM, e.g. 09:30"}>
      <Input value={value} onChangeText={onChange} keyboardType="numbers-and-punctuation" maxLength={5} placeholder="09:30" accessibilityLabel={label} />
    </Field>
  );
}
