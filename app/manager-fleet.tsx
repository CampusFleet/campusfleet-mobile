import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { BusFront, MapPin, RefreshCw } from "lucide-react-native";
import { TransitMap, type TransitMapBus, type TransitMapHandle } from "@/components/TransitMap";
import { Badge, Button, Card, EmptyState, IconButton } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";
import type { DutyTrip } from "@/lib/types";

interface BusGps {
  latitude?: number;
  longitude?: number;
  speedKmh?: number;
  ageSeconds?: number;
  isStale?: boolean;
}

export default function ManagerFleetScreen() {
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const mapRef = useRef<TransitMapHandle | null>(null);
  const [trips, setTrips] = useState<DutyTrip[]>([]);
  const [gpsByBus, setGpsByBus] = useState<Record<number, BusGps | null>>({});
  const [loading, setLoading] = useState(false);

  const checkGps = useCallback(async (busId: number) => {
    try {
      const res = await apiFetch(`/api/telematics/live?busId=${encodeURIComponent(String(busId))}`);
      const data = await res.json().catch(() => ({}));
      const loc = res.ok && data.success ? (data.liveLocation ?? null) : null;
      setGpsByBus((prev) => ({ ...prev, [busId]: loc }));
      if (loc && typeof loc.latitude === "number" && typeof loc.longitude === "number") {
        mapRef.current?.focusPoint(loc.latitude, loc.longitude, 15.5);
      }
    } catch {
      setGpsByBus((prev) => ({ ...prev, [busId]: null }));
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/crew/duty");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        const list = Array.isArray(data.trips) ? (data.trips as DutyTrip[]) : [];
        setTrips(list);
        // Fetch live GPS for active/all buses (capped at 12) so the live fleet map populates right away.
        const uniqueBusIds = Array.from(new Set(list.map((t) => t.bus.id))).slice(0, 12);
        await Promise.all(
          uniqueBusIds.map(async (busId) => {
            try {
              const gRes = await apiFetch(`/api/telematics/live?busId=${encodeURIComponent(String(busId))}`);
              const gData = await gRes.json().catch(() => ({}));
              setGpsByBus((prev) => ({
                ...prev,
                [busId]: gRes.ok && gData.success ? (gData.liveLocation ?? null) : null,
              }));
            } catch {
              // ignore individual timeout
            }
          })
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const mapBuses = useMemo<TransitMapBus[]>(() => {
    const out: TransitMapBus[] = [];
    const seen = new Set<number>();
    for (const t of trips) {
      if (seen.has(t.bus.id)) continue;
      seen.add(t.bus.id);
      const gps = gpsByBus[t.bus.id];
      if (gps && typeof gps.latitude === "number" && typeof gps.longitude === "number") {
        out.push({
          id: t.bus.id,
          label: `Bus ${t.bus.busNumber}`,
          latitude: gps.latitude,
          longitude: gps.longitude,
          speedKmh: gps.speedKmh,
          ageSeconds: gps.ageSeconds,
          stale: gps.isStale,
        });
      }
    }
    return out;
  }, [trips, gpsByBus]);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.primary} />
      }
    >
      <View style={[styles.mapCard, { borderColor: colors.border }]}>
        <TransitMap ref={mapRef} buses={mapBuses} />
        <View style={styles.mapBadge}>
          <Badge tone={mapBuses.length > 0 ? "green" : "neutral"} dot={mapBuses.length > 0}>
            {mapBuses.length} bus{mapBuses.length === 1 ? "" : "es"} live
          </Badge>
        </View>
        <View style={styles.mapFab}>
          <IconButton
            label="Fit all buses"
            onPress={() => mapRef.current?.fitAll()}
            icon={<MapPin size={20} color={colors.primary} />}
            style={{ borderRadius: 999 }}
          />
        </View>
      </View>

      {loading && !trips.length ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 24 }} />
      ) : !trips.length ? (
        <Card>
          <EmptyState
            icon={<BusFront size={26} color={colors.mutedForeground} />}
            title="No trips scheduled today"
            description="Pull down to refresh once daily dispatch runs."
          />
        </Card>
      ) : (
        trips.map((t) => {
          const gps = gpsByBus[t.bus.id];
          const live = Boolean(gps && !gps.isStale);
          return (
            <Card key={t.id}>
              <View style={styles.topRow}>
                <Text style={[TYPE.sectionTitle, { flex: 1, color: colors.foreground }]}>
                  Bus {t.bus.busNumber} · {t.shift?.name || "Run"}
                </Text>
                <Badge tone={t.status === "IN_PROGRESS" ? "green" : t.status === "COMPLETED" ? "neutral" : "brand"}>
                  {t.status.replace(/_/g, " ")}
                </Badge>
              </View>
              <Text style={[TYPE.bodyStrong, { color: colors.mutedForeground }]}>
                {t.route?.name || "Route not set"}
              </Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                {[
                  t.bus.registrationNo,
                  t.driverName ? `Driver: ${t.driverName}` : null,
                  t.conductorName ? `Conductor: ${t.conductorName}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {gps !== undefined ? (
                <Text
                  style={[
                    TYPE.labelStrong,
                    { color: gps ? (live ? colors.success : colors.warning) : colors.mutedForeground },
                  ]}
                >
                  {gps
                    ? `${live ? "Live" : "Stale"} · ${Math.round(gps.speedKmh ?? 0)} km/h · ${gps.ageSeconds ?? 0}s ago`
                    : "No recent GPS fix."}
                </Text>
              ) : null}
              <Button
                variant="secondary"
                label={gps ? "Focus on map & refresh GPS" : "Check live GPS"}
                icon={<RefreshCw size={15} color={colors.primary} />}
                onPress={() => void checkGps(t.bus.id)}
              />
            </Card>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  mapCard: {
    height: 280,
    borderRadius: RADII.card,
    overflow: "hidden",
    borderWidth: 1,
    position: "relative",
  },
  mapBadge: { position: "absolute", top: 12, right: 12 },
  mapFab: { position: "absolute", right: 12, bottom: 12 },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
});
