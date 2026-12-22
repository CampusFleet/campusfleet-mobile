import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { OfflineBanner } from "@/components/OfflineBanner";
import { apiFetch, type MobileUser } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { canMarkAttendanceRole, makeClientEventId } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { enqueueAttendance, loadOutbox, readCache, writeCache } from "@/lib/offline-store";
import { flushAttendanceOutbox, isLikelyOfflineError } from "@/lib/sync";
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

  useEffect(() => {
    return () => stopGps();
  }, [stopGps]);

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
        if (syncRes.conflicts.length > 0) {
          setNotice(syncRes.conflicts.join(" · "));
        } else if (syncRes.synced > 0) {
          setNotice(`Synced ${syncRes.synced} queued mark${syncRes.synced === 1 ? "" : "s"}.`);
        }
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
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 5000,
          distanceInterval: 10,
        },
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
      Alert.alert("End this trip?", "Mark this bus run completed now?", [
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
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void flushAndRefresh()} tintColor={BRAND_COLOR} />}
    >
      <OfflineBanner
        offline={offline}
        savedAt={savedAt}
        pendingCount={outbox.length}
        syncing={syncing}
        onSync={() => void flushAndRefresh()}
      />

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {notice ? (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}

      {isManager ? (
        <View style={styles.toolRow}>
          <Pressable onPress={() => router.push("/manager-security")} style={styles.toolBtn}>
            <Text style={styles.toolText}>Security alerts</Text>
          </Pressable>
          <Pressable onPress={() => router.push("/manager-fleet")} style={styles.toolBtn}>
            <Text style={styles.toolText}>Live fleet</Text>
          </Pressable>
          <Pressable onPress={() => router.push("/manager-payments")} style={styles.toolBtn}>
            <Text style={styles.toolText}>Fee inbox</Text>
          </Pressable>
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
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  Bus {item.bus.busNumber} · {item.shift?.name || item.status}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {loading && !duty ? (
        <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginTop: 40 }} />
      ) : trip ? (
        <>
          <View style={styles.card}>
            <Text style={styles.kicker}>
              {[trip.shift?.name, trip.status].filter(Boolean).join(" · ")}
            </Text>
            <Text style={styles.busTitle}>Bus {trip.bus.busNumber}</Text>
            <Text style={styles.routeText}>{trip.route?.name || "Route not set"}</Text>
            <Text style={styles.muted}>
              {trip.bus.registrationNo} · {boardedCount}/{duty?.manifest.length ?? 0} boarded
              {!canMark ? " · Read-only manifest" : ""}
            </Text>

            <View style={styles.toolRow}>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/crew-scanner",
                    params: { tripId: trip.id, busId: String(trip.bus.id), busNumber: String(trip.bus.busNumber) },
                  })
                }
                style={styles.toolBtn}
              >
                <Text style={styles.toolText}>Scan pass</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push({ pathname: "/crew-seats", params: { tripId: trip.id } })}
                style={styles.toolBtn}
              >
                <Text style={styles.toolText}>Seat map</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push({ pathname: "/crew-halts", params: { tripId: trip.id } })}
                style={[styles.toolBtn, styles.sosToolBtn]}
              >
                <Text style={styles.sosToolText}>
                  Halts{duty?.pendingHaltRequests ? ` (${duty.pendingHaltRequests})` : ""} &amp; SOS
                </Text>
              </Pressable>
            </View>
          </View>

          {canDrive ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Trip &amp; GPS controls</Text>
              <View style={styles.toolRow}>
                {trip.status === "SCHEDULED" || trip.status === "DELAYED" ? (
                  <Pressable disabled={actionBusy} onPress={() => void tripAction("START")} style={styles.primaryBtn}>
                    <Text style={styles.primaryText}>Start trip</Text>
                  </Pressable>
                ) : trip.status === "IN_PROGRESS" ? (
                  <>
                    <Pressable
                      disabled={actionBusy || stopIdx <= 0}
                      onPress={() => void tripAction("SET_STOP", Math.max(0, stopIdx - 1))}
                      style={styles.toolBtn}
                    >
                      <Text style={styles.toolText}>Prev stop</Text>
                    </Pressable>
                    <Pressable
                      disabled={actionBusy || stopIdx >= Math.max(0, stops.length - 1)}
                      onPress={() => void tripAction("SET_STOP", stopIdx + 1)}
                      style={styles.toolBtn}
                    >
                      <Text style={styles.toolText}>Next stop</Text>
                    </Pressable>
                    <Pressable disabled={actionBusy} onPress={() => void tripAction("END")} style={styles.endBtn}>
                      <Text style={styles.endText}>End</Text>
                    </Pressable>
                  </>
                ) : (
                  <Text style={styles.muted}>Trip status: {trip.status}</Text>
                )}
              </View>

              <Pressable
                onPress={() => void toggleGps()}
                style={[styles.gpsBtn, gpsActive && styles.gpsActiveBtn]}
              >
                <Text style={[styles.gpsText, gpsActive && styles.gpsActiveText]}>
                  {gpsActive ? "Stop live GPS broadcast" : "Start live GPS broadcast"}
                </Text>
              </Pressable>
              {gpsStatus ? <Text style={styles.muted}>{gpsStatus}</Text> : null}
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              Roll call{tally?.status ? ` · ${tally.status}` : ""}
            </Text>
            {tally?.counts ? (
              <Text style={styles.muted}>
                In bus: {tally.counts.IN_BUS ?? 0} · Coming: {tally.counts.COMING ?? 0} · Not coming:{" "}
                {tally.counts.NOT_COMING ?? 0} · No reply: {tally.counts.NO_REPLY ?? 0}
              </Text>
            ) : (
              <Text style={styles.muted}>Ring riders before departure to confirm who is boarding.</Text>
            )}
            <View style={styles.toolRow}>
              <Pressable disabled={actionBusy} onPress={() => void rollCallAction("start")} style={styles.primaryBtn}>
                <Text style={styles.primaryText}>Start</Text>
              </Pressable>
              <Pressable disabled={actionBusy} onPress={() => void rollCallAction("remind")} style={styles.toolBtn}>
                <Text style={styles.toolText}>Remind</Text>
              </Pressable>
              <Pressable disabled={actionBusy} onPress={() => void rollCallAction("close")} style={styles.toolBtn}>
                <Text style={styles.toolText}>Close</Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.tabletGrid, isTablet && styles.tabletGridWide]}>
            <View style={[styles.tabletCol, isTablet && styles.tabletLeft]}>
              {stops.length ? (
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Route stops ({stops.length})</Text>
                  <View style={styles.stopList}>
                    {stops.map((s, idx) => (
                      <View key={s.stopId} style={[styles.stopRow, idx === stopIdx && trip.status === "IN_PROGRESS" && styles.stopRowCurrent]}>
                        <Text style={styles.stopOrder}>{s.order}</Text>
                        <Text style={[styles.stopName, s.skipped && styles.stopSkipped]}>
                          {s.name}
                          {idx === stopIdx && trip.status === "IN_PROGRESS" ? " (Now)" : ""}
                        </Text>
                        {typeof s.riders === "number" ? (
                          <Text style={styles.stopCount}>{s.riders} riders</Text>
                        ) : null}
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>

            <View style={[styles.tabletCol, isTablet && styles.tabletRight]}>
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Manifest ({filteredManifest.length})</Text>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search rider, stop, or seat…"
                  placeholderTextColor="#9ca3af"
                  style={styles.search}
                />

                {filteredManifest.length === 0 ? (
                  <Text style={styles.muted}>No riders match right now.</Text>
                ) : (
                  <View style={styles.riderList}>
                    {filteredManifest.map((rider) => {
                      const st = effectiveStatus(rider);
                      const isBoarded = st.status === "BOARDED";
                      const isAbsent = st.status === "ABSENT";
                      return (
                        <View key={rider.reservationId} style={styles.riderCard}>
                          <View style={styles.riderTop}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.riderName}>
                                {rider.fullName}
                                {rider.kind === "TEACHER" ? " · Staff" : ""}
                              </Text>
                              <Text style={styles.riderMeta}>
                                {[rider.boardingStopName, rider.seat ? `Seat ${rider.seat}` : null]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </Text>
                            </View>
                            <View style={styles.badges}>
                              {st.queued ? <Text style={styles.queuedBadge}>Pending sync</Text> : null}
                              <Text
                                style={[
                                  styles.statusBadge,
                                  isBoarded && styles.statusBoarded,
                                  isAbsent && styles.statusAbsent,
                                ]}
                              >
                                {st.status}
                              </Text>
                            </View>
                          </View>

                          {canMark ? (
                            <View style={styles.actions}>
                              <Pressable
                                onPress={() => void markRider(rider, "BOARDED")}
                                style={[styles.actionBtn, isBoarded && styles.boardedBtnActive]}
                              >
                                <Text style={[styles.actionText, isBoarded && styles.actionTextActive]}>
                                  Boarded
                                </Text>
                              </Pressable>
                              <Pressable
                                onPress={() => void markRider(rider, "ABSENT")}
                                style={[styles.actionBtn, isAbsent && styles.absentBtnActive]}
                              >
                                <Text style={[styles.actionText, isAbsent && styles.actionTextActive]}>
                                  Absent
                                </Text>
                              </Pressable>
                            </View>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            </View>
          </View>
        </>
      ) : (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>No trip assigned today</Text>
          <Text style={styles.muted}>
            Pull down to refresh when your dispatch schedule is published.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  tabletGrid: { gap: 12 },
  tabletGridWide: { flexDirection: "row", alignItems: "flex-start" },
  tabletCol: { gap: 12 },
  tabletLeft: { flex: 0.9 },
  tabletRight: { flex: 1.3 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  kicker: { fontSize: 12, fontWeight: "700", color: BRAND_COLOR, letterSpacing: 0.3 },
  busTitle: { fontSize: 28, fontWeight: "900", color: "#111827" },
  routeText: { fontSize: 15, fontWeight: "600", color: "#374151" },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: "#111827" },
  muted: { fontSize: 13, color: "#6b7280", lineHeight: 18 },
  toolRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  toolBtn: {
    flex: 1,
    minWidth: 90,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#ddd6fe",
    backgroundColor: "#faf5ff",
    paddingVertical: 10,
    alignItems: "center",
  },
  toolText: { fontSize: 13, fontWeight: "700", color: BRAND_COLOR },
  sosToolBtn: { borderColor: "#fecaca", backgroundColor: "#fef2f2" },
  sosToolText: { fontSize: 13, fontWeight: "700", color: "#b91c1c" },
  primaryBtn: {
    flex: 1,
    minWidth: 90,
    borderRadius: 10,
    backgroundColor: BRAND_COLOR,
    paddingVertical: 10,
    alignItems: "center",
  },
  primaryText: { fontSize: 13, fontWeight: "700", color: "#ffffff" },
  endBtn: {
    borderRadius: 10,
    backgroundColor: "#dc2626",
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: "center",
  },
  endText: { fontSize: 13, fontWeight: "700", color: "#ffffff" },
  gpsBtn: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#d1d5db",
    backgroundColor: "#f9fafb",
    paddingVertical: 11,
    alignItems: "center",
  },
  gpsActiveBtn: { borderColor: "#059669", backgroundColor: "#ecfdf5" },
  gpsText: { fontSize: 13, fontWeight: "700", color: "#374151" },
  gpsActiveText: { color: "#065f46" },
  tripChips: { gap: 8, paddingVertical: 2 },
  chip: {
    backgroundColor: "#ffffff",
    borderColor: "#d1d5db",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: BRAND_COLOR, borderColor: BRAND_COLOR },
  chipText: { fontSize: 13, fontWeight: "600", color: "#374151" },
  chipTextActive: { color: "#ffffff" },
  stopList: { gap: 6 },
  stopRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 3, paddingHorizontal: 4, borderRadius: 8 },
  stopRowCurrent: { backgroundColor: "#f5f3ff" },
  stopOrder: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: "#ede9fe",
    color: BRAND_COLOR,
    textAlign: "center",
    lineHeight: 22,
    fontSize: 11,
    fontWeight: "700",
  },
  stopName: { flex: 1, fontSize: 13, color: "#111827", fontWeight: "500" },
  stopSkipped: { textDecorationLine: "line-through", color: "#9ca3af" },
  stopCount: { fontSize: 12, color: "#6b7280", fontWeight: "600" },
  search: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: "#111827",
    backgroundColor: "#f9fafb",
  },
  riderList: { gap: 10 },
  riderCard: {
    backgroundColor: "#f9fafb",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    gap: 8,
  },
  riderTop: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  riderName: { fontSize: 14, fontWeight: "700", color: "#111827" },
  riderMeta: { fontSize: 12, color: "#6b7280", marginTop: 2 },
  badges: { alignItems: "flex-end", gap: 4 },
  queuedBadge: {
    fontSize: 10,
    fontWeight: "700",
    color: "#92400e",
    backgroundColor: "#fef3c7",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusBadge: {
    fontSize: 10,
    fontWeight: "700",
    color: "#374151",
    backgroundColor: "#e5e7eb",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusBoarded: { color: "#065f46", backgroundColor: "#d1fae5" },
  statusAbsent: { color: "#991b1b", backgroundColor: "#fee2e2" },
  actions: { flexDirection: "row", gap: 8 },
  actionBtn: {
    flex: 1,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#d1d5db",
    backgroundColor: "#ffffff",
    paddingVertical: 8,
    alignItems: "center",
  },
  boardedBtnActive: { backgroundColor: "#059669", borderColor: "#059669" },
  absentBtnActive: { backgroundColor: "#dc2626", borderColor: "#dc2626" },
  actionText: { fontSize: 13, fontWeight: "700", color: "#374151" },
  actionTextActive: { color: "#ffffff" },
  errorBox: { backgroundColor: "#fef2f2", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#fecaca" },
  errorText: { color: "#b91c1c", fontSize: 13 },
  noticeBox: { backgroundColor: "#f5f3ff", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#ddd6fe" },
  noticeText: { color: BRAND_COLOR, fontSize: 13, fontWeight: "600" },
});
