/** /transport-manager/live: every run today on a map and in a list (web LiveFleetTelematicsView). Polls every 10 s. */
import { useMemo, useState } from "react";
import { router } from "expo-router";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { BusFront, Video } from "lucide-react-native";
import { Badge, Button, Card, EmptyState, QueryState, Screen, Skeleton } from "@/components/ui";
import { RADII } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useFleetLive } from "../api";
import { BadgeRow, Body, ChipTabs, Muted } from "../components/kit";
import { FleetMap } from "../components/FleetMap";
import { FRESHNESS_COLOR } from "../components/fleet-map-shared";
import { fleetMarkers, runMatches as matches, type RunFilter as Filter } from "../logic";
import { busLabel, freshnessLabel, freshnessTone, gpsFreshness, runStatusLabel, runStatusTone } from "../format";
import type { FleetRun } from "../schemas";



export function LiveFleetScreen() {
  const q = useFleetLive();
  return (
    <Screen onRefresh={() => q.refetch()}>
      <QueryState query={q} skeleton={<Skeleton lines={3} height={140} />}>
        {(runs) => <LiveFleetBody runs={runs} />}
      </QueryState>
    </Screen>
  );
}

function LiveFleetBody({ runs }: { runs: FleetRun[] }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const { height } = useWindowDimensions();
  const [filter, setFilter] = useState<Filter>("ALL");
  const markers = useMemo(() => fleetMarkers(runs), [runs]);
  const busCount = new Set(runs.map((r) => r.bus?.id).filter((x) => x != null)).size;
  const live = markers.filter((m) => m.freshness === "live").length;
  const weak = markers.filter((m) => m.freshness === "weak").length;
  const offline = Math.max(0, busCount - live - weak);
  const shown = runs.filter((r) => matches(r, filter));
  const count = (f: Filter) => runs.filter((r) => matches(r, f)).length;
  const openRun = (tripId: string) => router.push(to("map", { tripId }));

  return (
    <>
      <Body strong>{`${live} of ${busCount} buses sending GPS now`}</Body>
      <View style={[styles.map, { height: Math.max(260, Math.round(height * 0.42)), borderColor: colors.border }]}>
        <FleetMap
          buses={markers}
          accessibilityLabel={`Map of ${markers.length} buses. The list below has the same runs.`}
          onBusPress={(id) => {
            const run = runs.find((r) => r.bus?.id === id && r.status === "IN_PROGRESS") || runs.find((r) => r.bus?.id === id);
            if (run) openRun(run.tripId);
          }}
        />
      </View>
      <View style={styles.key} accessibilityLabel={`Map key: ${live} GPS live, ${weak} weak GPS, ${offline} offline`}>
        <KeyItem color={FRESHNESS_COLOR.live} text={`GPS live (${live})`} />
        <KeyItem color={FRESHNESS_COLOR.weak} text={`Weak GPS, 2–10 min (${weak})`} />
        <KeyItem color={FRESHNESS_COLOR.offline} text={`Offline, last place seen (${offline})`} />
      </View>
      <ChipTabs<Filter>
        label="Filter runs"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "ALL", label: `All (${count("ALL")})` },
          { value: "IN_PROGRESS", label: `Running (${count("IN_PROGRESS")})` },
          { value: "SCHEDULED", label: `Not started (${count("SCHEDULED")})` },
          { value: "COMPLETED", label: `Done (${count("COMPLETED")})` },
        ]}
      />
      {shown.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BusFront size={22} color={colors.mutedForeground} />}
            title="No runs"
            description="Today's trips appear here after the nightly rollover."
            action={filter !== "ALL" ? <Button variant="secondary" label="Show all runs" onPress={() => setFilter("ALL")} /> : undefined}
          />
        </Card>
      ) : (
        shown.map((r) => {
          const fresh = r.gps ? gpsFreshness(r.gps.ageSeconds) : "offline";
          return (
            <Card key={r.tripId}>
              <View style={styles.row}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Body strong numberOfLines={1}>{r.bus ? busLabel(r.bus.number) : "No bus assigned"}</Body>
                  <Muted numberOfLines={1}>{[r.shift?.start, r.shift?.name, r.routeName].filter(Boolean).join(" · ") || "Not set"}</Muted>
                </View>
                <Badge tone={runStatusTone(r.status)} dot={r.status === "IN_PROGRESS"}>
                  {runStatusLabel(r.status)}
                </Badge>
              </View>
              <Muted numberOfLines={2}>{`Driver: ${r.driverName || "Not set"} · Conductor: ${r.conductorName || "Not set"}`}</Muted>
              <BadgeRow>
                <Badge>{`${r.riders.boarded}/${r.riders.assigned} on board`}</Badge>
                {r.riders.absent > 0 ? <Badge tone="amber">{`${r.riders.absent} absent`}</Badge> : null}
                {r.status === "IN_PROGRESS" && r.stopCount > 0 ? <Badge tone="blue">{`Stop ${Math.min(r.currentStopIndex + 1, r.stopCount)}/${r.stopCount}`}</Badge> : null}
                {r.delayMinutes > 0 ? <Badge tone="amber">{`${r.delayMinutes} min late`}</Badge> : null}
                <Badge tone={freshnessTone(fresh)} dot={fresh === "live"}>
                  {r.gps ? freshnessLabel(r.gps.ageSeconds) : "No GPS yet"}
                </Badge>
              </BadgeRow>
              <View style={styles.actions}>
                <Button style={{ flex: 1 }} label="Open run" onPress={() => openRun(r.tripId)} />
                {r.bus ? (
                  <Button
                    style={{ flex: 1 }}
                    variant="secondary"
                    label="Bus monitor"
                    icon={<Video size={16} color={colors.primary} />}
                    onPress={() => router.push(to(`buses/${r.bus!.id}`))}
                  />
                ) : null}
              </View>
            </Card>
          );
        })
      )}
    </>
  );
}

function KeyItem({ color, text }: { color: string; text: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
      <Muted>{text}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  map: { borderRadius: RADII.card, overflow: "hidden", borderWidth: 1 },
  key: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4, marginTop: -6 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
});
