import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { BusFront, Hand, LocateFixed, MapPin, Phone, Route as RouteIcon } from "lucide-react-native";
import { OfflineBanner } from "@/components/OfflineBanner";
import { TransitMap, type TransitMapBus, type TransitMapHandle, type TransitMapStop } from "@/components/TransitMap";
import { Alert, Badge, Button, EmptyState, IconButton, type Tone } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { haversineKm, isCrewOrManageRole, resolveRideStatus, to12h } from "@/lib/format";
import { readCache, writeCache } from "@/lib/offline-store";
import { isLikelyOfflineError } from "@/lib/sync";
import { useTheme } from "@/lib/theme-context";
import type { PublicRide, RideLive } from "@/lib/types";

const STALE_SECONDS = 180;
const FALLBACK_KMH = 22;

function statusMeta(live: RideLive | null, ride: PublicRide | null): { label: string; tone: Tone; dot: boolean } {
  if (!live || !ride) return { label: "Loading", tone: "neutral", dot: false };
  const effective = resolveRideStatus(live.status, ride, ride.reservationStatus ?? null);
  if (effective === "COMPLETED") return { label: "Trip ended", tone: "neutral", dot: false };
  if (effective === "CANCELLED") return { label: "Cancelled", tone: "red", dot: false };
  if (live.bus && live.bus.ageSeconds <= STALE_SECONDS) return { label: "Live", tone: "green", dot: true };
  if (effective === "IN_PROGRESS") return { label: "Bus GPS offline", tone: "amber", dot: true };
  return { label: "Not started", tone: "blue", dot: false };
}

export default function LiveRadarScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const mapRef = useRef<TransitMapHandle | null>(null);

  const [ride, setRide] = useState<PublicRide | null>(null);
  const [live, setLive] = useState<RideLive | null>(null);
  const [userCoords, setUserCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [haltBusy, setHaltBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger" | "info"; text: string } | null>(null);

  const isStudent = user?.role === "student";

  const refresh = useCallback(async () => {
    if (!user?.id || !isStudent) return;
    setLoading(true);
    try {
      const [rideRes, liveRes] = await Promise.all([
        apiFetch("/api/students/ride"),
        apiFetch("/api/students/ride/live"),
      ]);
      const rData = await rideRes.json().catch(() => ({}));
      const lData = await liveRes.json().catch(() => ({}));
      if (rideRes.ok && rData.success) {
        setRide(rData.ride);
        setSavedAt(await writeCache(user.id, "ride", rData.ride));
      }
      if (liveRes.ok && lData.success) {
        setLive(lData.live);
      }
      setOffline(false);
    } catch (err) {
      if (isLikelyOfflineError(err)) setOffline(true);
    } finally {
      setLoading(false);
    }
  }, [user?.id, isStudent]);

  useEffect(() => {
    if (!user?.id || !isStudent) return;
    void readCache<PublicRide>(user.id, "ride").then((c) => {
      if (c) {
        setRide(c.data);
        setSavedAt(c.savedAt);
      }
    });
    void refresh();
    const timer = setInterval(() => void refresh(), 12_000);
    return () => clearInterval(timer);
  }, [user?.id, isStudent, refresh]);

  const locateMe = useCallback(async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") {
      setMsg({ tone: "info", text: "Allow location permission to see yourself on the map." });
      return;
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
    if (pos) {
      const coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      setUserCoords(coords);
      mapRef.current?.focusPoint(coords.latitude, coords.longitude, 16);
    }
  }, []);

  const askBusToWait = async () => {
    setHaltBusy(true);
    setMsg(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setMsg({ tone: "info", text: "Allow location permission so the driver sees where you are." });
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setUserCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      const res = await apiFetch("/api/students/ride/halt", {
        method: "POST",
        body: JSON.stringify({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not send request.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg({ tone: "success", text: "Sent! The crew has been asked to wait." });
      void refresh();
    } catch (e) {
      setMsg({ tone: "danger", text: e instanceof Error ? e.message : "Could not send request." });
    } finally {
      setHaltBusy(false);
    }
  };

  const stops = useMemo(
    () => [...(ride?.stops ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [ride?.stops]
  );
  const myStop = useMemo(() => stops.find((s) => s.id === ride?.myStopId) ?? null, [stops, ride?.myStopId]);
  const busLive = live?.bus && live.bus.ageSeconds <= STALE_SECONDS ? live.bus : null;
  const passedIndex = live?.currentStopIndex ?? -1;
  const myIndex = myStop ? stops.indexOf(myStop) : -1;

  const mapStops = useMemo<TransitMapStop[]>(
    () =>
      stops
        .filter((s) => typeof s.latitude === "number" && typeof s.longitude === "number")
        .map((s, idx) => ({
          id: s.id,
          name: s.name,
          latitude: s.latitude!,
          longitude: s.longitude!,
          skipped: s.skipped,
          isMine: s.id === ride?.myStopId,
          isCurrent: live?.status === "IN_PROGRESS" && idx === passedIndex,
          passed: live?.status === "IN_PROGRESS" && idx < passedIndex,
        })),
    [stops, ride?.myStopId, live?.status, passedIndex]
  );

  const buses = useMemo<TransitMapBus[]>(() => {
    if (!busLive) return [];
    return [
      {
        id: ride?.busId ?? "my-bus",
        label: ride?.busNumber ? `Bus ${ride.busNumber}` : "Bus",
        latitude: busLive.latitude,
        longitude: busLive.longitude,
        speedKmh: busLive.speedKmh,
        ageSeconds: busLive.ageSeconds,
      },
    ];
  }, [busLive, ride?.busId, ride?.busNumber]);

  const eta = useMemo(() => {
    if (!busLive || !myStop || typeof myStop.latitude !== "number" || typeof myStop.longitude !== "number") return null;
    if (live?.boarded || (myIndex >= 0 && passedIndex > myIndex)) return null;
    const km = haversineKm(busLive.latitude, busLive.longitude, myStop.latitude, myStop.longitude);
    const kmh = busLive.speedKmh > 8 ? busLive.speedKmh : FALLBACK_KMH;
    return { km, mins: Math.max(1, Math.round((km / kmh) * 60)) };
  }, [busLive, myStop, live?.boarded, myIndex, passedIndex]);

  if (isCrewOrManageRole(user?.role)) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: colors.background }]}>
        <EmptyState
          icon={<BusFront size={26} color={colors.primary} />}
          title="Crew live tracking"
          description="Open the Duty tab for your assigned trip map, stop counts, and attendance controls."
        />
      </View>
    );
  }

  if (ride && !ride.hasRide) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: colors.background }]}>
        <EmptyState
          icon={<BusFront size={26} color={colors.mutedForeground} />}
          title="No bus for you today"
          description="Your live route map appears here once you have a seat on today's boarding chart."
          action={<Button label="Refresh" variant="secondary" loading={loading} onPress={() => void refresh()} />}
        />
      </View>
    );
  }

  const badge = statusMeta(live, ride);
  const canAskToWait =
    Boolean(ride?.hasRide) &&
    live &&
    !live.boarded &&
    ["SCHEDULED", "IN_PROGRESS", "DELAYED"].includes(live.status) &&
    (!live.halt || live.halt.status === "REJECTED");

  const haltText =
    live?.halt?.status === "PENDING"
      ? "Waiting for the crew to reply…"
      : live?.halt?.status === "APPROVED"
        ? "The crew will wait for you. Please hurry."
        : live?.halt?.status === "COMPLETED"
          ? "Wait request closed."
          : null;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={styles.mapPane}>
        <TransitMap
          ref={mapRef}
          stops={mapStops}
          routeColor={ride?.routeColor}
          homeCoords={ride?.home ?? null}
          buses={buses}
          userCoords={userCoords}
        />

        <View style={styles.floatingControls}>
          <IconButton
            label="Show bus"
            disabled={!busLive}
            onPress={() => mapRef.current?.focusBus()}
            icon={<BusFront size={20} color={colors.primary} />}
            style={styles.fab}
          />
          <IconButton
            label="Show my stop"
            disabled={!myStop || typeof myStop.latitude !== "number"}
            onPress={() => {
              if (myStop && typeof myStop.latitude === "number" && typeof myStop.longitude === "number") {
                mapRef.current?.focusPoint(myStop.latitude, myStop.longitude, 16);
              }
            }}
            icon={<MapPin size={20} color={colors.foreground} />}
            style={styles.fab}
          />
          <IconButton
            label="Show me"
            onPress={() => void locateMe()}
            icon={<LocateFixed size={20} color={colors.success} />}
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
        style={[styles.sheet, { backgroundColor: colors.card, borderTopColor: colors.border }]}
        contentContainerStyle={styles.sheetContent}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor={colors.primary} />
        }
      >
        <View style={[styles.handle, { backgroundColor: colors.border }]} />
        <OfflineBanner offline={offline} savedAt={savedAt} onSync={() => void refresh()} syncing={loading} />

        <View style={styles.summaryRow}>
          <View style={styles.summaryLeft}>
            <View style={styles.badgeLine}>
              <Badge tone={badge.tone} dot={badge.dot}>
                {badge.label}
              </Badge>
              {live && live.delayMinutes > 0 ? (
                <Text style={[TYPE.labelStrong, { color: colors.warning }]}>
                  +{live.delayMinutes} min late
                </Text>
              ) : null}
            </View>
            <Text style={[TYPE.sectionTitle, { color: colors.foreground, fontSize: 18 }]} numberOfLines={1}>
              {ride?.busNumber ? `Bus ${ride.busNumber}` : "Your bus"}
              {ride?.departureTime ? ` · ${to12h(ride.departureTime)}` : ""}
            </Text>
            <Text style={[TYPE.body, { color: colors.mutedForeground }]} numberOfLines={1}>
              {ride?.routeName || "Route not set"}
            </Text>
          </View>

          <View style={styles.etaBlock}>
            {live?.boarded ? (
              <Badge tone="green">On board</Badge>
            ) : eta ? (
              <>
                <Text style={[TYPE.stat, { color: colors.foreground }]}>~{eta.mins} min</Text>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>to your stop</Text>
              </>
            ) : busLive ? (
              <>
                <Text style={[TYPE.stat, { color: colors.foreground }]}>{Math.round(busLive.speedKmh)}</Text>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>km/h</Text>
              </>
            ) : null}
          </View>
        </View>

        {myStop && !live?.boarded ? (
          <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
            Your stop: <Text style={{ color: colors.foreground, fontWeight: "600" }}>{myStop.name}</Text>
            {myStop.plannedTime ? ` · planned ${to12h(myStop.plannedTime)}` : ""}
          </Text>
        ) : null}

        {canAskToWait || ride?.conductor?.phone ? (
          <View style={styles.actionRow}>
            {canAskToWait ? (
              <Button
                variant="secondary"
                loading={haltBusy}
                disabled={offline}
                onPress={() => void askBusToWait()}
                icon={<Hand size={17} color={colors.foreground} />}
                label="Ask bus to wait"
                style={{ flex: 1 }}
              />
            ) : null}
            {ride?.conductor?.phone ? (
              <Button
                variant="secondary"
                onPress={() => void Linking.openURL(`tel:${ride.conductor!.phone}`)}
                icon={<Phone size={17} color={colors.success} />}
                label="Call conductor"
                style={{ flex: 1 }}
              />
            ) : null}
          </View>
        ) : null}

        {haltText ? (
          <Alert tone={live?.halt?.status === "APPROVED" ? "success" : "info"}>{haltText}</Alert>
        ) : null}
        {live?.halt?.status === "REJECTED" ? (
          <Alert tone="warning">The crew could not wait this time.</Alert>
        ) : null}
        {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}

        {stops.length > 0 ? (
          <View style={[styles.timelineCard, { borderColor: colors.border, backgroundColor: colors.background }]}>
            {stops.map((s, idx) => {
              const passed = live?.status === "IN_PROGRESS" && idx <= passedIndex;
              const next = live?.status === "IN_PROGRESS" && idx === passedIndex + 1;
              const mine = s.id === ride?.myStopId;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => {
                    if (typeof s.latitude === "number" && typeof s.longitude === "number") {
                      mapRef.current?.focusPoint(s.latitude, s.longitude, 16);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.stopRow,
                    pressed && { backgroundColor: colors.subtle },
                    mine && { backgroundColor: colors.brandSoft },
                  ]}
                >
                  <View
                    style={[
                      styles.stopDot,
                      {
                        borderColor: passed
                          ? colors.border
                          : next
                            ? colors.success
                            : mine
                              ? colors.primary
                              : colors.mutedForeground,
                        backgroundColor: passed
                          ? colors.border
                          : next
                            ? colors.success
                            : mine
                              ? colors.primary
                              : "transparent",
                      },
                    ]}
                  />
                  <Text
                    style={[
                      TYPE.body,
                      styles.stopName,
                      {
                        color: passed ? colors.mutedForeground : colors.foreground,
                        fontWeight: mine || next ? "600" : "400",
                      },
                      s.skipped && styles.skipped,
                    ]}
                    numberOfLines={1}
                  >
                    {s.name}
                    {mine ? " (your stop)" : ""}
                  </Text>
                  {passed || next ? (
                    <Text style={[TYPE.label, { color: next ? colors.success : colors.mutedForeground }]}>
                      {passed ? "Passed" : "Next"}
                    </Text>
                  ) : null}
                  <Text style={[TYPE.label, { color: colors.mutedForeground, fontVariant: ["tabular-nums"] }]}>
                    {to12h(s.plannedTime) || "—"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  emptyWrap: { flex: 1, justifyContent: "center", padding: 20 },
  mapPane: { flex: 1.05, minHeight: 240, position: "relative" },
  floatingControls: {
    position: "absolute",
    right: 12,
    bottom: 20,
    gap: 8,
  },
  fab: {
    borderRadius: 999,
    shadowColor: "#000000",
    shadowOpacity: 0.16,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  sheet: {
    maxHeight: "48%",
    borderTopWidth: 1,
    borderTopLeftRadius: RADII.sheet,
    borderTopRightRadius: RADII.sheet,
    marginTop: -12,
  },
  sheetContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 12,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 4,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  summaryLeft: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  badgeLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  etaBlock: {
    alignItems: "flex-end",
  },
  actionRow: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  timelineCard: {
    borderRadius: RADII.control,
    borderWidth: 1,
    padding: 6,
    gap: 2,
  },
  stopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  stopDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
  },
  stopName: {
    flex: 1,
    minWidth: 0,
  },
  skipped: {
    textDecorationLine: "line-through",
  },
});
