/**
 * Live fleet (web /transport-admin/live, LiveFleetTelematicsView): every bus of today on a map (last known
 * place, amber = weak GPS, offline = last place seen), filter chips and a list of runs. Refreshes every 10 s.
 * Tapping a run or a bus opens its live map with riders (live-run/[tripId]).
 */
import { useMemo, useState } from "react";
import { router, useIsFocused } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { BusFront } from "lucide-react-native";
import { TransitMap, type TransitMapBus } from "@/components/TransitMap";
import { Badge, Card, EmptyState, QueryState, Screen, Skeleton } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useFleetLive } from "../api";
import { Chips } from "../components/controls";
import { freshnessLabel, gpsFreshness, runStatusLabel, runStatusTone } from "../lib/format";
import type { FleetRun } from "../types";

type Filter = "ALL" | "IN_PROGRESS" | "SCHEDULED" | "COMPLETED";
const inFilter = (r: FleetRun, f: Filter) => f === "ALL" || r.status === f || (f === "SCHEDULED" && r.status === "DELAYED");

export function LiveScreen() {
  const q = useFleetLive(useIsFocused());
  const [filter, setFilter] = useState<Filter>("ALL");
  return (
    <Screen onRefresh={() => q.refetch()}>
      <QueryState query={q} skeleton={<Skeleton lines={3} height={140} />}>
        {(runs) => <LiveBody runs={runs} filter={filter} setFilter={setFilter} />}
      </QueryState>
    </Screen>
  );
}

function LiveBody({ runs, filter, setFilter }: { runs: FleetRun[]; filter: Filter; setFilter: (f: Filter) => void }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const open = (tripId: string) => router.push(to(`live-run/${encodeURIComponent(tripId)}`));
  const markers = useMemo<TransitMapBus[]>(
    () =>
      runs
        .filter((r) => r.bus && r.gps)
        .sort((a, b) => (a.status === "IN_PROGRESS" ? -1 : 0) - (b.status === "IN_PROGRESS" ? -1 : 0))
        .filter((r, i, arr) => arr.findIndex((x) => x.bus!.id === r.bus!.id) === i)
        .map((r) => ({
          id: r.bus!.id,
          label: `Bus ${r.bus!.number ?? ""}`,
          latitude: r.gps!.latitude,
          longitude: r.gps!.longitude,
          speedKmh: r.gps!.speedKmh,
          ageSeconds: r.gps!.ageSeconds,
          stale: gpsFreshness(r.gps!.ageSeconds) !== "live",
        })),
    [runs]
  );
  const busCount = new Set(runs.map((r) => r.bus?.id).filter((x) => x != null)).size;
  const liveCount = markers.filter((m) => gpsFreshness(m.ageSeconds) === "live").length;
  const weakCount = markers.filter((m) => gpsFreshness(m.ageSeconds) === "weak").length;
  const count = (f: Filter) => runs.filter((r) => inFilter(r, f)).length;
  const shown = runs.filter((r) => inFilter(r, filter));
  return (
    <>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]} accessibilityLiveRegion="polite">
        {liveCount} of {busCount} buses sending GPS now. Updates every 10 seconds.
      </Text>
      <View style={{ height: 320, borderRadius: RADII.card, overflow: "hidden", borderWidth: 1, borderColor: colors.border }}>
        <TransitMap
          buses={markers}
          onBusPress={(b) => {
            const run = runs.find((r) => r.bus?.id === b.id && r.status === "IN_PROGRESS") || runs.find((r) => r.bus?.id === b.id);
            if (run) open(run.tripId);
          }}
        />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Badge tone="blue" dot>{`GPS live (${liveCount})`}</Badge>
        <Badge tone="amber" dot>{`Weak GPS, 2–10 min (${weakCount})`}</Badge>
        <Badge tone="red" dot>{`Offline, last place seen (${Math.max(0, busCount - liveCount - weakCount)})`}</Badge>
      </View>
      <Chips<Filter>
        label="Filter runs"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "ALL", label: "All", count: count("ALL") },
          { value: "IN_PROGRESS", label: "Running", count: count("IN_PROGRESS") },
          { value: "SCHEDULED", label: "Not started", count: count("SCHEDULED") },
          { value: "COMPLETED", label: "Done", count: count("COMPLETED") },
        ]}
      />
      {shown.length === 0 ? (
        <Card>
          <EmptyState icon={<BusFront size={22} color={colors.mutedForeground} />} title="No runs" description="Today's trips appear here after the nightly plan runs." />
        </Card>
      ) : (
        <View style={{ gap: 10 }}>
          {shown.map((r) => {
            const fresh = r.gps ? gpsFreshness(r.gps.ageSeconds) : "offline";
            return (
              <Pressable
                key={r.tripId}
                onPress={() => open(r.tripId)}
                accessibilityRole="button"
                accessibilityLabel={`${r.bus ? `Bus ${r.bus.number}` : "No bus assigned"}, ${runStatusLabel(r.status)}, ${r.routeName || "route not set"}`}
                style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
              >
                <Card>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]}>{r.bus ? `Bus ${r.bus.number}` : "No bus assigned"}</Text>
                    <Badge tone={runStatusTone(r.status)} dot={r.status === "IN_PROGRESS"}>
                      {runStatusLabel(r.status)}
                    </Badge>
                  </View>
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]} numberOfLines={2}>
                    {[r.shift?.start, r.shift?.name, r.routeName].filter(Boolean).join(" · ") || "Not set"}
                  </Text>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                    Driver: {r.driverName || "Not set"} · Conductor: {r.conductorName || "Not set"}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    <Badge>{`${r.riders.boarded}/${r.riders.assigned} on board`}</Badge>
                    {r.riders.absent > 0 ? <Badge tone="amber">{`${r.riders.absent} absent`}</Badge> : null}
                    {r.status === "IN_PROGRESS" && (r.stopCount || 0) > 0 ? (
                      <Badge tone="blue">{`Stop ${Math.min((r.currentStopIndex || 0) + 1, r.stopCount || 0)}/${r.stopCount}`}</Badge>
                    ) : null}
                    {(r.delayMinutes || 0) > 0 ? <Badge tone="amber">{`${r.delayMinutes} min late`}</Badge> : null}
                    <Badge tone={fresh === "live" ? "green" : fresh === "weak" ? "amber" : "red"} dot={fresh === "live"}>
                      {r.gps ? freshnessLabel(r.gps.ageSeconds) : "No GPS yet"}
                    </Badge>
                  </View>
                </Card>
              </Pressable>
            );
          })}
        </View>
      )}
    </>
  );
}
