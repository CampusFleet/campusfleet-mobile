/**
 * Searchable bus list (`BusChoiceList`) and a sheet around it (`BusPickerSheet`) for ESP32 reader and door camera
 * pairing. With `askDeviceId` the sheet first asks for the reader's MAC / device ID, in the same sheet (two system
 * modals swapped at once do not show reliably on iOS).
 */
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Bus as BusIcon, Check } from "lucide-react-native";
import { Badge, Button, Field, Input } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import type { DeskBus } from "../schemas";
import { Mono, Sheet } from "./kit";

export function BusChoiceList({
  buses,
  selected,
  onSelect,
  deviceId,
}: {
  buses: DeskBus[];
  selected: number | null;
  onSelect: (bus: DeskBus) => void;
  /** Reader being paired: buses that already have another reader show "Replaces …". */
  deviceId?: string;
}) {
  const { colors } = useTheme();
  const [search, setSearch] = useState("");
  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return buses.slice(0, 30);
    return buses
      .filter(
        (b) =>
          String(b.busNumber).toLowerCase().includes(q) ||
          String(b.registrationNo ?? "").toLowerCase().includes(q) ||
          (b.model ?? "").toLowerCase().includes(q) ||
          (b.rfidDeviceId ?? "").toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [buses, search]);

  return (
    <>
      <Field label="Search buses">
        <Input value={search} onChangeText={setSearch} placeholder="Bus number, registration, model" autoCorrect={false} />
      </Field>
      <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Choose a bus ({list.length})</Text>
      <View style={{ gap: 6 }}>
        {list.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground, textAlign: "center", padding: SPACING.lg }]}>No buses match.</Text> : null}
        {list.map((b) => {
          const on = b.id === selected;
          const other = deviceId && b.rfidDeviceId && b.rfidDeviceId !== deviceId ? b.rfidDeviceId : null;
          const sub = [b.registrationNo, b.capacity ? `${b.capacity} seats` : null, b.model].filter(Boolean).join(" · ");
          return (
            <Pressable
              key={b.id}
              onPress={() => onSelect(b)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Bus ${b.busNumber}${other ? `, replaces reader ${other}` : ""}`}
              style={{
                minHeight: 56,
                flexDirection: "row",
                alignItems: "center",
                gap: SPACING.md,
                padding: SPACING.md,
                borderRadius: RADII.control,
                borderWidth: 1,
                borderColor: on ? colors.primary : colors.border,
                backgroundColor: on ? colors.brandSoft : colors.card,
              }}
            >
              <BusIcon size={18} color={colors.primary} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Bus {b.busNumber}</Text>
                {sub ? (
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                    {sub}
                  </Text>
                ) : null}
              </View>
              {other ? <Badge tone="amber">{`Replaces ${other}`}</Badge> : on ? <Badge tone="blue">Selected</Badge> : null}
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

export function BusPickerSheet({
  open,
  title,
  buses,
  initialBusId,
  deviceId,
  askDeviceId,
  confirmLabel,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  buses: DeskBus[];
  initialBusId?: number | null;
  deviceId?: string;
  /** Ask for the reader's MAC / device ID first (manual pairing). */
  askDeviceId?: boolean;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: (bus: DeskBus, deviceId: string) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [selected, setSelected] = useState<number | null>(initialBusId ?? null);
  const [typed, setTyped] = useState("");
  const [step, setStep] = useState<"device" | "bus">(askDeviceId ? "device" : "bus");
  const [typedError, setTypedError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setSelected(initialBusId ?? null);
    setTyped("");
    setTypedError(null);
    setStep(askDeviceId ? "device" : "bus");
  }, [open, initialBusId, askDeviceId]);

  const device = askDeviceId ? typed.trim() : deviceId ?? "";
  const chosen = buses.find((b) => b.id === selected) ?? null;

  const next = () => {
    if (!typed.trim()) return setTypedError("Enter the reader's MAC address or device ID.");
    setTypedError(null);
    // A reader already on a bus starts with that bus selected.
    const existing = buses.find((b) => (b.rfidDeviceId ?? "").toLowerCase().trim() === typed.trim().toLowerCase());
    if (existing) setSelected(existing.id);
    setStep("bus");
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={step === "device" ? "Enter reader ID" : title}
      footer={
        step === "device" ? (
          <>
            <Button label="Next: choose bus" onPress={next} />
            <Button variant="secondary" label="Cancel" onPress={onClose} />
          </>
        ) : (
          <>
            <Button
              label={confirmLabel}
              icon={busy ? undefined : <Check size={16} color={colors.primaryForeground} />}
              loading={busy}
              disabled={!chosen}
              onPress={() => chosen && onConfirm(chosen, device)}
            />
            <Button variant="secondary" label="Cancel" onPress={onClose} />
          </>
        )
      }
    >
      {step === "device" ? (
        <Field label="MAC address or device ID" error={typedError}>
          <Input value={typed} onChangeText={setTyped} placeholder="24:6F:28:AB:12:CD" autoCapitalize="characters" autoCorrect={false} onSubmitEditing={next} returnKeyType="next" />
        </Field>
      ) : (
        <>
          {device ? (
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
              Reader: <Mono strong>{device}</Mono>
            </Text>
          ) : null}
          {error ? <Text style={[TYPE.labelStrong, { color: colors.danger }]}>{error}</Text> : null}
          <BusChoiceList buses={buses} selected={selected} onSelect={(b) => setSelected(b.id)} deviceId={device || undefined} />
        </>
      )}
    </Sheet>
  );
}
