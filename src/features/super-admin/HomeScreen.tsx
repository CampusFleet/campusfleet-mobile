/**
 * Super admin home (web: /super-admin hub). Modules plus what needs attention: campuses without an
 * administrator (from Accounts) and upcoming inter-campus trips.
 */
import { Text, View } from "react-native";
import { router } from "expo-router";
import { ArrowLeftRight, Building2, CircleHelp, FileText, History, Route, Users } from "lucide-react-native";
import { Alert, Badge, ListRow, Screen, Stat, WithInfo } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useCampuses, useDirectory } from "@/features/admin/api";
import { Muted, StatCell, StatGrid } from "@/features/admin/shared/ui";
import { useTripsWorkspace } from "./api";

export function SuperAdminHomeScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const to = usePortalHref();
  const campuses = useCampuses();
  const directory = useDirectory();
  const trips = useTripsWorkspace();
  const noAdmin = (directory.data?.gaps ?? []).filter((g) => g.role === "admin");
  const upcoming = trips.data?.trips.filter((t) => ["SCHEDULED", "DELAYED", "IN_PROGRESS"].includes(t.status)).length;
  const show = (n: number | undefined, q: { isError: boolean }) => (n !== undefined ? n : q.isError ? "Not loaded" : "…");
  const icon = (I: typeof Users) => <I size={18} color={colors.primary} />;

  return (
    <Screen onRefresh={() => Promise.all([campuses.refetch(), directory.refetch(), trips.refetch()])}>
      <View style={{ gap: SPACING.xs }}>
        <Badge tone="brand">Super Admin</Badge>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>{user?.fullName ? `Hello, ${user.fullName.split(" ")[0]}` : "Super Admin"}</Text>
        <WithInfo label="Super Admin" info={{ text: "Everything else is run by each campus's administrators." }}>
          <Muted>Campuses, inter-campus trips and administrators.</Muted>
        </WithInfo>
      </View>
      {noAdmin.length > 0 ? (
        <Alert tone="warning" title="Campuses without an administrator">
          {noAdmin.map((g) => g.name).join(", ")} has nobody to manage accounts and campus details. Assign an administrator in Accounts or Campuses.
        </Alert>
      ) : null}
      <StatGrid>
        <StatCell>
          <Stat label="Campuses" value={show(campuses.data?.campuses.length, campuses)} />
        </StatCell>
        <StatCell>
          <Stat label="Upcoming trips" value={show(upcoming, trips)} />
        </StatCell>
      </StatGrid>
      <View style={{ gap: SPACING.sm }}>
        <ListRow icon={icon(Building2)} label="Campuses" hint="Add and remove campuses." onPress={() => router.push(to("campuses"))} />
        <ListRow
          icon={icon(ArrowLeftRight)}
          label="Inter-campus trips"
          hint="Schedule occasional campus-to-campus shuttles with automatic route and bus allocation."
          onPress={() => router.push(to("trips"))}
        />
        <ListRow icon={icon(Route)} label="Inter-campus routes" hint="Create and manage shuttle corridors connecting your campuses." onPress={() => router.push(to("routes"))} />
        <ListRow
          icon={icon(Users)}
          label="Accounts"
          hint="Make super admins, administrators and developers, and assign each administrator a campus."
          onPress={() => router.push(to("accounts"))}
        />
        <ListRow
          icon={icon(FileText)}
          label="Terms and Conditions"
          hint="Publish updated terms with a start date. Every user is emailed and must accept or delete their account."
          onPress={() => router.push(to("terms"))}
        />
        <ListRow icon={icon(History)} label="Audit log" hint="See every change, with the name and role of the person who made it." onPress={() => router.push(to("audit"))} />
        <ListRow icon={icon(CircleHelp)} label="How it works" hint="Steps for every super admin task." onPress={() => router.push(to("help"))} />
      </View>
    </Screen>
  );
}
