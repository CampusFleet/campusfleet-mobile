import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams } from "expo-router";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { BRAND_COLOR } from "@/lib/config";
import { canMarkAttendanceRole, makeClientEventId } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { enqueueAttendance, readCache, writeCache } from "@/lib/offline-store";
import { buildSeatRows } from "@/lib/seat-map";
import type { CrewDutyResponse, DutyPassenger } from "@/lib/types";

export default function CrewSeatsScreen() {
  const { user } = useAuth();
  const { contentMaxWidth } = useResponsiveLayout();
  const params = useLocalSearchParams<{ tripId?: string }>();
  const tripId = typeof params.tripId === "string" ? params.tripId : undefined;
  const canMark = canMarkAttendanceRole(user?.role);

  const [duty, setDuty] = useState<CrewDutyResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedSeat, setSelectedSeat] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const qs = tripId ? `?tripId=${encodeURIComponent(tripId)}` : "";
      const res = await apiFetch(`/api/crew/duty${qs}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        const next: CrewDutyResponse = {
          me: data.me,
          trips: Array.isArray(data.trips) ? data.trips : [],
          trip: data.trip ?? null,
          manifest: Array.isArray(data.manifest) ? data.manifest : [],
          pendingHaltRequests: Number(data.pendingHaltRequests ?? 0),
        };
        setDuty(next);
        await writeCache(user.id, tripId ? `duty-${tripId}` : "duty-current", next);
      }
    } finally {
      setLoading(false);
    }
  }, [user?.id, tripId]);

  useEffect(() => {
    if (!user?.id) return;
    void readCache<CrewDutyResponse>(user.id, tripId ? `duty-${tripId}` : "duty-current").then((c) => {
      if (c) setDuty(c.data);
    });
    void load();
  }, [user?.id, tripId, load]);

  const trip = duty?.trip ?? null;
  const manifest = duty?.manifest ?? [];

  const seatLayout = useMemo(() => {
    if (!trip) return { rows: [], allSeats: [] as string[] };
    return buildSeatRows(trip.bus);
  }, [trip]);

  const teacherSeatSet = useMemo(() => {
    const count = Math.max(0, Number(trip?.bus.teacherSeatsCount) || 0);
    return new Set(seatLayout.allSeats.slice(0, count));
  }, [seatLayout.allSeats, trip?.bus.teacherSeatsCount]);

  const riderBySeat = useMemo(() => {
    const map = new Map<string, DutyPassenger>();
    for (const p of manifest) {
      if (p.seat && p.status !== "ABSENT") {
        map.set(p.seat.toUpperCase(), p);
      }
    }
    return map;
  }, [manifest]);

  const assignSeat = async (rider: DutyPassenger, seat: string) => {
    if (!user?.id || !trip || !canMark) return;
    setSelectedSeat(null);
    const event = {
      clientEventId: makeClientEventId(),
      tripId: trip.id,
      studentId: rider.studentId,
      studentName: rider.fullName,
      status: "BOARDED" as const,
      seat,
      method: "SEAT_MAP_SELECT" as const,
      recordedAt: new Date().toISOString(),
    };
    try {
      const res = await apiFetch("/api/crew/attendance", {
        method: "POST",
        body: JSON.stringify(event),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setNotice(`${rider.fullName} seated on ${seat}.`);
        setDuty((prev) =>
          prev
            ? {
                ...prev,
                manifest: prev.manifest.map((p) =>
                  p.studentId === rider.studentId ? { ...p, seat, status: "BOARDED" } : p
                ),
              }
            : prev
        );
        return;
      }
      if (res.status >= 500 || res.status === 429) throw new Error("Retry offline");
      setNotice(data.error || "Could not assign seat.");
    } catch {
      await enqueueAttendance(user.id, event);
      setNotice(`Saved offline: ${rider.fullName} → Seat ${seat}.`);
    }
  };

  const occupant = selectedSeat ? riderBySeat.get(selectedSeat) ?? null : null;
  const unseated = manifest.filter((p) => p.status !== "ABSENT" && (!p.seat || p.status !== "BOARDED"));

  const renderCell = (code: string, exists: boolean) => {
    if (!exists) return <View key={code} style={styles.seatEmptySlot} />;
    const p = riderBySeat.get(code);
    const isTeacherSeat = teacherSeatSet.has(code);
    const isBoarded = p?.status === "BOARDED";
    return (
      <Pressable
        key={code}
        onPress={() => setSelectedSeat(code)}
        style={[
          styles.seat,
          isTeacherSeat && !p && styles.seatTeacher,
          p && !isBoarded && styles.seatReserved,
          isBoarded && styles.seatBoarded,
        ]}
      >
        <Text
          style={[
            styles.seatCode,
            isBoarded && styles.seatCodeLight,
            p && !isBoarded && styles.seatCodeReserved,
          ]}
        >
          {code}
        </Text>
      </Pressable>
    );
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={BRAND_COLOR} />}
    >
      {notice ? (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}

      {loading && !trip ? (
        <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginTop: 40 }} />
      ) : !trip ? (
        <View style={styles.card}>
          <Text style={styles.title}>No active trip</Text>
          <Text style={styles.muted}>Pull down to refresh once a trip is assigned.</Text>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.title}>Bus {trip.bus.busNumber} seat map</Text>
          <View style={styles.legend}>
            <Text style={styles.legendItem}>■ White: Open</Text>
            <Text style={[styles.legendItem, { color: "#4338ca" }]}>■ Violet: Staff seat</Text>
            <Text style={[styles.legendItem, { color: "#b45309" }]}>■ Amber: Assigned</Text>
            <Text style={[styles.legendItem, { color: "#059669" }]}>■ Green: Boarded</Text>
          </View>

          <View style={styles.frontLabel}>
            <Text style={styles.frontText}>FRONT · DRIVER</Text>
          </View>

          <View style={styles.grid}>
            {seatLayout.rows.map((r) => (
              <View key={r.row} style={styles.seatRow}>
                <View style={styles.side}>{r.left.map((c) => renderCell(c.code, c.exists))}</View>
                <View style={styles.aisle}>
                  {r.middle ? renderCell(r.middle.code, r.middle.exists) : null}
                </View>
                <View style={styles.side}>{r.right.map((c) => renderCell(c.code, c.exists))}</View>
              </View>
            ))}
          </View>
        </View>
      )}

      <Modal visible={Boolean(selectedSeat)} transparent animationType="slide" onRequestClose={() => setSelectedSeat(null)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Seat {selectedSeat}</Text>
            {occupant ? (
              <View style={styles.occBox}>
                <Text style={styles.occName}>
                  {occupant.fullName}
                  {occupant.kind === "TEACHER" ? " · Staff" : ""}
                </Text>
                <Text style={styles.muted}>
                  {[occupant.boardingStopName, occupant.status].filter(Boolean).join(" · ")}
                </Text>
                {canMark && occupant.status !== "BOARDED" ? (
                  <Pressable
                    onPress={() => void assignSeat(occupant, selectedSeat!)}
                    style={styles.primaryBtn}
                  >
                    <Text style={styles.primaryText}>Mark boarded</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : canMark ? (
              <ScrollView style={{ maxHeight: 280 }}>
                <Text style={styles.muted}>Pick a rider to seat here and mark boarded:</Text>
                {unseated.length === 0 ? (
                  <Text style={styles.muted}>Everyone on the manifest is already boarded.</Text>
                ) : (
                  unseated.slice(0, 40).map((r) => (
                    <Pressable
                      key={r.reservationId}
                      onPress={() => void assignSeat(r, selectedSeat!)}
                      style={styles.pickRow}
                    >
                      <Text style={styles.pickName}>{r.fullName}</Text>
                      <Text style={styles.pickSub}>{r.boardingStopName}</Text>
                    </Pressable>
                  ))
                )}
              </ScrollView>
            ) : (
              <Text style={styles.muted}>Seat is currently open.</Text>
            )}
            <Pressable onPress={() => setSelectedSeat(null)} style={styles.closeBtn}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  title: { fontSize: 18, fontWeight: "800", color: "#111827" },
  muted: { fontSize: 13, color: "#6b7280" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  legendItem: { fontSize: 11, fontWeight: "700", color: "#374151" },
  frontLabel: {
    alignSelf: "flex-end",
    backgroundColor: "#f3f4f6",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  frontText: { fontSize: 10, fontWeight: "800", color: "#6b7280", letterSpacing: 0.6 },
  grid: { gap: 8, alignItems: "center" },
  seatRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  side: { flexDirection: "row", gap: 6 },
  aisle: { width: 42, alignItems: "center" },
  seatEmptySlot: { width: 42, height: 42 },
  seat: {
    width: 42,
    height: 42,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#d1d5db",
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  seatTeacher: { borderColor: "#a5b4fc", backgroundColor: "#eef2ff" },
  seatReserved: { borderColor: "#f59e0b", backgroundColor: "#fef3c7" },
  seatBoarded: { borderColor: "#059669", backgroundColor: "#059669" },
  seatCode: { fontSize: 11, fontWeight: "800", color: "#111827" },
  seatCodeReserved: { color: "#92400e" },
  seatCodeLight: { color: "#ffffff" },
  noticeBox: { backgroundColor: "#f5f3ff", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#ddd6fe" },
  noticeText: { color: BRAND_COLOR, fontSize: 13, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    gap: 12,
  },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: "#111827" },
  occBox: { gap: 8 },
  occName: { fontSize: 16, fontWeight: "700", color: "#111827" },
  pickRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f3f4f6",
  },
  pickName: { fontSize: 14, fontWeight: "700", color: "#111827" },
  pickSub: { fontSize: 12, color: "#6b7280" },
  primaryBtn: { backgroundColor: BRAND_COLOR, borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  primaryText: { color: "#ffffff", fontWeight: "700", fontSize: 14 },
  closeBtn: { borderWidth: 1, borderColor: "#d1d5db", borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  closeText: { color: "#374151", fontWeight: "700", fontSize: 14 },
});
