/**
 * Transport admin home (web /transport-admin, TransportAdminHubView): today's fleet at a glance, the boarding
 * checks in force, and the daily operations screens. Setup screens live in the Setup tab.
 */
import { router, useIsFocused } from "expo-router";
import { Text, View } from "react-native";
import {
  BookOpen,
  BusFront,
  CalendarCheck,
  Camera,
  CircleHelp,
  Clock,
  Compass,
  CreditCard,
  Fuel,
  GraduationCap,
  Navigation,
  ScanFace,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from "lucide-react-native";
import { Badge, Card, ListRow, Screen, Stat } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useFleetLive, useFleetSettings } from "../api";
import { SectionHead } from "../components/controls";
import { gpsFreshness } from "../lib/format";
import { boardingCheckNames, joinWays } from "../lib/locks";

export function HomeScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const live = useFleetLive(useIsFocused());
  const settings = useFleetSettings();
  const runs = live.data ?? [];
  const running = runs.filter((r) => r.status === "IN_PROGRESS").length;
  const notStarted = runs.filter((r) => r.status === "SCHEDULED" || r.status === "DELAYED").length;
  const busIds = new Set(runs.map((r) => r.bus?.id).filter((b) => b != null));
  const liveGps = new Set(runs.filter((r) => r.bus && r.gps && gpsFreshness(r.gps.ageSeconds) === "live").map((r) => r.bus!.id)).size;
  const checks = boardingCheckNames(settings.data?.validationLocks);
  const icon = (I: typeof BusFront) => <I size={18} color={colors.primary} />;

  return (
    <Screen onRefresh={() => Promise.all([live.refetch(), settings.refetch()])}>
      <View style={{ gap: 4 }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]} accessibilityRole="header">
          Transport admin desk
        </Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Shifts, trips, buses, crew, bookings and fees for your campus.</Text>
      </View>

      <Card>
        <SectionHead title="Today" subtitle={live.isError && !live.data ? "Could not load today's runs." : undefined} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Stat label="Running" value={live.data ? running : "…"} tone="primary" />
          <Stat label="Not started" value={live.data ? notStarted : "…"} />
          <Stat label="GPS live" value={live.data ? `${liveGps}/${busIds.size}` : "…"} tone={liveGps < busIds.size ? "warning" : "success"} />
        </View>
        <ListRow label="Live fleet" hint="Where every bus is now, with its run and riders" icon={icon(Compass)} onPress={() => router.navigate(to("live"))} />
      </Card>

      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <ScanFace size={20} color={colors.primary} />
          <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>Boarding checks</Text>
          {settings.data ? <Badge tone={checks.length ? "green" : "amber"}>{checks.length ? `${checks.length} on` : "None on"}</Badge> : null}
        </View>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
          {settings.data
            ? checks.length
              ? `Students board with ${joinWays(checks)}. The backup QR pass always works when crew scan it.`
              : "No boarding check is on. Crew can still scan the backup QR pass."
            : settings.isError
              ? "Could not load the boarding checks."
              : "Loading…"}{" "}
          Your transport engineer sets these.
        </Text>
      </Card>

      <View style={{ gap: 10 }}>
        <SectionHead title="Daily operations" />
        <ListRow label="Shifts" hint="Departure windows and booking cutoffs" icon={icon(Clock)} onPress={() => router.push(to("shifts"))} />
        <ListRow label="Trips" hint="Runs by date, shift, route and bus, with riders" icon={icon(Navigation)} onPress={() => router.push(to("trips"))} />
        <ListRow label="Bus fleet" hint="Buses, seat layouts and cameras" icon={icon(BusFront)} onPress={() => router.push(to("buses"))} />
        <ListRow label="Bus crew" hint="Regular driver and conductor of each bus" icon={icon(Users)} onPress={() => router.push(to("crew"))} />
        <ListRow label="Teachers on the bus" hint="Each teacher's route, stop and shifts" icon={icon(BookOpen)} onPress={() => router.push(to("teachers"))} />
        <ListRow label="Daily bookings" hint="Seat reservations and cancellations" icon={icon(CalendarCheck)} onPress={() => router.push(to("academics/reservations"))} />
        <ListRow label="Students and passes" hint="Search students, suspend or restore transport" icon={icon(GraduationCap)} onPress={() => router.push(to("academics/students"))} />
        <ListRow label="Student trust" hint="Students with boarding incidents, lowest score first" icon={icon(ShieldCheck)} onPress={() => router.push(to("student-trust"))} />
        <ListRow label="Fees and payments" hint="Payments, zone fees, fares and refunds" icon={icon(CreditCard)} onPress={() => router.push(to("billing"))} />
        <ListRow label="Fuel" hint="Refuels, fuel drops, km/L, prices and cost" icon={icon(Fuel)} onPress={() => router.push(to("fuel"))} />
        <ListRow label="Add fuel bill" hint="Photo of the pump bill, taken next to the bus" icon={icon(Camera)} onPress={() => router.push(to("fuel-bill"))} />
      </View>

      <View style={{ gap: 10 }}>
        <SectionHead title="More" />
        <ListRow label="Setup" hint="Routes, stops, classes, payroll, repairs, hardware, users, reports" icon={icon(SlidersHorizontal)} onPress={() => router.navigate(to("setup"))} />
        <ListRow label="How it works" hint="Step-by-step help for this desk" icon={icon(CircleHelp)} onPress={() => router.push(to("help"))} />
      </View>
    </Screen>
  );
}
