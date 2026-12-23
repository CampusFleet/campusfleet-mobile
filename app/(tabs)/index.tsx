import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import {
  AlertTriangle,
  BusFront,
  ChevronRight,
  Clock,
  LogOut,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  QrCode,
  ShieldAlert,
  Wallet,
} from "lucide-react-native";
import { CallAlertPermissionCard } from "@/components/CallAlertPermissionCard";
import { CrewDutyView } from "@/components/CrewDutyView";
import { InterCampusRsvpCard } from "@/components/InterCampusRsvpCard";
import { OfflineBanner } from "@/components/OfflineBanner";
import { RollCallCard } from "@/components/RollCallCard";
import { TeacherHomeView } from "@/components/TeacherHomeView";
import { Alert, Badge, Button, Card, EmptyState, SectionTitle } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import DeveloperErrorsScreen from "@/app/developer-errors";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import {
  describeBoardingMethods,
  formatRideDateLabel,
  formatRoleLabel,
  formatRupees,
  isCrewOrManageRole,
  isTeacherRole,
  rideTimes,
  to12h,
} from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { readCache, writeCache } from "@/lib/offline-store";
import { isLikelyOfflineError } from "@/lib/sync";
import { useTheme } from "@/lib/theme-context";
import type { BoardingSettings, PublicRide, PublicRsvpInvite, StudentRollCallView } from "@/lib/types";

export default function HomeScreen() {
  const { user } = useAuth();
  if (!user) return null;
  if (isCrewOrManageRole(user.role)) {
    return <CrewDutyView user={user} />;
  }
  if (isTeacherRole(user.role)) {
    return <TeacherHomeView userId={user.id} />;
  }
  if (user.role === "developer") {
    return <DeveloperErrorsScreen />;
  }
  if (user.role === "super_admin" || user.role === "transport_engineer") {
    return <OpsRoleHomeView fullName={user.fullName} role={user.role} />;
  }
  return <StudentHomeView userId={user.id} />;
}

function OpsRoleHomeView({ fullName, role }: { fullName: string; role: string }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const isSuperAdmin = role === "super_admin";

  const rows = isSuperAdmin
    ? [
        { label: "Campuses", sub: "Add, edit, map pin, and manage campus geofences", icon: MapPin, route: "/super-admin-campuses" as const },
        { label: "Inter-campus trips", sub: "Schedule shuttles and send RSVP invites", icon: BusFront, route: "/super-admin-trips" as const },
        { label: "Accounts & roles", sub: "Promote admins and assign campuses", icon: ShieldAlert, route: "/admin-users" as const },
        { label: "Alerts & notifications", sub: "System updates and dispatch alerts", icon: AlertTriangle, route: "/(tabs)/notifications" as const },
        { label: "Staff chat", sub: "Coordinate with campus admins and transport desks", icon: MessageSquare, route: "/(tabs)/chat" as const },
      ]
    : [
        { label: "Hardware & transit locks", sub: "Boarding locks, data sources, ESP32, and RFID cards", icon: ShieldAlert, route: "/engineer-hardware" as const },
        { label: "Alerts & notifications", sub: "Hardware, camera, and RFID reader status updates", icon: AlertTriangle, route: "/(tabs)/notifications" as const },
        { label: "Team chat", sub: "Coordinate with transport admins and crew", icon: MessageSquare, route: "/(tabs)/chat" as const },
      ];

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
    >
      <Card>
        <Badge tone="brand">{formatRoleLabel(role)}</Badge>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>Welcome, {fullName}</Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
          {isSuperAdmin
            ? "Manage campuses, inter-campus trips, admin accounts, and alerts directly from your phone."
            : "Configure boarding locks, location data sources, ESP32 readers, and RFID smart cards directly from your phone."}
        </Text>
      </Card>

      <CallAlertPermissionCard />

      <Card style={{ gap: 6 }}>
        <SectionTitle>Quick access</SectionTitle>
        {rows.map((row) => (
          <Pressable
            key={row.label}
            onPress={() => router.push(row.route)}
            style={({ pressed }) => [
              styles.opsRow,
              { borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card },
            ]}
          >
            <View style={[styles.opsIcon, { backgroundColor: colors.brandSoft }]}>
              <row.icon size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{row.label}</Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{row.sub}</Text>
            </View>
            <ChevronRight size={18} color={colors.mutedForeground} />
          </Pressable>
        ))}
      </Card>
    </ScrollView>
  );
}

function StudentHomeView({ userId }: { userId: string }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { isTablet, contentMaxWidth } = useResponsiveLayout();
  const [ride, setRide] = useState<PublicRide | null>(null);
  const [settings, setSettings] = useState<BoardingSettings | null>(null);
  const [rollCall, setRollCall] = useState<StudentRollCallView | null>(null);
  const [invites, setInvites] = useState<PublicRsvpInvite[]>([]);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hydrate = useCallback(async () => {
    const [cachedRide, cachedSettings] = await Promise.all([
      readCache<PublicRide>(userId, "ride"),
      readCache<BoardingSettings>(userId, "boarding-settings"),
    ]);
    if (cachedRide) {
      setRide(cachedRide.data);
      setSavedAt(cachedRide.savedAt);
    }
    if (cachedSettings) setSettings(cachedSettings.data);
  }, [userId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rideRes, settingsRes, rollRes, rsvpRes] = await Promise.all([
        apiFetch("/api/students/ride"),
        apiFetch("/api/fleet/settings").catch(() => null),
        apiFetch("/api/students/roll-call/active").catch(() => null),
        apiFetch("/api/inter-campus/rsvp/mine").catch(() => null),
      ]);
      const data = await rideRes.json().catch(() => ({}));
      if (!rideRes.ok || !data.success) {
        throw new Error(data.error || "Could not load your ride.");
      }
      const nextRide = data.ride as PublicRide;
      setRide(nextRide);
      setOffline(false);
      setSavedAt(await writeCache(userId, "ride", nextRide));

      if (settingsRes?.ok) {
        const sData = await settingsRes.json().catch(() => ({}));
        if (sData?.settings?.validationLocks) {
          const nextSettings: BoardingSettings = {
            validationLocks: sData.settings.validationLocks,
            attendanceMode: sData.settings.attendanceMode,
          };
          setSettings(nextSettings);
          await writeCache(userId, "boarding-settings", nextSettings);
        }
      }

      if (rollRes?.ok) {
        const rcData = await rollRes.json().catch(() => ({}));
        setRollCall(rcData?.success && rcData.active ? (rcData.active as StudentRollCallView) : null);
      }

      if (rsvpRes?.ok) {
        const rvData = await rsvpRes.json().catch(() => ({}));
        setInvites(rvData?.success && Array.isArray(rvData.invites) ? (rvData.invites as PublicRsvpInvite[]) : []);
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) setOffline(true);
      else setError(err instanceof Error ? err.message : "Could not load your ride.");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void hydrate().then(() => load());
  }, [hydrate, load]);

  const myStop = ride?.stops.find((s) => s.id === ride.myStopId) ?? null;
  const boardingMethods = describeBoardingMethods(settings?.validationLocks);
  const dateLabel = formatRideDateLabel(ride?.tripDate);
  const times = ride ? rideTimes(ride) : null;
  const away = ride?.interCampusNotice;

  const awayBody = away
    ? [
        away.originCampusName && away.destinationCampusName
          ? `${away.originCampusName} → ${away.destinationCampusName}.`
          : null,
        away.pausedScopes?.includes("FULL_DAY")
          ? "Your regular daily bus is paused today."
          : away.pausedScopes?.includes("HOME_TO_CAMPUS") && away.pausedScopes?.includes("CAMPUS_TO_HOME")
            ? "Your morning and evening buses are paused today."
            : away.pausedScopes?.includes("HOME_TO_CAMPUS")
              ? "Your morning pickup is paused today."
              : away.pausedScopes?.includes("CAMPUS_TO_HOME")
                ? "Your evening bus home is paused today."
                : null,
        away.returnDate
          ? `Returning ${formatRideDateLabel(away.returnDate) || away.returnDate}${away.returnDepartureTime ? ` at ${to12h(away.returnDepartureTime)}` : ""}.`
          : null,
      ]
        .filter(Boolean)
        .join(" ")
    : "";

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
      <OfflineBanner offline={offline} savedAt={savedAt} onSync={() => void load()} syncing={loading} />

      {error ? <Alert tone="danger">{error}</Alert> : null}

      <CallAlertPermissionCard />

      {rollCall ? <RollCallCard active={rollCall} onUpdated={() => void load()} /> : null}

      {invites.map((inv, idx) => (
        <InterCampusRsvpCard key={inv.groupRef || `${inv.title}-${idx}`} invite={inv} onUpdated={() => void load()} />
      ))}

      {away ? (
        <Alert tone="info" title={`Inter-campus trip: ${away.title}`}>
          {awayBody || "Your regular daily commute is paused today."}
        </Alert>
      ) : null}

      {ride?.paymentPending ? (
        <Card style={{ borderColor: colors.warningBorder }}>
          <View style={styles.pendingHeader}>
            <View style={{ flex: 1, gap: 2 }}>
              <SectionTitle>Pay to get your bus details</SectionTitle>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                {[
                  formatRideDateLabel(ride.paymentPending.date) || ride.paymentPending.date,
                  ride.paymentPending.shiftName || "Your ride",
                  to12h(ride.paymentPending.departureTime),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </View>
            <Badge tone="amber" dot icon={<Clock size={12} color={colors.warning} />}>
              Pending
            </Badge>
          </View>
          <View style={styles.pendingRow}>
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Fare due</Text>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground, fontVariant: ["tabular-nums"] }]}>
              {formatRupees(ride.paymentPending.shortPaise)}
            </Text>
          </View>
          <Button
            variant="primary"
            label="Open Pass & wallet"
            icon={<Wallet size={17} color={colors.primaryForeground} />}
            onPress={() => router.push("/wallet")}
          />
        </Card>
      ) : null}

      {ride?.cancelledReturnNote ? (
        <Alert tone="warning">{ride.cancelledReturnNote}</Alert>
      ) : null}

      {loading && !ride ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : ride?.hasRide ? (
        <View style={[styles.responsiveGrid, isTablet && styles.responsiveGridWide]}>
          <Card style={isTablet ? styles.primaryPane : undefined}>
            <View style={styles.badgeRow}>
              <Badge tone="brand">
                {[ride.shiftName, dateLabel].filter(Boolean).join(" · ") || "Next ride"}
              </Badge>
              {ride.reservationStatus === "BOARDED" ? (
                <Badge tone="green" dot>On board</Badge>
              ) : null}
            </View>

            <View>
              <Text style={[TYPE.busHero, { color: colors.foreground }]}>
                {ride.busNumber ? `Bus ${ride.busNumber}` : "Bus not assigned yet"}
              </Text>
              <Text style={[TYPE.bodyStrong, { color: colors.mutedForeground, marginTop: 2 }]}>
                {ride.routeName || "Route not set"}
              </Text>
              {ride.registrationNo ? (
                <Text style={[TYPE.label, { color: colors.mutedForeground, marginTop: 2 }]}>
                  {[ride.busModel, ride.registrationNo].filter(Boolean).join(" · ")}
                </Text>
              ) : null}
            </View>

            <View style={styles.metricsRow}>
              <View style={[styles.metricBox, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Departs</Text>
                <Text style={[TYPE.sectionTitle, { color: colors.foreground, fontVariant: ["tabular-nums"] }]}>
                  {to12h(times?.departs) || "Not set"}
                </Text>
              </View>
              <View style={[styles.metricBox, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>At your stop</Text>
                <Text style={[TYPE.sectionTitle, { color: colors.foreground, fontVariant: ["tabular-nums"] }]}>
                  {to12h(times?.atMyStop) || "Not set"}
                </Text>
              </View>
            </View>

            {times?.reaches ? (
              <View style={[styles.infoBox, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{times.reachLabel}</Text>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground, fontVariant: ["tabular-nums"] }]}>
                  {to12h(times.reaches)}
                  {times.rideMinutes ? ` · ~${times.rideMinutes} min ride` : ""}
                </Text>
              </View>
            ) : null}

            <View style={[styles.infoBox, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
              <View style={styles.infoTitleRow}>
                <MapPin size={15} color={colors.primary} />
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Pickup stop</Text>
              </View>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{myStop?.name || "Not set"}</Text>
              {ride.myStopLandmark ? (
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{ride.myStopLandmark}</Text>
              ) : null}
            </View>

            {ride.conductor?.name ? (
              <View style={[styles.conductorBox, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Conductor</Text>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                    {ride.conductor.name}
                  </Text>
                </View>
                {ride.conductor.phone ? (
                  <Button
                    variant="secondary"
                    label="Call"
                    icon={<Phone size={16} color={colors.success} />}
                    onPress={() => void Linking.openURL(`tel:${ride.conductor!.phone}`)}
                  />
                ) : null}
              </View>
            ) : null}

            <Button
              variant="primary"
              size="lg"
              block
              label="Open boarding pass"
              icon={<QrCode size={18} color={colors.primaryForeground} />}
              onPress={() => router.push("/(tabs)/pass")}
            />

            <View style={styles.quickRow}>
              <Button
                variant="secondary"
                label="Live map"
                icon={<Navigation size={16} color={colors.primary} />}
                onPress={() => router.push("/(tabs)/radar")}
                style={styles.quickFlex}
              />
              <Button
                variant="secondary"
                label="Leave early"
                icon={<LogOut size={16} color={colors.foreground} />}
                onPress={() => router.push("/leave-early")}
                style={styles.quickFlex}
              />
              <Button
                variant="secondary"
                label="Wallet"
                icon={<Wallet size={16} color={colors.foreground} />}
                onPress={() => router.push("/wallet")}
                style={styles.quickFlex}
              />
            </View>
          </Card>

          {boardingMethods.length > 0 || ride.stops.length > 0 ? (
            <View style={[styles.sideStack, isTablet && styles.sidePane]}>
              {boardingMethods.length > 0 ? (
                <Card>
                  <View style={styles.infoTitleRow}>
                    <ShieldAlert size={16} color={colors.primary} />
                    <SectionTitle>How to board</SectionTitle>
                  </View>
                  {boardingMethods.map((m) => (
                    <Text key={m} style={[TYPE.body, { color: colors.mutedForeground }]}>
                      • {m}
                    </Text>
                  ))}
                </Card>
              ) : null}

              {ride.stops.length > 0 ? (
                <Card>
                  <SectionTitle>Stops on your route</SectionTitle>
                  <View style={styles.stopList}>
                    {ride.stops.map((stop, idx) => {
                      const isMine = stop.id === ride.myStopId;
                      return (
                        <View
                          key={stop.id}
                          style={[
                            styles.routeStopRow,
                            isMine && { backgroundColor: colors.brandSoft },
                          ]}
                        >
                          <Text style={[TYPE.labelStrong, styles.stopIdx, { color: isMine ? colors.primary : colors.mutedForeground }]}>
                            {stop.order ?? idx + 1}
                          </Text>
                          <Text
                            style={[
                              TYPE.body,
                              {
                                flex: 1,
                                color: stop.skipped ? colors.mutedForeground : isMine ? colors.brandText : colors.foreground,
                                fontWeight: isMine ? "600" : "400",
                                textDecorationLine: stop.skipped ? "line-through" : "none",
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {stop.name}
                            {isMine ? " (You)" : ""}
                          </Text>
                          <Text style={[TYPE.labelStrong, { color: colors.foreground, fontVariant: ["tabular-nums"] }]}>
                            {to12h(stop.plannedTime) || "—"}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </Card>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : (
        <Card>
          <EmptyState
            icon={<BusFront size={26} color={colors.mutedForeground} />}
            title="No ride scheduled right now"
            description="Pull down to refresh once your next shift is published."
            action={
              <View style={styles.emptyActions}>
                <Button variant="primary" label="Onboarding & Face ID" onPress={() => router.push("/onboarding")} />
                <Button variant="secondary" label="Open pass" onPress={() => router.push("/(tabs)/pass")} />
                <Button variant="secondary" label="Wallet" onPress={() => router.push("/wallet")} />
              </View>
            }
          />
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  responsiveGrid: { gap: 12 },
  responsiveGridWide: { flexDirection: "row", alignItems: "flex-start" },
  primaryPane: { flex: 1 },
  sideStack: { gap: 12 },
  sidePane: { flex: 1 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  metricsRow: { flexDirection: "row", gap: 10 },
  metricBox: {
    flex: 1,
    minWidth: 0,
    borderRadius: RADII.control,
    padding: 12,
    borderWidth: 1,
    gap: 2,
  },
  infoBox: {
    borderRadius: RADII.control,
    padding: 12,
    borderWidth: 1,
    gap: 2,
  },
  infoTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  conductorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: RADII.control,
    padding: 12,
    borderWidth: 1,
  },
  quickRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  quickFlex: { flex: 1, minWidth: 100, paddingHorizontal: 10 },
  pendingHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  pendingRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  stopList: { gap: 4 },
  routeStopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 38,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  stopIdx: { width: 22, fontVariant: ["tabular-nums"] },
  emptyActions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
  opsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    padding: 12,
    borderRadius: RADII.control,
    borderWidth: 1,
  },
  opsIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
});
