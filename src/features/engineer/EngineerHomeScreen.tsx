/**
 * /engineer: transport engineer hub (web: HubDashboardView with its modules; RFID readers and Bus door displays are
 * status and on/off, the developer installs them), plus a
 * live status strip from the same APIs the module screens use: buses with a live position, recorders online, new
 * readers and card taps, door devices online.
 */
import { router } from "expo-router";
import { Text, View } from "react-native";
import { BookOpen, Cable, Camera, Cpu, MonitorSmartphone, Power, Radio, Settings2 } from "lucide-react-native";
import { Badge, ListRow, Screen, Skeleton, Stat } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useDataSources, useGateDevices, useLatestTap, useScreenFocused } from "./api";
import { LOCATION_KINDS } from "./schemas";

export function EngineerHomeScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const focused = useScreenFocused();
  const sources = useDataSources({ poll: focused });
  const tap = useLatestTap(false);
  const gate = useGateDevices(false);

  const rows = sources.data?.rows ?? [];
  const live = rows.filter((r) => LOCATION_KINDS.some((k) => r.lastSeen[k])).length;
  const recorders = rows.filter((r) => r.recorder).length;
  const recOnline = rows.filter((r) => r.recorder?.online).length;
  const busIds = new Set(rows.map((r) => r.busId));
  const mapped = new Set((tap.data?.buses ?? []).flatMap((b) => [b.rfidDeviceId, b.gpsDeviceId]).filter(Boolean).map((v) => String(v).toLowerCase().trim()));
  const newReaders = (tap.data?.unmappedDevices ?? []).filter((d) => !mapped.has(d.deviceId.toLowerCase().trim())).length;
  const newCards = tap.data?.unmappedList.length ?? 0;
  const doors = (gate.data?.devices ?? []).filter((d) => !d.revoked_at && (d.bus_id == null || !sources.data || busIds.has(d.bus_id)));
  const doorsOnline = doors.filter((d) => d.online).length;

  const modules: { screen: string; title: string; hint: string; Icon: typeof Camera; badge?: string; tone: "amber" | "green" | "neutral" }[] = [
    { screen: "cameras", title: "Bus cameras", hint: "Camera functions, live view and seat marking for each recorder.", Icon: Camera, badge: recorders ? `${recOnline}/${recorders} online` : undefined, tone: recOnline < recorders ? "amber" : "green" },
    { screen: "data-sources", title: "Bus data sources", hint: "Which device gives each bus its live position; link recorders.", Icon: Cable, badge: undefined, tone: "neutral" },
    { screen: "esp32", title: "ESP32 readers and door cameras", hint: "Pair RFID readers, GPS units and door cameras to buses.", Icon: Cpu, badge: newReaders ? `${newReaders} new` : undefined, tone: "amber" },
    { screen: "rfid", title: "RFID cards", hint: "Give students their RFID cards and check the last tap.", Icon: Radio, badge: newCards ? `${newCards} new` : undefined, tone: "amber" },
    { screen: "rfid-readers", title: "RFID readers", hint: "See each bus's card reader and switch it on or off.", Icon: Power, badge: undefined, tone: "neutral" },
    { screen: "bus-displays", title: "Bus door displays", hint: "See each bus's door screen and switch it on or off. The developer installs them.", Icon: MonitorSmartphone, badge: undefined, tone: "neutral" },
    { screen: "transit", title: "Transit settings", hint: "Boarding checks, walking distance, ride time and roll call timing.", Icon: Settings2, badge: undefined, tone: "neutral" },
  ];

  return (
    <Screen onRefresh={() => Promise.all([sources.refetch(), tap.refetch(), gate.refetch()])}>
      <View style={{ gap: 4 }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]} accessibilityRole="header">
          Transport engineer
        </Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Technical setup for your campuses.</Text>
      </View>

      {sources.data ? (
        <View style={{ gap: SPACING.sm }}>
          <View style={{ flexDirection: "row", gap: SPACING.sm }}>
            <Stat label="Buses" value={rows.length} />
            <Stat label="Position live" value={live} tone={live ? "success" : "default"} />
            <Stat label="Recorders online" value={recorders ? `${recOnline}/${recorders}` : "0"} tone={recorders && recOnline < recorders ? "warning" : "default"} />
          </View>
          <View style={{ flexDirection: "row", gap: SPACING.sm }}>
            <Stat label="New readers" value={tap.data ? newReaders : "–"} tone={newReaders ? "warning" : "default"} />
            <Stat label="New card taps" value={tap.data ? newCards : "–"} tone={newCards ? "warning" : "default"} />
            <Stat label="Door devices on" value={gate.data ? `${doorsOnline}/${doors.length}` : "–"} />
          </View>
        </View>
      ) : sources.isError ? (
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Live status is not available right now. Pull down to try again.</Text>
      ) : (
        <Skeleton lines={2} height={64} />
      )}

      <View style={{ gap: SPACING.sm }}>
        {modules.map((m) => (
          <ListRow
            key={m.screen}
            label={m.title}
            hint={m.hint}
            icon={<m.Icon size={18} color={colors.primary} />}
            right={m.badge ? <Badge tone={m.tone}>{m.badge}</Badge> : undefined}
            onPress={() => router.push(to(m.screen))}
          />
        ))}
        <ListRow label="How it works" hint="Step-by-step help for each task." icon={<BookOpen size={18} color={colors.primary} />} onPress={() => router.push(to("help"))} />
      </View>
    </Screen>
  );
}
