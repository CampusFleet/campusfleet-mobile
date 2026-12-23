/**
 * Crew live map (platform src/components/conductor/CrewLiveMap.tsx): the current run's route, the bus from the
 * duty poll (busLocation, last fix within 3 minutes) and, per stop, riders still to board. Pending wait requests
 * show as pins. Read-only: the driver moves the trip along.
 */
import { useMemo, useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { BusFront, Route as RouteIcon } from "lucide-react-native";
import { TransitMap, type TransitMapBus, type TransitMapHandle, type TransitMapPin, type TransitMapStop } from "@/components/TransitMap";
import { Badge, IconButton, QueryState, Screen } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useDuty } from "./api";
import { NoTrip } from "./components/CrewCards";
import { busLabel, perStopCounts } from "./derive";
import type { CrewDuty } from "./schemas";

export function CrewMapScreen({ role }: { role: "conductor" | "driver" }) {
  const duty = useDuty({ pollMs: 10_000 });
  return (
    <QueryState
      query={duty}
      skeleton={
        <Screen>
          <View />
        </Screen>
      }
    >
      {(d) =>
        d.trip ? (
          <MapBody duty={d} />
        ) : (
          <Screen onRefresh={() => duty.refetch()}>
            <NoTrip duty={d} role={role} />
          </Screen>
        )
      }
    </QueryState>
  );
}

function MapBody({ duty }: { duty: CrewDuty }) {
  const { colors } = useTheme();
  const mapRef = useRef<TransitMapHandle | null>(null);
  const trip = duty.trip!;
  const stops = useMemo(() => [...(trip.route?.stops ?? [])].sort((a, b) => a.order - b.order), [trip.route?.stops]);
  const counts = useMemo(() => perStopCounts(duty.manifest), [duty.manifest]);
  const idx = trip.currentStopIndex ?? 0;
  const running = trip.status === "IN_PROGRESS";

  const mapStops = useMemo<TransitMapStop[]>(
    () =>
      stops.flatMap((s, i) =>
        typeof s.latitude === "number" && typeof s.longitude === "number"
          ? [
              {
                id: s.stopId,
                name: s.name,
                latitude: s.latitude,
                longitude: s.longitude,
                skipped: s.skipped,
                passed: running && i < idx,
                isCurrent: running && i === idx,
                badgeText: counts.get(s.stopId)?.waiting ? `${counts.get(s.stopId)!.waiting} to board` : undefined,
              },
            ]
          : []
      ),
    [stops, counts, running, idx]
  );
  const buses = useMemo<TransitMapBus[]>(
    () =>
      duty.busLocation
        ? [{ id: trip.bus.id, label: busLabel(trip), latitude: duty.busLocation.latitude, longitude: duty.busLocation.longitude, ageSeconds: duty.busLocation.ageSeconds ?? undefined }]
        : [],
    [duty.busLocation, trip]
  );
  const pins = useMemo<TransitMapPin[]>(
    () =>
      duty.haltRequests
        .filter((h) => (h.status === "PENDING" || h.status === "APPROVED") && typeof h.latitude === "number" && typeof h.longitude === "number")
        .map((h) => ({ id: h.studentId, label: h.studentName, latitude: h.latitude!, longitude: h.longitude! })),
    [duty.haltRequests]
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={styles.mapPane}>
        <TransitMap ref={mapRef} stops={mapStops} buses={buses} haltPins={pins} focusFirstBus />
        <View style={styles.fabs}>
          <IconButton label="Show bus" disabled={!duty.busLocation} onPress={() => mapRef.current?.focusBus()} icon={<BusFront size={20} color={colors.primary} />} style={styles.fab} />
          <IconButton label="Whole route" onPress={() => mapRef.current?.fitAll()} icon={<RouteIcon size={20} color={colors.foreground} />} style={styles.fab} />
        </View>
      </View>
      <ScrollView style={[styles.list, { backgroundColor: colors.card, borderTopColor: colors.border }]} contentContainerStyle={styles.listContent}>
        <View style={styles.headRow}>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]} numberOfLines={1}>
            {busLabel(trip)}
            {trip.shift?.name ? ` · ${trip.shift.name}` : ""}
          </Text>
          {duty.busLocation ? <Badge tone="green" dot>GPS live</Badge> : <Badge tone="amber">No GPS</Badge>}
        </View>
        {stops.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>This route has no stops set.</Text> : null}
        {stops.map((s, i) => {
          const c = counts.get(s.stopId) ?? { waiting: 0, onBoard: 0 };
          const passed = running && i < idx;
          const next = running && i === idx;
          const canFocus = typeof s.latitude === "number" && typeof s.longitude === "number";
          return (
            <Pressable
              key={s.stopId}
              accessibilityRole="button"
              accessibilityLabel={`${s.name}${passed ? ", passed" : next ? ", next stop" : ""}${c.waiting ? `, ${c.waiting} to board` : ""}${c.onBoard ? `, ${c.onBoard} on board` : ""}`}
              disabled={!canFocus}
              onPress={() => canFocus && mapRef.current?.focusPoint(s.latitude!, s.longitude!, 16)}
              style={[styles.stopRow, next && { backgroundColor: colors.brandSoft }]}
            >
              <View
                style={[
                  styles.dot,
                  { backgroundColor: passed ? colors.border : next ? colors.success : "transparent", borderColor: passed ? colors.border : next ? colors.success : colors.mutedForeground },
                ]}
              />
              <Text style={[TYPE.body, { flex: 1, color: passed ? colors.mutedForeground : colors.foreground, fontWeight: next ? "600" : "400" }]} numberOfLines={1}>
                {s.name}
              </Text>
              {next ? <Badge tone="green">Next</Badge> : null}
              {passed ? <Badge>Passed</Badge> : null}
              {c.waiting > 0 ? <Badge tone="amber">{`${c.waiting} to board`}</Badge> : null}
              {c.onBoard > 0 ? <Badge tone="green">{`${c.onBoard} on`}</Badge> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  mapPane: { flex: 1.1, minHeight: 260 },
  fabs: { position: "absolute", right: 12, bottom: 16, gap: 8 },
  fab: { borderRadius: 999 },
  list: { maxHeight: "42%", borderTopWidth: 1 },
  listContent: { padding: SPACING.md, gap: 4, paddingBottom: 28, width: "100%", maxWidth: 720, alignSelf: "center" },
  headRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  stopRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, paddingHorizontal: 8, borderRadius: 10 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
});
