/**
 * /conductor: today's run at a glance, then the tools (platform src/app/conductor/page.tsx). The run comes from the
 * transport manager's assignment; "Scan a pass" sits in thumb reach with the pass colour of this second.
 */
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { AlertTriangle, BellRing, CircleHelp, CreditCard, FileText, LayoutGrid, Lock, Map as MapIcon, QrCode, ShieldCheck } from "lucide-react-native";
import { CallAlertPermissionCard } from "@/components/CallAlertPermissionCard";
import { Badge, Button, Card, ListRow, QueryState, Screen } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { NoTrip, PastStopAlerts, StatGrid, TodayRuns } from "@/features/crew/components/CrewCards";
import { RollCallCard } from "@/features/crew/components/RollCallCard";
import { OfflineMapPrompt } from "@/features/shared/OfflineMapCard";
import { busLabel, tripPhase, tripSubtitle } from "@/features/crew/derive";
import { OutboxBanner } from "./components/OutboxBanner";
import { BUS_CARD_CHECK_BODY, BUS_CARD_CHECK_TITLE, LIVE_QR_TITLE, SCAN_BUTTON_LABEL } from "./guide";
import { PASS_TEXT, usePassColour } from "./usePassColour";
import { useConductor } from "./useConductor";

export function HubScreen() {
  const { duty } = useConductor();
  const { colors } = useTheme();
  const router = useRouter();
  const to = usePortalHref();
  return (
    <Screen onRefresh={() => duty.refetch()}>
      <OfflineMapPrompt />
      <QueryState query={duty}>
        {(d) =>
          d.trip ? (
            <Hub />
          ) : (
            <>
              <NoTrip duty={d} role="conductor" />
              <ListRow label="How it works" hint="Read this before your first run" icon={<CircleHelp size={18} color={colors.primary} />} onPress={() => router.push(to("help"))} />
            </>
          )
        }
      </QueryState>
    </Screen>
  );
}

function Hub() {
  const { duty, counts } = useConductor();
  const { colors } = useTheme();
  const router = useRouter();
  const to = usePortalHref();
  const passColour = usePassColour();
  const d = duty.data!;
  const trip = d.trip!;
  const phase = tripPhase(trip);
  const capacity = trip.bus.capacity || 0;
  const pct = capacity ? Math.min(100, Math.round((counts.boarded / capacity) * 100)) : null;
  const status =
    phase === "RUNNING" ? <Badge tone="green" dot>On the road</Badge> : phase === "COMPLETED" ? <Badge>Completed</Badge> : <Badge tone="amber">Not started</Badge>;
  const icon = (I: typeof FileText) => <I size={18} color={colors.primary} />;

  return (
    <>
      <View style={{ gap: SPACING.xs }}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[TYPE.pageTitle, { color: colors.foreground, flex: 1 }]}>{busLabel(trip)}</Text>
          {status}
          {trip.manifestLocked ? <Badge tone="amber" icon={<Lock size={12} color={colors.warning} />}>Chart final</Badge> : null}
        </View>
        {tripSubtitle(trip) ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{tripSubtitle(trip)}</Text> : null}
        {trip.driverName ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{`Driver: ${trip.driverName}`}</Text> : null}
      </View>

      <TodayRuns trips={d.trips} currentId={trip.id} />

      <StatGrid
        items={[
          { label: "On chart", value: counts.onChart },
          { label: pct != null ? `Boarded · ${pct}% of seats` : "Boarded", value: counts.boarded, tone: "success" },
          { label: "Not boarded", value: counts.outside },
          { label: "No seat yet", value: counts.unseated },
        ]}
      />

      <OutboxBanner />
      <CallAlertPermissionCard />
      {phase !== "COMPLETED" ? <RollCallCard tripId={trip.id} /> : null}
      <PastStopAlerts alerts={d.pastStopAlerts} />

      <View style={{ gap: SPACING.sm }} accessibilityLabel="Conductor tools">
        <ListRow
          label="Passenger manifest"
          hint="Today's boarding chart with photos, stops and status."
          icon={icon(FileText)}
          right={d.departureAlert ? <Badge tone="red" icon={<BellRing size={12} color={colors.danger} />}>Alarm on</Badge> : undefined}
          onPress={() => router.push(to("manifest"))}
        />
        <ListRow label="Live seat map" hint="Seats taken, free, and students still waiting for a seat." icon={icon(LayoutGrid)} onPress={() => router.push(to("seat-map"))} />
        <ListRow
          label="Wait requests"
          hint="Late students asking the bus to wait. SOS to the office."
          icon={icon(AlertTriangle)}
          right={d.pendingHaltRequests > 0 ? <Badge tone="amber" dot>{`${d.pendingHaltRequests} waiting`}</Badge> : undefined}
          onPress={() => router.push(to("late-requests"))}
        />
        <ListRow label="Attendance audit" hint="Every boarding record for this trip." icon={icon(ShieldCheck)} onPress={() => router.push(to("audit"))} />
        <ListRow label={LIVE_QR_TITLE} hint="Students of your bus scan it if GPS or Face ID does not work." icon={icon(QrCode)} onPress={() => router.push(to("bus-qr"))} />
        <ListRow label="Live map" hint="The bus, the route and riders per stop." icon={icon(MapIcon)} onPress={() => router.push(to("map"))} />
        <ListRow label="How it works" icon={icon(CircleHelp)} onPress={() => router.push(to("help"))} />
      </View>

      <View style={{ gap: SPACING.xs }}>
        <Button
          size="lg"
          block
          label={passColour ? undefined : SCAN_BUTTON_LABEL}
          accessibilityLabel={SCAN_BUTTON_LABEL}
          icon={<QrCode size={20} color={passColour ? PASS_TEXT : colors.primaryForeground} />}
          onPress={() => router.push(to("scanner"))}
          style={passColour ? { backgroundColor: passColour, borderColor: passColour } : undefined}
        >
          {passColour ? <Text style={[styles.scanText, { color: PASS_TEXT }]}>{SCAN_BUTTON_LABEL}</Text> : undefined}
        </Button>
        <ColourCheckNote colour={passColour} />
      </View>
      <BusCardCheck />
    </>
  );
}

/** Layer 6 (no phone): compare students' bus pass cards side by side. Always on. */
function BusCardCheck() {
  const { colors } = useTheme();
  return (
    <Card>
      <View style={styles.titleRow}>
        <CreditCard size={18} color={colors.primary} />
        <Text accessibilityRole="header" style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{BUS_CARD_CHECK_TITLE}</Text>
      </View>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{BUS_CARD_CHECK_BODY}</Text>
    </Card>
  );
}
export function ColourCheckNote({ colour }: { colour: string | null }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityLiveRegion="polite" style={[TYPE.label, { color: colors.mutedForeground, textAlign: "center" }]}>
      {colour ? "The student's pass colour must match this colour." : "Colour check off (no connection)."}
    </Text>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, flexWrap: "wrap" },
  scanText: { fontSize: 16, fontWeight: "600" },
});
