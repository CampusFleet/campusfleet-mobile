/** /transport-manager/buses: bus monitor directory (web BusFleetDirectoryView). Polls every 20 s. */
import { useMemo, useState } from "react";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { BusFront, Camera, ChevronRight, MapPin, ShieldAlert, Video, Wifi, Zap } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, QueryState, Screen, Skeleton, Stat } from "@/components/ui";
import { RADII, SPACING } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useBusDirectory } from "../api";
import { BadgeRow, Body, ChipTabs, Muted, StatCell, StatGrid } from "../components/kit";
import { CHANNEL_LABEL } from "../components/channel";
import type { BusDirectoryItem } from "../schemas";

import { busGpsLive as gpsLive, filterBuses, type BusFilter as Filter } from "../logic";


export function BusDirectoryScreen() {
  const q = useBusDirectory();
  return (
    <Screen onRefresh={() => q.refetch()}>
      <QueryState query={q} skeleton={<Skeleton lines={4} height={120} />}>
        {(d) => <Directory buses={d.buses} migrationReady={d.migrationReady} />}
      </QueryState>
    </Screen>
  );
}

function Directory({ buses, migrationReady }: { buses: BusDirectoryItem[]; migrationReady: boolean }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");
  const stats = useMemo(
    () => ({
      gpsLive: buses.filter(gpsLive).length,
      mdvrReady: buses.filter((b) => b.mdvr.configured).length,
      activeAlerts: buses.reduce((s, b) => s + b.alerts.active, 0),
      withAlerts: buses.filter((b) => b.alerts.active > 0).length,
    }),
    [buses]
  );
  const filtered = useMemo(() => filterBuses(buses, filter, query), [buses, filter, query]);

  return (
    <>
      <Body>Pick a bus to see its recorder health, live camera, alerts and boarding roster.</Body>
      <Button variant="secondary" label="Live fleet map" icon={<MapPin size={16} color={colors.primary} />} onPress={() => router.push(to("live"))} />
      {!migrationReady ? (
        <Alert tone="warning" title="Recorder settings need a database update">
          Ask the developer to apply 20261130_mdvr_device_config.sql. Live GPS, trips, alerts and Face ID captures load normally.
        </Alert>
      ) : null}
      <StatGrid>
        <StatCell><Stat label="Buses" value={buses.length} /></StatCell>
        <StatCell><Stat label="GPS live (3 min)" value={stats.gpsLive} tone="success" /></StatCell>
        <StatCell><Stat label="Recorder linked" value={stats.mdvrReady} /></StatCell>
        <StatCell><Stat label={stats.activeAlerts > 0 ? "Open alerts" : "Open alerts, all clear"} value={stats.activeAlerts} tone={stats.activeAlerts > 0 ? "danger" : "default"} /></StatCell>
      </StatGrid>
      <ChipTabs<Filter>
        label="Filter buses"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "ALL", label: `All (${buses.length})` },
          { value: "GPS_LIVE", label: `GPS live (${stats.gpsLive})` },
          { value: "MDVR_READY", label: `Recorder (${stats.mdvrReady})` },
          { value: "ALERTS", label: `Alerts (${stats.withAlerts})` },
        ]}
      />
      <Field label="Search buses">
        <Input value={query} onChangeText={setQuery} placeholder="Bus, plate, route, driver or recorder ID" autoCorrect={false} autoCapitalize="none" returnKeyType="search" />
      </Field>
      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BusFront size={22} color={colors.mutedForeground} />}
            title="No buses match"
            description="Change the filter or search to see more buses."
            action={
              filter !== "ALL" || query ? (
                <Button variant="secondary" label="Clear filters" onPress={() => { setFilter("ALL"); setQuery(""); }} />
              ) : undefined
            }
          />
        </Card>
      ) : (
        filtered.map((bus) => {
          const live = gpsLive(bus);
          const lowV = bus.mdvr.voltageV != null && bus.mdvr.voltageV < 11.5;
          return (
            <Pressable
              key={bus.id}
              accessibilityRole="button"
              accessibilityLabel={`Bus ${bus.busNumber}. Route ${bus.routeName || "not set"}.${bus.alerts.active ? ` ${bus.alerts.active} alerts.` : ""}`}
              onPress={() => router.push(to(`buses/${bus.id}`))}
              style={({ pressed }) => [styles.card, { backgroundColor: pressed ? colors.subtle : colors.card, borderColor: colors.border }]}
            >
              <View style={styles.row}>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <Body strong>{`Bus ${bus.busNumber}`}</Body>
                    {bus.activeTrip?.status === "IN_PROGRESS" ? <Badge tone="green" dot>Running</Badge> : null}
                  </View>
                  <Muted>{bus.registrationNo || "Plate not set"}</Muted>
                </View>
                {bus.alerts.active > 0 ? (
                  <Badge tone={bus.alerts.critical > 0 ? "red" : "amber"} icon={<ShieldAlert size={12} color={bus.alerts.critical > 0 ? colors.danger : colors.warning} />}>
                    {`${bus.alerts.active} alert${bus.alerts.active > 1 ? "s" : ""}`}
                  </Badge>
                ) : null}
                <ChevronRight size={18} color={colors.mutedForeground} />
              </View>
              <Body numberOfLines={1}>{`Route: ${bus.routeName || "Not set"}`}</Body>
              <Muted numberOfLines={2}>{`Driver: ${bus.driverName || "Not set"} · Conductor: ${bus.conductorName || "Not set"}`}</Muted>
              {bus.activeTrip ? (
                <Muted numberOfLines={1}>
                  {`${[bus.activeTrip.startTime, bus.activeTrip.shiftName].filter(Boolean).join(" · ")} · ${bus.activeTrip.boarded}/${bus.activeTrip.assigned} boarded`}
                </Muted>
              ) : null}
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <BadgeRow>
                <Badge tone={live ? "green" : "neutral"} dot={live}>{live ? `${Math.round(bus.gps!.speedKmh)} km/h` : "No GPS"}</Badge>
                <Badge tone={bus.mdvr.configured ? "blue" : "neutral"} icon={<Video size={12} color={bus.mdvr.configured ? colors.info : colors.mutedForeground} />}>
                  {bus.mdvr.deviceIdNo ? `Recorder ${bus.mdvr.deviceIdNo}` : bus.mdvr.configured ? "Recorder ready" : "No recorder"}
                </Badge>
                {bus.mdvr.voltageV != null ? (
                  <Badge tone={lowV ? "amber" : "neutral"} icon={<Zap size={12} color={lowV ? colors.warning : colors.mutedForeground} />}>
                    {`${bus.mdvr.voltageV.toFixed(1)} V${lowV ? " low" : ""}`}
                  </Badge>
                ) : null}
                {bus.mdvr.signalDbm != null ? <Badge icon={<Wifi size={12} color={colors.mutedForeground} />}>{`${bus.mdvr.signalDbm} dBm`}</Badge> : null}
                {bus.todayCaptures.total > 0 ? (
                  <Badge icon={<Camera size={12} color={colors.mutedForeground} />}>{`${bus.todayCaptures.matched}/${bus.todayCaptures.total} matched`}</Badge>
                ) : null}
              </BadgeRow>
              {bus.mdvr.channels && bus.mdvr.channels.length > 0 ? (
                <Muted>{bus.mdvr.channels.map((c) => `${c.id}: ${CHANNEL_LABEL[c.state]}`).join(" · ")}</Muted>
              ) : null}
            </Pressable>
          );
        })
      )}
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: RADII.card, borderWidth: 1, padding: SPACING.lg, gap: 6 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
});
