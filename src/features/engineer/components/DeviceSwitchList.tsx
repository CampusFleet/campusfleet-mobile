/**
 * The engineer's on/off list for one kind of bus device (RFID reader or door display): an "All buses" switch, then
 * each bus with its status and its own switch. A bus without an installed device has its switch off and disabled.
 * PATCH /api/engineer/devices/switch (platform docs/DEVICE_SETUP_SPLIT.md).
 */
import { useState } from "react";
import { Text, View } from "react-native";
import { BusFront } from "lucide-react-native";
import { Alert, Badge, Card, EmptyState, type Tone } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useDeviceSwitch } from "../api";
import { NOT_INSTALLED_TEXT, allBusesOn, onCountText, type DeviceKindName } from "../logic";
import type { DeviceSwitchBody } from "../schemas";
import { SwitchRow, kitStyles } from "./kit";

export interface SwitchBusRow {
  busId: number;
  busNumber: number;
  registrationNo: string | null;
  installed: boolean;
  on: boolean;
  badge: { label: string; tone: Tone };
  /** Status lines under the bus name (setup, last seen, …). */
  lines: string[];
}

const NOUN: Record<DeviceKindName, string> = { reader: "RFID reader", display: "door display" };

export function DeviceSwitchList({ device, rows }: { device: DeviceKindName; rows: SwitchBusRow[] }) {
  const { colors } = useTheme();
  const toggle = useDeviceSwitch();
  const [error, setError] = useState<string | null>(null);
  const kind = device === "reader" ? "rfid" : "door";
  const noun = NOUN[device];
  const anyInstalled = rows.some((r) => r.installed);
  const pending = toggle.isPending ? toggle.variables : undefined;

  const send = (body: DeviceSwitchBody) => {
    setError(null);
    toggle.mutate(body, { onError: (e) => setError(e.message || "Could not change the setting. Try again.") });
  };
  // While a change is on its way, the switch shows the new value.
  const shown = (row: SwitchBusRow) => (pending && (pending.all || pending.busId === row.busId) && row.installed ? pending.on : row.on);
  const allOn = pending?.all ? pending.on : allBusesOn(rows);

  if (rows.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<BusFront size={22} color={colors.mutedForeground} />}
          title="No buses on your campus"
          description="Your campus is assigned when an administrator sets your role on Accounts and roles."
        />
      </Card>
    );
  }

  return (
    <>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <SwitchRow
        label="All buses"
        description={anyInstalled ? onCountText(rows) : NOT_INSTALLED_TEXT[device]}
        value={allOn}
        disabled={!anyInstalled || toggle.isPending}
        onChange={(on) => send({ kind, all: true, on })}
      />
      {rows.map((row) => (
        <Card key={row.busId}>
          <View style={kitStyles.between}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{`Bus ${row.busNumber}`}</Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                {row.registrationNo || "Registration not set"}
              </Text>
            </View>
            <Badge tone={row.badge.tone}>{row.badge.label}</Badge>
          </View>
          {row.lines.map((l) => (
            <Text key={l} style={[TYPE.label, { color: colors.mutedForeground }]}>
              {l}
            </Text>
          ))}
          <SwitchRow
            label={`Bus ${row.busNumber} ${noun}`}
            description={row.installed ? undefined : NOT_INSTALLED_TEXT[device]}
            value={row.installed && shown(row)}
            disabled={!row.installed || toggle.isPending}
            onChange={(on) => send({ kind, busId: row.busId, on })}
          />
        </Card>
      ))}
    </>
  );
}
