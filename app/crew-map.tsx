import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { BusFront, Route as RouteIcon } from "lucide-react-native";
import {
  TransitMap,
  type TransitMapBus,
  type TransitMapHandle,
  type TransitMapPin,
  type TransitMapStop,
} from "@/components/TransitMap";
import { Badge, EmptyState, IconButton } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { readCache } from "@/lib/offline-store";
import { useTheme } from "@/lib/theme-context";
import type { CrewDutyResponse } from "@/lib/types";

/**
 * Crew live map mirroring platform CrewLiveMap.tsx:
 * route corridor + live bus GPS + per-stop waiting/on-board rider badges + pending halt pins.
 */
export default function CrewMapScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const mapRef = useRef<TransitMapHandle | null>(null);
  const params = useLocalSearchParams<{ tripId?: string }>();
  const tripId = typeof params.tripId === "string" ? params.tripId : undefined;

  const [duty, setDuty] = useState<CrewDutyResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = tripId ? `?tripId=${encodeURIComponent(tripId)}` : "";
      const res = await apiFetch(`/api/crew/duty${qs}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setDuty({
          me: data.me,
          trips: Array.isArray(data.trips) ? data.trips : [],
          trip: data.trip ?? null,
          manifest: Array.isArray(data.manifest) ? data.manifest : [],
          pendingHaltRequests: Number(data.pendingHaltRequests ?? 0),
          haltRequests: Array.isArray(data.haltRequests) ? data.haltRequests : [],
          busLocation: data.busLocation ?? null,
          pastStopAlerts: Array.isArray(data.pastStopAlerts) ? data.pastStopAlerts : [],
        });
      }
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    if (user?.id) {
      void readCache<CrewDutyResponse>(user.id, tripId ? `duty-${tripId}` : "duty-current").then((c) => {
        if (c) setDuty(c.data);
      });
    }
    void load();
    const timer = setInterval(() => void load(), 10_000);
    return () => clearInterval(timer);
  }, [user?.id, tripId, load]);

  const trip = duty?.trip ?? null;
  const stops = useMemo(
    () => [...(trip?.route?.stops ?? [])].sort((a, b) => a.order - b.order),
    [trip?.route?.stops]
  );

  const counts = useMemo(() => {
    const m = new Map<string, { waiting: number; onBoard: number }>();
    for (const p of duty?.manifest ?? []) {
      const cur = m.get(p.boardingStopId) ?? { waiting: 0, onBoard: 0 };
      if (p.status === "BOARDED") cur.onBoard++;
      else if (p.status === "ASSIGNED" || p.status === "SEAT_SELECTED") cur.waiting++;
      m.set(p.boardingStopId, cur);
    }
    return m;
  }, [duty?.manifest]);

  const stopIdx = trip?.currentStopIndex ?? 0;
  const running = trip?.status === "IN_PROGRESS";

  const mapStops = useMemo<TransitMapStop[]>(
    () =>
      stops
        .filter((s) => typeof s.latitude === "number" && typeof s.longitude === "number")
        .map((s, i) => {
          const c = counts.get(s.stopId);
          return {
            id: s.stopId,
            name: s.name,
            latitude: s.latitude!,
            longitude: s.longitude!,
            skipped: s.skipped,
            passed: running && i < stopIdx,
            isCurrent: running && i === stopIdx,
            badgeText: c?.waiting ? `${c.waiting} wait` : undefined,
          };
        }),
    [stops, counts, running, stopIdx]
  );

  const buses = useMemo<TransitMapBus[]>(() => {
    if (!trip || !duty?.busLocation) return [];
    return [
      {
        id: trip.bus.id,
        label: `Bus ${trip.bus.busNumber}`,
        latitude: duty.busLocation.latitude,
        longitude: duty.busLocation.longitude,
        ageSeconds: duty.busLocation.ageSeconds,
      },
    ];
  }, [trip, duty?.busLocation]);

  const haltPins = useMemo<TransitMapPin[]>(
    () =>
      (duty?.haltRequests ?? [])
        .filter((h) => h.status === "PENDING" || h.status === "APPROVED")
        .map((h) => ({
          id: h.studentId,
          label: h.studentName || "Student",
          latitude: h.latitude,
          longitude: h.longitude,
        })),
    [duty?.haltRequests]
  );

  if (!trip) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <EmptyState
          icon={<BusFront size={26} color={colors.mutedForeground} />}
          title="No active trip"
          description="Pull down on Duty once a bus run is assigned to open its live map."
        />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={styles.mapPane}>
        <TransitMap
          ref={mapRef}
          stops={mapStops}
          buses={buses}
          haltPins={haltPins}
          focusFirstBus
        />
        <View style={styles.fabs}>
          <IconButton
            label="Show bus"
            disabled={!duty?.busLocation}
            onPress={() => mapRef.current?.focusBus()}
            icon={<BusFront size={20} color={colors.primary} />}
            style={styles.fab}
          />
          <IconButton
            label="Whole route"
            onPress={() => mapRef.current?.fitAll()}
            icon={<RouteIcon size={20} color={colors.foreground} />}
            style={styles.fab}
          />
        </View>
      </View>

      <ScrollView
        style={[styles.listWrap, { backgroundColor: colors.card, borderTopColor: colors.border }]}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.primary} />
        }
      >
        <View style={styles.headerRow}>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]} numberOfLines={1}>
            Bus {trip.bus.busNumber}
            {trip.shift?.name ? ` · ${trip.shift.name}` : ""}
          </Text>
          {duty?.busLocation ? (
            <Badge tone="green" dot>GPS live</Badge>
          ) : (
            <Badge tone="amber">No GPS</Badge>
          )}
        </View>

        {stops.map((s, i) => {
          const c = counts.get(s.stopId) ?? { waiting: 0, onBoard: 0 };
          const passed = running && i < stopIdx;
          const next = running && i === stopIdx;
          return (
            <Pressable
              key={s.stopId}
              onPress={() => {
                if (typeof s.latitude === "number" && typeof s.longitude === "number") {
                  mapRef.current?.focusPoint(s.latitude, s.longitude, 16);
                }
              }}
              style={[styles.stopRow, next && { backgroundColor: colors.brandSoft }]}
            >
              <View
                style={[
                  styles.dot,
                  {
                    backgroundColor: passed
                      ? colors.border
                      : next
                        ? colors.success
                        : "transparent",
                    borderColor: passed ? colors.border : next ? colors.success : colors.mutedForeground,
                  },
                ]}
              />
              <Text
                style={[
                  TYPE.body,
                  {
                    flex: 1,
                    color: passed ? colors.mutedForeground : colors.foreground,
                    fontWeight: next ? "600" : "400",
                  },
                ]}
                numberOfLines={1}
              >
                {s.name}
              </Text>
              {next ? <Badge tone="green">Next</Badge> : null}
              {c.waiting > 0 ? <Badge tone="amber">{c.waiting} wait</Badge> : null}
              {c.onBoard > 0 ? <Badge tone="green">{c.onBoard} on</Badge> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, justifyContent: "center", padding: 20 },
  mapPane: { flex: 1.1, minHeight: 260, position: "relative" },
  fabs: { position: "absolute", right: 12, bottom: 16, gap: 8 },
  fab: { borderRadius: 999 },
  listWrap: { maxHeight: "42%", borderTopWidth: 1 },
  listContent: { padding: 14, gap: 4, paddingBottom: 28 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  stopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  dot: { width: 11, height: 11, borderRadius: 6, borderWidth: 2 },
});
