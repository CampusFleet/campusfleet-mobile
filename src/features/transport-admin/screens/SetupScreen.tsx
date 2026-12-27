/** Setup tab: the transport admin's setup pages (web hub cards and side menus), as one menu. */
import { router } from "expo-router";
import { View } from "react-native";
import {
  ArrowLeftRight,
  BarChart3,
  Banknote,
  BookOpen,
  Building2,
  Cpu,
  FileBarChart,
  History,
  Radio,
  Route,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react-native";
import { ListRow, Screen } from "@/components/ui";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useFleetSettings } from "../api";
import { SectionHead } from "../components/controls";

export function SetupScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const settings = useFleetSettings();
  const rfidOn = settings.data?.validationLocks?.rfid;
  const icon = (I: typeof Route) => <I size={18} color={colors.primary} />;
  const go = (screen: string) => router.push(to(screen));
  return (
    <Screen onRefresh={() => settings.refetch()}>
      <View style={{ gap: 10 }}>
        <SectionHead title="Network" />
        <ListRow label="Routes and stops" hint="Corridors, their stops in order, depots" icon={icon(Route)} onPress={() => go("routes")} />
        <ListRow label="Campus locations" hint="Campuses, gate, parking and depot areas" icon={icon(Building2)} onPress={() => go("routes/locations")} />
        <ListRow label="Bus routes board" hint="Put buses on routes, replace a bus, tell riders" icon={icon(ArrowLeftRight)} onPress={() => go("bus-routes")} />
        <ListRow label="Passenger demand" hint="Buses needed per route from registered riders" icon={icon(BarChart3)} onPress={() => go("demand")} />
      </View>
      <View style={{ gap: 10 }}>
        <SectionHead title="People" />
        <ListRow label="Classes and batches" hint="Sections, advisors, shifts each section may book" icon={icon(BookOpen)} onPress={() => go("classes")} />
        <ListRow label="Staff payroll" hint="Pay, bonuses, payout details and pay runs" icon={icon(Banknote)} onPress={() => go("salary")} />
        <ListRow label="User accounts" hint="Invite users and change roles" icon={icon(Users)} onPress={() => go("system/users")} />
        <ListRow label="Student trust score" hint="Points per incident, Watch and Contact levels, period" icon={icon(ShieldCheck)} onPress={() => go("trust-settings")} />
      </View>
      <View style={{ gap: 10 }}>
        <SectionHead title="Fleet and hardware" />
        <ListRow label="Bus repairs" hint="Defect tickets and workshop work done" icon={icon(Wrench)} onPress={() => go("maintenance")} />
        <ListRow
          label="RFID smart cards"
          hint={rfidOn === false ? "RFID boarding is off; you can still pair cards" : "Pair cards to students, replace lost cards"}
          icon={icon(Radio)}
          onPress={() => go("rfid")}
        />
        <ListRow label="ESP32 terminals and door cameras" hint="Pair readers and devices to buses" icon={icon(Cpu)} onPress={() => go("esp32")} />
      </View>
      <View style={{ gap: 10 }}>
        <SectionHead title="Records" />
        <ListRow label="Reports" hint="Attendance, fleet, fee revenue and repairs as CSV" icon={icon(FileBarChart)} onPress={() => go("system/reports")} />
        <ListRow label="Audit log" hint="Every change, with who made it" icon={icon(History)} onPress={() => go("audit")} />
      </View>
    </Screen>
  );
}
