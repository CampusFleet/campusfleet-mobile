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
import { BusFront } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, SectionTitle } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { canMarkAttendanceRole, makeClientEventId } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { enqueueAttendance, readCache, writeCache } from "@/lib/offline-store";
import { buildSeatRows } from "@/lib/seat-map";
import { useTheme } from "@/lib/theme-context";
import type { CrewDutyResponse, DutyPassenger } from "@/lib/types";

export default function CrewSeatsScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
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

    const bg = isBoarded
      ? colors.success
      : p
        ? colors.warningSoft
        : isTeacherSeat
          ? colors.brandSoft
          : colors.subtle;
    const border = isBoarded
      ? colors.success
      : p
        ? colors.warningBorder
        : isTeacherSeat
          ? colors.brandBorder
          : colors.border;
    const fg = isBoarded
      ? "#ffffff"
      : p
        ? colors.warning
        : isTeacherSeat
          ? colors.brandText
          : colors.foreground;

    return (
      <Pressable
        key={code}
        accessibilityRole="button"
        accessibilityLabel={`Seat ${code}${isBoarded ? ", boarded" : p ? ", assigned" : isTeacherSeat ? ", staff seat" : ", open"}`}
        onPress={() => setSelectedSeat(code)}
        style={[styles.seat, { backgroundColor: bg, borderColor: border }]}
      >
        <Text style={[TYPE.labelStrong, { color: fg, fontVariant: ["tabular-nums"] }]}>{code}</Text>
      </Pressable>
    );
  };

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
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      {loading && !trip ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : !trip ? (
        <Card>
          <EmptyState
            icon={<BusFront size={26} color={colors.mutedForeground} />}
            title="No active trip"
            description="Pull down to refresh once a trip is assigned."
          />
        </Card>
      ) : (
        <Card>
          <SectionTitle>Bus {trip.bus.busNumber} seat map</SectionTitle>
          <View style={styles.legend}>
            <Badge tone="neutral">Open</Badge>
            <Badge tone="brand">Staff</Badge>
            <Badge tone="amber">Assigned</Badge>
            <Badge tone="green">Boarded</Badge>
          </View>

          <View style={[styles.frontLabel, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
            <Text style={[TYPE.labelStrong, { color: colors.mutedForeground }]}>Front · Driver</Text>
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
        </Card>
      )}

      <Modal visible={Boolean(selectedSeat)} transparent animationType="slide" onRequestClose={() => setSelectedSeat(null)}>
        <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
          <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[TYPE.pageTitle, { fontSize: 20, color: colors.foreground }]}>Seat {selectedSeat}</Text>
            {occupant ? (
              <View style={{ gap: 8 }}>
                <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>
                  {occupant.fullName}
                  {occupant.kind === "TEACHER" ? " · Staff" : ""}
                </Text>
                <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                  {[occupant.boardingStopName, occupant.status].filter(Boolean).join(" · ")}
                </Text>
                {canMark && occupant.status !== "BOARDED" ? (
                  <Button
                    variant="success"
                    label="Mark boarded"
                    onPress={() => void assignSeat(occupant, selectedSeat!)}
                  />
                ) : null}
              </View>
            ) : canMark ? (
              <ScrollView style={{ maxHeight: 280 }}>
                <Text style={[TYPE.body, { color: colors.mutedForeground, marginBottom: 8 }]}>
                  Pick a rider to seat here and mark boarded:
                </Text>
                {unseated.length === 0 ? (
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                    Everyone on the manifest is already boarded.
                  </Text>
                ) : (
                  unseated.slice(0, 40).map((r) => (
                    <Pressable
                      key={r.reservationId}
                      onPress={() => void assignSeat(r, selectedSeat!)}
                      style={[styles.pickRow, { borderBottomColor: colors.border }]}
                    >
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{r.fullName}</Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{r.boardingStopName}</Text>
                    </Pressable>
                  ))
                )}
              </ScrollView>
            ) : (
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Seat is currently open.</Text>
            )}
            <Button variant="secondary" label="Close" onPress={() => setSelectedSeat(null)} />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  frontLabel: {
    alignSelf: "flex-end",
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  grid: { gap: 8, alignItems: "center" },
  seatRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  side: { flexDirection: "row", gap: 6 },
  aisle: { width: 44, alignItems: "center" },
  seatEmptySlot: { width: 44, height: 44 },
  seat: {
    width: 44,
    height: 44,
    borderRadius: RADII.control,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  backdrop: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: RADII.sheet,
    borderTopRightRadius: RADII.sheet,
    borderTopWidth: 1,
    padding: 20,
    gap: 12,
  },
  pickRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
});
