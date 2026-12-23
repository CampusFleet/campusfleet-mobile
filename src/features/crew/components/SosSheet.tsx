/**
 * SOS: report a problem on this run to the transport office (POST /api/crew/sos). Medical and breakdown ring the
 * managers like a call; traffic is a normal notification. The phone's position is sent when location is allowed.
 */
import { useState } from "react";
import { Text } from "react-native";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { Clock, ShieldAlert, Wrench } from "lucide-react-native";
import { Alert, Button, Field, Input } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useSos, type SosType } from "../api";
import { Sheet } from "./Sheet";
import { toast } from "./Toast";

const TYPES: { type: SosType; label: string; Icon: typeof Wrench }[] = [
  { type: "BREAKDOWN", label: "Bus breakdown", Icon: Wrench },
  { type: "TRAFFIC", label: "Traffic jam or road blocked", Icon: Clock },
  { type: "MEDICAL", label: "Medical emergency or accident", Icon: ShieldAlert },
];

async function currentFix(): Promise<{ latitude: number; longitude: number } | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== "granted") return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 120_000 });
    const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return pos ? { latitude: pos.coords.latitude, longitude: pos.coords.longitude } : null;
  } catch {
    return null;
  }
}

export function SosSheet({
  open,
  onClose,
  tripId,
  fix,
}: {
  open: boolean;
  onClose: () => void;
  tripId: string;
  /** Live GPS fix when the screen already has one (driver console). */
  fix?: { latitude: number; longitude: number } | null;
}) {
  const { colors } = useTheme();
  const sos = useSos(tripId);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState<SosType | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (type: SosType) => {
    setSending(type);
    setError(null);
    const where = fix ?? (await currentFix());
    sos.mutate(
      { type, ...(note.trim() ? { note: note.trim().slice(0, 500) } : {}), ...(where ?? {}) },
      {
        onSuccess: () => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          toast("Reported to the transport office.");
          setNote("");
          onClose();
        },
        // Shown in the sheet (a toast would sit behind it).
        onError: (e) => setError(`${e.message || "The report was not sent."} Try again or call the transport office.`),
        onSettled: () => setSending(null),
      }
    );
  };

  return (
    <Sheet open={open} onClose={onClose} title="SOS: report to the transport office">
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
        Your bus is sent with the report, and your location when the phone has a GPS fix.
      </Text>
      <Field label="Note (optional)" hint="For example: which stop, what happened.">
        <Input value={note} onChangeText={setNote} maxLength={500} placeholder="Add a short note" />
      </Field>
      {error ? <Alert tone="danger" title="Not sent">{error}</Alert> : null}
      {TYPES.map(({ type, label, Icon }) => (
        <Button
          key={type}
          variant="danger"
          size="lg"
          block
          label={label}
          icon={<Icon size={20} color={colors.danger} />}
          loading={sending === type}
          disabled={sending !== null}
          onPress={() => void send(type)}
          style={{ justifyContent: "flex-start" }}
        />
      ))}
    </Sheet>
  );
}
