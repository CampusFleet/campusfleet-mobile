import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert as NativeAlert,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import {
  Armchair,
  BusFront,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Navigation,
  PhoneCall,
  QrCode,
  ReceiptIndianRupee,
  ShieldAlert,
  Siren,
} from "lucide-react-native";
import { CallAlertPermissionCard } from "@/components/CallAlertPermissionCard";
import { OfflineBanner } from "@/components/OfflineBanner";
import { Alert, Badge, Button, Card, EmptyState, Input, SectionTitle } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch, type MobileUser } from "@/lib/auth";
import { canMarkAttendanceRole, makeClientEventId } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { enqueueAttendance, loadOutbox, readCache, writeCache } from "@/lib/offline-store";
import { flushAttendanceOutbox, isLikelyOfflineError } from "@/lib/sync";
import { useTheme } from "@/lib/theme-context";
import type { CrewDutyResponse, DutyPassenger, PendingAttendanceEvent } from "@/lib/types";

interface RollCallTally {
  id?: string;
  status?: string;
  round?: number;
  maxRounds?: number;
  counts?: {
    IN_BUS?: number;
    COMING?: number;
    NOT_COMING?: number;
    NO_REPLY?: number;
  };
}

export function CrewDutyView({ user }: { user: MobileUser }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { isTablet, contentMaxWidth } = useResponsiveLayout();
  const canMark = canMarkAttendanceRole(user.role);
  const canDrive =
    user.role === "driver" ||
    user.role === "transport_manager" ||
    user.role === "transport_admin" ||
    user.role === "admin";
  const isManager =
    user.role === "transport_manager" ||
    user.role === "transport_admin" ||
    user.role === "admin";

  const [duty, setDuty] = useState<CrewDutyResponse | null>(null);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [tally, setTally] = useState<RollCallTally | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [outbox, setOutbox] = useState<PendingAttendanceEvent[]>([]);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const gpsSubRef = useRef<Location.LocationSubscription | null>(null);
  const lastPingMsRef = useRef(0);

  const cacheKey = selectedTripId ? `duty-${selectedTripId}` : "duty-current";

  const stopGps = useCallback(() => {
    gpsSubRef.current?.remove();
    gpsSubRef.current = null;
    setGpsActive(false);
    setGpsStatus(null);
  }, []);

  useEffect(() => () => stopGps(), [stopGps]);

  const hydrate = useCallback(async () => {
    const [cached, queued] = await Promise.all([
      readCache<CrewDutyResponse>(user.id, cacheKey),
      loadOutbox(user.id),
    ]);
    if (cached) {
      setDuty(cached.data);
      setSavedAt(cached.savedAt);
    }
    setOutbox(queued);
  }, [user.id, cacheKey]);

  const loadRollCall = useCallback(async (tripId: string) => {
    try {
      const res = await apiFetch(`/api/conductor/roll-call?tripId=${encodeURIComponent(tripId)}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) setTally((data.tally ?? null) as RollCallTally | null);
    } catch {
      // keep previous tally offline
    }
  }, []);

  const flushAndRefresh = useCallback(
    async (tripIdOverride?: string | null) => {
      const targetTripId = tripIdOverride ?? selectedTripId;
      setLoading(true);
      setError(null);
      setNotice(null);
      try {
        setSyncing(true);
        const syncRes = await flushAttendanceOutbox(user.id);
        setOutbox(syncRes.remaining);
        if (syncRes.conflicts.length > 0) setNotice(syncRes.conflicts.join(" · "));
        else if (syncRes.synced > 0) setNotice(`Synced ${syncRes.synced} queued mark${syncRes.synced === 1 ? "" : "s"}.`);
        setSyncing(false);

        const qs = targetTripId ? `?tripId=${encodeURIComponent(targetTripId)}` : "";
        const res = await apiFetch(`/api/crew/duty${qs}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || "Could not load today's duty.");

        const payload: CrewDutyResponse = {
          me: data.me,
          trips: Array.isArray(data.trips) ? data.trips : [],
          trip: data.trip ?? null,
          manifest: Array.isArray(data.manifest) ? data.manifest : [],
          pendingHaltRequests: Number(data.pendingHaltRequests ?? 0),
          haltRequests: Array.isArray(data.haltRequests) ? data.haltRequests : [],
          busLocation: data.busLocation ?? null,
          pastStopAlerts: Array.isArray(data.pastStopAlerts) ? data.pastStopAlerts : [],
        };
        setDuty(payload);
        setOffline(false);
        const key = targetTripId ? `duty-${targetTripId}` : "duty-current";
        const ts = await writeCache(user.id, key, payload);
        if (payload.trip?.id) {
          await writeCache(user.id, `duty-${payload.trip.id}`, payload);
          void loadRollCall(payload.trip.id);
        }
        setSavedAt(ts);
      } catch (err) {
        setSyncing(false);
        if (isLikelyOfflineError(err)) setOffline(true);
        else setError(err instanceof Error ? err.message : "Could not refresh duty.");
      } finally {
        setLoading(false);
      }
    },
    [selectedTripId, user.id, loadRollCall]
  );

  useEffect(() => {
    void hydrate().then(() => flushAndRefresh());
  }, [hydrate, flushAndRefresh]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void flushAndRefresh();
    });
    return () => sub.remove();
  }, [flushAndRefresh]);

  const trip = duty?.trip ?? null;

  const toggleGps = async () => {
    if (gpsActive) {
      stopGps();
      return;
    }
    if (!trip) return;
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== "granted") {
      setError("Allow location permission to broadcast live bus GPS.");
      return;
    }
    setError(null);
    setGpsActive(true);
    setGpsStatus("Starting live GPS…");
    try {
      gpsSubRef.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 10 },
        (pos) => {
          const now = Date.now();
          if (now - lastPingMsRef.current < 4500) return;
          lastPingMsRef.current = now;
          const speedKmh =
            pos.coords.speed != null && pos.coords.speed >= 0
              ? Math.round(pos.coords.speed * 3.6)
              : 0;
          void apiFetch("/api/telematics/live", {
            method: "POST",
            body: JSON.stringify({
              busId: trip.bus.id,
              busNumber: trip.bus.busNumber,
              tripId: trip.id,
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              speedKmh,
              headingDeg: pos.coords.heading ?? 0,
              accuracy: pos.coords.accuracy ?? undefined,
              timestamp: new Date(pos.timestamp).toISOString(),
              source: "driver_mobile_app",
            }),
          })
            .then((r) => {
              if (r.ok) {
                setGpsStatus(`Live · ${speedKmh} km/h · sent ${new Date().toLocaleTimeString("en-IN", { timeStyle: "short" })}`);
              } else {
                setGpsStatus("GPS queued / retry on next move");
              }
            })
            .catch(() => setGpsStatus("Offline — waiting for signal"));
        }
      );
    } catch {
      stopGps();
      setError("Could not start GPS updates.");
    }
  };

  const tripAction = async (action: "START" | "SET_STOP" | "END", stopIndex?: number) => {
    if (!trip || !canDrive) return;
    const run = async () => {
      setActionBusy(true);
      setError(null);
      setNotice(null);
      try {
        const res = await apiFetch("/api/crew/trip", {
          method: "POST",
          body: JSON.stringify({
            tripId: trip.id,
            action,
            ...(typeof stopIndex === "number" ? { stopIndex } : {}),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || "Could not update trip.");
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        if (action === "END") stopGps();
        setNotice(
          action === "START"
            ? "Trip started."
            : action === "END"
              ? "Trip completed."
              : `Moved to stop ${(stopIndex ?? 0) + 1}.`
        );
        void flushAndRefresh(trip.id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not update trip.");
      } finally {
        setActionBusy(false);
      }
    };
    if (action === "END") {
      NativeAlert.alert("End this trip?", "Mark this bus run completed now?", [
        { text: "Cancel", style: "cancel" },
        { text: "End trip", style: "destructive", onPress: () => void run() },
      ]);
      return;
    }
    await run();
  };

  const rollCallAction = async (action: "start" | "remind" | "close") => {
    if (!trip) return;
    setActionBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/conductor/roll-call", {
        method: "POST",
        body: JSON.stringify({ tripId: trip.id, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not update roll call.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setTally((data.tally ?? null) as RollCallTally | null);
      setNotice(data.message || "Roll call updated.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update roll call.");
    } finally {
      setActionBusy(false);
    }
  };

  const queuedByRider = useMemo(() => {
    const map = new Map<string, PendingAttendanceEvent>();
    for (const evt of outbox) map.set(`${evt.tripId}:${evt.studentId}`, evt);
    return map;
  }, [outbox]);

  const markRider = async (rider: DutyPassenger, status: "BOARDED" | "ABSENT") => {
    if (!canMark || !trip) return;
    const event: PendingAttendanceEvent = {
      clientEventId: makeClientEventId(),
      tripId: trip.id,
      studentId: rider.studentId,
      studentName: rider.fullName,
      status,
      method: "MANUAL_SELECT",
      recordedAt: new Date().toISOString(),
    };
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch("/api/crew/attendance", {
        method: "POST",
        body: JSON.stringify(event),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setOffline(false);
        setDuty((prev) => {
          if (!prev) return prev;
          const next: CrewDutyResponse = {
            ...prev,
            manifest: prev.manifest.map((p) =>
              p.studentId === rider.studentId
                ? { ...p, status, boardedAt: status === "BOARDED" ? event.recordedAt : null }
                : p
            ),
          };
          void writeCache(user.id, cacheKey, next);
          return next;
        });
        return;
      }
      if (res.status >= 500 || res.status === 429) throw new Error("Retry offline");
      setError(data.error || "Could not mark attendance.");
    } catch {
      const nextOutbox = await enqueueAttendance(user.id, event);
      setOutbox(nextOutbox);
      setOffline(true);
      setNotice(`Saved offline: ${rider.fullName} marked ${status.toLowerCase()}.`);
    }
  };

  const filteredManifest = useMemo(() => {
    const list = duty?.manifest ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.boardingStopName.toLowerCase().includes(q) ||
        (p.seat || "").toLowerCase().includes(q) ||
        p.studentIdCode.toLowerCase().includes(q)
    );
  }, [duty?.manifest, query]);

  const effectiveStatus = (p: DutyPassenger): { status: string; queued: boolean } => {
    if (!trip) return { status: p.status, queued: false };
    const queued = queuedByRider.get(`${trip.id}:${p.studentId}`);
    return queued ? { status: queued.status, queued: true } : { status: p.status, queued: false };
  };

  const boardedCount = (duty?.manifest ?? []).filter((p) => effectiveStatus(p).status === "BOARDED").length;
  const stops = trip?.route?.stops ?? [];
  const stopIdx = trip?.currentStopIndex ?? 0;

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => void flushAndRefresh()} tintColor={colors.primary} />
      }
    >
      <OfflineBanner
        offline={offline}
        savedAt={savedAt}
        pendingCount={outbox.length}
        syncing={syncing}
        onSync={() => void flushAndRefresh()}
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <CallAlertPermissionCard />

      {duty?.pastStopAlerts?.length ? (
        <Alert tone="warning" title="Rider past drop-off stop">
          {duty.pastStopAlerts
            .map((a) => `${a.fullName} (expected ${a.expectedStopName})`)
            .join(", ")}
        </Alert>
      ) : null}

      {isManager ? (
        <View style={styles.toolRow}>
          <Button
            variant="secondary"
            label="Security"
            icon={<ShieldAlert size={16} color={colors.primary} />}
            onPress={() => router.push("/manager-security")}
            style={styles.toolFlex}
          />
          <Button
            variant="secondary"
            label="Live fleet"
            icon={<MapPin size={16} color={colors.primary} />}
            onPress={() => router.push("/manager-fleet")}
            style={styles.toolFlex}
          />
          <Button
            variant="secondary"
            label="Fee inbox"
            icon={<ReceiptIndianRupee size={16} color={colors.primary} />}
            onPress={() => router.push("/manager-payments")}
            style={styles.toolFlex}
          />
        </View>
      ) : null}

      {duty && duty.trips.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tripChips}>
          {duty.trips.map((item) => {
            const active = trip?.id === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => {
                  setSelectedTripId(item.id);
                  void flushAndRefresh(item.id);
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    TYPE.labelStrong,
                    { color: active ? colors.primaryForeground : colors.foreground },
                  ]}
                >
                  Bus {item.bus.busNumber} · {item.shift?.name || item.status}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {loading && !duty ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : trip ? (
        <>
          <Card>
            <View style={styles.badgeRow}>
              <Badge tone={trip.status === "IN_PROGRESS" ? "green" : "brand"} dot={trip.status === "IN_PROGRESS"}>
                {[trip.shift?.name, trip.status.replace(/_/g, " ")].filter(Boolean).join(" · ")}
              </Badge>
              {duty?.busLocation ? <Badge tone="green" dot>GPS live</Badge> : null}
            </View>

            <View>
              <Text style={[TYPE.busHero, { color: colors.foreground }]}>Bus {trip.bus.busNumber}</Text>
              <Text style={[TYPE.bodyStrong, { color: colors.mutedForeground }]}>
                {trip.route?.name || "Route not set"}
              </Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground, marginTop: 2 }]}>
                {trip.bus.registrationNo} · {boardedCount}/{duty?.manifest.length ?? 0} boarded
                {!canMark ? " · Read-only manifest" : ""}
              </Text>
            </View>

            <View style={styles.toolRow}>
              <Button
                variant="primary"
                label="Live map"
                icon={<MapPin size={16} color={colors.primaryForeground} />}
                onPress={() => router.push({ pathname: "/crew-map", params: { tripId: trip.id } })}
                style={styles.toolFlex}
              />
              <Button
                variant="secondary"
                label="Scan pass"
                icon={<QrCode size={16} color={colors.primary} />}
                onPress={() =>
                  router.push({
                    pathname: "/crew-scanner",
                    params: { tripId: trip.id, busId: String(trip.bus.id), busNumber: String(trip.bus.busNumber) },
                  })
                }
                style={styles.toolFlex}
              />
            </View>
            <View style={styles.toolRow}>
              <Button
                variant="secondary"
                label="Seat map"
                icon={<Armchair size={16} color={colors.primary} />}
                onPress={() => router.push({ pathname: "/crew-seats", params: { tripId: trip.id } })}
                style={styles.toolFlex}
              />
              <Button
                variant="danger"
                label={`Halts${duty?.pendingHaltRequests ? ` (${duty.pendingHaltRequests})` : ""} & SOS`}
                icon={<Siren size={16} color={colors.danger} />}
                onPress={() => router.push({ pathname: "/crew-halts", params: { tripId: trip.id } })}
                style={styles.toolFlex}
              />
            </View>
          </Card>

          {canDrive ? (
            <Card>
              <SectionTitle>Trip &amp; GPS controls</SectionTitle>
              <View style={styles.toolRow}>
                {trip.status === "SCHEDULED" || trip.status === "DELAYED" ? (
                  <Button
                    variant="primary"
                    size="lg"
                    block
                    disabled={actionBusy}
                    label="Start trip"
                    onPress={() => void tripAction("START")}
                  />
                ) : trip.status === "IN_PROGRESS" ? (
                  <>
                    <Button
                      variant="secondary"
                      size="lg"
                      disabled={actionBusy || stopIdx <= 0}
                      label="Prev"
                      icon={<ChevronLeft size={18} color={colors.foreground} />}
                      onPress={() => void tripAction("SET_STOP", Math.max(0, stopIdx - 1))}
                      style={{ flex: 1 }}
                    />
                    <Button
                      variant="primary"
                      size="lg"
                      disabled={actionBusy || stopIdx >= Math.max(0, stops.length - 1)}
                      label="Next stop"
                      icon={<ChevronRight size={18} color={colors.primaryForeground} />}
                      onPress={() => void tripAction("SET_STOP", stopIdx + 1)}
                      style={{ flex: 1.2 }}
                    />
                    <Button
                      variant="danger"
                      size="lg"
                      disabled={actionBusy}
                      label="End"
                      onPress={() => void tripAction("END")}
                    />
                  </>
                ) : (
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                    Trip status: {trip.status}
                  </Text>
                )}
              </View>

              <Button
                variant={gpsActive ? "success" : "secondary"}
                size="lg"
                block
                icon={<Navigation size={18} color={gpsActive ? "#ffffff" : colors.primary} />}
                label={gpsActive ? "Stop live GPS broadcast" : "Start live GPS broadcast"}
                onPress={() => void toggleGps()}
              />
              {gpsStatus ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{gpsStatus}</Text> : null}
            </Card>
          ) : null}

          <Card>
            <View style={styles.badgeRow}>
              <PhoneCall size={16} color={colors.primary} />
              <SectionTitle>Roll call{tally?.status ? ` · ${tally.status}` : ""}</SectionTitle>
            </View>
            {tally?.counts ? (
              <Text style={[TYPE.body, { fontSize: 13, color: colors.mutedForeground, fontVariant: ["tabular-nums"] }]}>
                In bus: {tally.counts.IN_BUS ?? 0} · Coming: {tally.counts.COMING ?? 0} · Not coming:{" "}
                {tally.counts.NOT_COMING ?? 0} · No reply: {tally.counts.NO_REPLY ?? 0}
              </Text>
            ) : (
              <Text style={[TYPE.body, { fontSize: 13, color: colors.mutedForeground }]}>
                Ring riders before departure to confirm who is boarding.
              </Text>
            )}
            <View style={styles.toolRow}>
              <Button variant="primary" disabled={actionBusy} label="Start" onPress={() => void rollCallAction("start")} style={styles.toolFlex} />
              <Button variant="secondary" disabled={actionBusy} label="Remind" onPress={() => void rollCallAction("remind")} style={styles.toolFlex} />
              <Button variant="secondary" disabled={actionBusy} label="Close" onPress={() => void rollCallAction("close")} style={styles.toolFlex} />
            </View>
          </Card>

          <View style={[styles.tabletGrid, isTablet && styles.tabletGridWide]}>
            {stops.length ? (
              <View style={isTablet ? styles.tabletLeft : undefined}>
                <Card>
                  <SectionTitle>Route stops ({stops.length})</SectionTitle>
                  <View style={styles.stopList}>
                    {stops.map((s, idx) => {
                      const current = idx === stopIdx && trip.status === "IN_PROGRESS";
                      return (
                        <View
                          key={s.stopId}
                          style={[
                            styles.stopRow,
                            current && { backgroundColor: colors.brandSoft },
                          ]}
                        >
                          <View style={[styles.stopOrder, { backgroundColor: current ? colors.primary : colors.subtle }]}>
                            <Text style={[TYPE.labelStrong, { color: current ? colors.primaryForeground : colors.mutedForeground }]}>
                              {s.order}
                            </Text>
                          </View>
                          <Text
                            style={[
                              TYPE.body,
                              {
                                flex: 1,
                                color: s.skipped ? colors.mutedForeground : colors.foreground,
                                fontWeight: current ? "600" : "400",
                                textDecorationLine: s.skipped ? "line-through" : "none",
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {s.name}
                            {current ? " (Now)" : ""}
                          </Text>
                          {typeof s.riders === "number" ? (
                            <Text style={[TYPE.labelStrong, { color: colors.mutedForeground, fontVariant: ["tabular-nums"] }]}>
                              {s.riders}
                            </Text>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                </Card>
              </View>
            ) : null}

            <View style={isTablet ? styles.tabletRight : undefined}>
              <Card>
                <SectionTitle>Manifest ({filteredManifest.length})</SectionTitle>
                <Input
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search rider, stop, or seat…"
                />

                {filteredManifest.length === 0 ? (
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No riders match right now.</Text>
                ) : (
                  <View style={styles.riderList}>
                    {filteredManifest.map((rider) => {
                      const st = effectiveStatus(rider);
                      const isBoarded = st.status === "BOARDED";
                      const isAbsent = st.status === "ABSENT";
                      return (
                        <View
                          key={rider.reservationId}
                          style={[
                            styles.riderCard,
                            { backgroundColor: colors.subtle, borderColor: colors.border },
                          ]}
                        >
                          <View style={styles.riderTop}>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
                                {rider.fullName}
                                {rider.kind === "TEACHER" ? " · Staff" : ""}
                              </Text>
                              <Text style={[TYPE.label, { color: colors.mutedForeground, marginTop: 2 }]}>
                                {[rider.boardingStopName, rider.seat ? `Seat ${rider.seat}` : null]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </Text>
                            </View>
                            <View style={styles.badges}>
                              {st.queued ? <Badge tone="amber">Pending sync</Badge> : null}
                              <Badge tone={isBoarded ? "green" : isAbsent ? "red" : "neutral"}>
                                {st.status}
                              </Badge>
                            </View>
                          </View>

                          {canMark ? (
                            <View style={styles.toolRow}>
                              <Button
                                variant={isBoarded ? "success" : "secondary"}
                                label="Boarded"
                                onPress={() => void markRider(rider, "BOARDED")}
                                style={{ flex: 1 }}
                              />
                              <Button
                                variant={isAbsent ? "danger" : "secondary"}
                                label="Absent"
                                onPress={() => void markRider(rider, "ABSENT")}
                                style={{ flex: 1 }}
                              />
                            </View>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                )}
              </Card>
            </View>
          </View>
        </>
      ) : (
        <Card>
          <EmptyState
            icon={<BusFront size={26} color={colors.mutedForeground} />}
            title="No trip assigned today"
            description="Pull down to refresh when your dispatch schedule is published."
          />
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  tabletGrid: { gap: 12 },
  tabletGridWide: { flexDirection: "row", alignItems: "flex-start" },
  tabletLeft: { flex: 0.9 },
  tabletRight: { flex: 1.3 },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  toolRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  toolFlex: { flex: 1, minWidth: 100 },
  tripChips: { gap: 8, paddingVertical: 2 },
  chip: {
    borderWidth: 1,
    borderRadius: RADII.pill,
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: "center",
  },
  stopList: { gap: 4 },
  stopRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 38, paddingHorizontal: 6, borderRadius: 8 },
  stopOrder: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  riderList: { gap: 10 },
  riderCard: {
    borderRadius: RADII.control,
    padding: 12,
    borderWidth: 1,
    gap: 10,
  },
  riderTop: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  badges: { alignItems: "flex-end", gap: 4 },
});
