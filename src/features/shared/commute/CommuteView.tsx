/**
 * Today's ride, shared by the student's My Commute and the teacher's commute (web: components/portal/CommuteHome).
 * Stages: inter-campus away · day off · payment pending · no bus · ride (before / on board / ended / cancelled).
 * The card shows bus number, shift, route, stop and times only: never a trip id or trip code.
 * The date label says Today / Tomorrow / weekday, so a next-day ride is never mistaken for today's.
 */
import type { ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { ArrowLeftRight, BusFront, CalendarOff, LogOut, Navigation, Phone, QrCode, RefreshCw, Settings } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, ListRow } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { formatRideDateLabel, resolveRideStatus, rideTimes, to12h } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { boardingWays, joinWays, type BoardingLocks } from "../guides/boarding";
import type { Ride, RideLive } from "../schemas";
import { useNow } from "../ui";
import { awayText } from "./logic";

export { awayText };

export function CommuteView({
  audience,
  ride,
  live,
  locks,
  dayOff,
  pendingCard,
  onRefresh,
  refreshing,
}: {
  audience: "student" | "teacher";
  ride: Ride;
  live: RideLive | undefined;
  locks?: BoardingLocks | null;
  /** Student class timetable has no transport today ("No bus today"). */
  dayOff?: { off: boolean; dayName: string } | null;
  /** Pay-per-trip ride waiting for payment (student). */
  pendingCard?: ReactNode;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const now = useNow(15_000);
  const teacher = audience === "teacher";
  const away = ride.interCampusNotice;

  const refreshBtn = (label = "Refresh") => (
    <Button variant="secondary" label={label} loading={refreshing} icon={<RefreshCw size={16} color={colors.foreground} />} onPress={onRefresh} />
  );

  if (!ride.hasRide && !pendingCard && away) {
    return (
      <Card>
        <EmptyState
          icon={<ArrowLeftRight size={24} color={colors.mutedForeground} />}
          title="On inter-campus trip"
          description={`${away.title}. ${awayText(away, teacher)}`}
          action={refreshBtn()}
        />
      </Card>
    );
  }

  if (dayOff?.off && !ride.hasRide && !pendingCard) {
    const day = dayOff.dayName.charAt(0) + dayOff.dayName.slice(1).toLowerCase();
    return (
      <Card>
        <EmptyState
          icon={<CalendarOff size={24} color={colors.mutedForeground} />}
          title={`No bus today (${day})`}
          description="Your class timetable has no transport today. Check again tomorrow."
        />
      </Card>
    );
  }

  if (!ride.hasRide && pendingCard) return <>{pendingCard}</>;

  if (!ride.hasRide) {
    return (
      <Card>
        <EmptyState
          icon={<BusFront size={24} color={colors.mutedForeground} />}
          title="No bus assigned yet"
          description={
            teacher
              ? "Choose your route, stop and shifts in Account. Your bus shows here once the boarding chart adds you."
              : "Seats are assigned from the boarding chart before each shift. Your bus shows here once it is ready."
          }
          action={
            <View style={{ gap: SPACING.sm }}>
              {refreshBtn("Check again")}
              <Button
                variant="ghost"
                label={teacher ? "Set my bus" : "Check my pickup stop"}
                icon={<Settings size={16} color={colors.primary} />}
                onPress={() => router.push(to("settings"))}
              />
            </View>
          }
        />
      </Card>
    );
  }

  const status = live ? resolveRideStatus(live.status, ride, ride.reservationStatus ?? null, now) : "SCHEDULED";
  const done = status === "COMPLETED";
  const cancelled = status === "CANCELLED";
  const boarded = Boolean(live?.boarded);
  const isAbsent = done && !boarded && ride.reservationStatus === "ABSENT";
  const gpsLive = Boolean(live?.bus && live.bus.ageSeconds <= 180);
  const myStop = ride.stops.find((s) => s.id === ride.myStopId) || null;
  const times = rideTimes(ride, live?.delayMinutes ?? 0);
  const dateLabel = formatRideDateLabel(ride.tripDate, now);
  const shiftFallback = dateLabel && dateLabel !== "Today" ? "Scheduled bus" : "Today's bus";
  const seatText =
    live?.seat && (boarded || teacher)
      ? `Seat ${live.seat}`
      : boarded
        ? "On board"
        : isAbsent
          ? "Marked absent"
          : done
            ? "Did not check in"
            : teacher
              ? "Being assigned"
              : "Shown after check-in";
  const badge = done ? (
    <Badge>Trip ended</Badge>
  ) : cancelled ? (
    <Badge tone="red">Cancelled</Badge>
  ) : boarded ? (
    <Badge tone="green" dot>On board</Badge>
  ) : gpsLive ? (
    <Badge tone="green" dot>Live</Badge>
  ) : (
    <Badge tone="blue">Scheduled</Badge>
  );
  const ways = locks ? boardingWays(locks) : [];

  return (
    <View style={{ gap: SPACING.lg }}>
      {pendingCard}
      {away ? (
        <Alert tone="info" title={`Inter-campus trip: ${away.title}`}>
          {awayText(away, teacher)}
        </Alert>
      ) : null}
      <Card style={{ gap: SPACING.md }}>
        <View style={styles.head}>
          <View style={styles.flex}>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
              {ride.shiftName || shiftFallback}
              {dateLabel ? ` · ${dateLabel}` : ""}
            </Text>
            <Text style={[styles.busNo, { color: colors.foreground }]} numberOfLines={1} accessibilityRole="header">
              {ride.busNumber ? `Bus ${ride.busNumber}` : "Your bus"}
            </Text>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
              {ride.routeName || "Route not set"}
            </Text>
            {ride.busModel || ride.registrationNo ? (
              <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                {[ride.busModel, ride.registrationNo].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
          </View>
          {badge}
        </View>

        <View style={styles.grid}>
          <TimeBox label="Departs" value={to12h(times.departs)} note={live?.delayMinutes ? `${live.delayMinutes} min late` : undefined} />
          <TimeBox label={times.estimated ? "At your stop (est.)" : "At your stop"} value={to12h(times.atMyStop)} />
        </View>
        <View style={[styles.box, styles.rowBox, { backgroundColor: colors.subtle }]}>
          <View style={styles.flex}>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
              {times.reachLabel}
              {times.estimated ? " (estimated)" : ""}
            </Text>
            <Text style={[TYPE.stat, { color: colors.foreground }]}>{times.reaches ? `About ${to12h(times.reaches)}` : "Not set"}</Text>
          </View>
          {times.rideMinutes != null ? <Text style={[TYPE.bodyStrong, { color: colors.mutedForeground }]}>{times.rideMinutes} min ride</Text> : null}
        </View>
        <View style={[styles.box, { backgroundColor: colors.subtle }]}>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Pickup stop</Text>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground }]} numberOfLines={2}>
            {myStop?.name || "Not set"}
          </Text>
          {ride.myStopLandmark ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Near {ride.myStopLandmark}</Text> : null}
        </View>
        <View style={styles.seatRow}>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Seat</Text>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{seatText}</Text>
        </View>

        {done ? (
          <Alert tone={isAbsent ? "warning" : "info"} title={isAbsent ? "Done for today — missed ride" : "Done for today"}>
            {`${ride.cancelledReturnNote ? `${ride.cancelledReturnNote} ` : isAbsent ? "You were marked absent on this trip. " : "This trip has ended. "}Your next scheduled bus will appear here once tomorrow's chart is ready.`}
          </Alert>
        ) : null}
        {!teacher && !boarded && !done && !cancelled ? (
          <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
            {ways.length ? `When you board, ${joinWays(ways)}.` : "The conductor checks you in when you board."}
          </Text>
        ) : null}
        {cancelled ? (
          <Alert tone="danger" title="This trip was cancelled">
            Contact the transport office if you still need to travel.
          </Alert>
        ) : null}
        {!teacher && !done && !cancelled ? (
          <Button size="lg" label="How to board" icon={<QrCode size={20} color={colors.primaryForeground} />} onPress={() => router.push(to("qr"))} />
        ) : null}
      </Card>

      {!done || ride.conductor?.phone ? (
        <View style={{ gap: SPACING.sm }}>
          {!teacher && !done && !cancelled ? (
            <ListRow label="Live bus map" icon={<Navigation size={18} color={colors.primary} />} onPress={() => router.push(to("radar"))} />
          ) : null}
          {ride.conductor?.phone ? (
            <ListRow
              label={`Call conductor${ride.conductor.name ? ` (${ride.conductor.name})` : ""}`}
              icon={<Phone size={18} color={colors.success} />}
              onPress={() => void Linking.openURL(`tel:${ride.conductor!.phone}`)}
            />
          ) : !done && !cancelled ? (
            <View style={[styles.dashed, { borderColor: colors.border }]}>
              <Phone size={18} color={colors.mutedForeground} />
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Conductor not assigned yet</Text>
            </View>
          ) : null}
          {!teacher && !done && !cancelled ? (
            <ListRow
              label="Need to leave early?"
              hint="Ask your teacher for an earlier bus home"
              icon={<LogOut size={18} color={colors.warning} />}
              onPress={() => router.push(to("leave-early"))}
            />
          ) : null}
        </View>
      ) : null}
      {refreshBtn()}
    </View>
  );
}

function TimeBox({ label, value, note }: { label: string; value: string | null; note?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.box, styles.flex, { backgroundColor: colors.subtle }]} accessible accessibilityLabel={`${label}: ${value ?? "Not set"}${note ? `, ${note}` : ""}`}>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{label}</Text>
      <Text style={[TYPE.stat, { color: colors.foreground }]} numberOfLines={1}>
        {value ?? "Not set"}
      </Text>
      {note ? <Text style={[TYPE.labelStrong, { color: colors.warning }]}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: SPACING.md },
  busNo: { fontSize: 36, fontWeight: "900", lineHeight: 42, fontVariant: ["tabular-nums"] },
  grid: { flexDirection: "row", gap: SPACING.md },
  box: { borderRadius: RADII.control, padding: SPACING.md, gap: 2 },
  rowBox: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
  seatRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4 },
  dashed: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: SPACING.md, paddingHorizontal: SPACING.lg, borderRadius: RADII.card, borderWidth: 1, borderStyle: "dashed" },
});
