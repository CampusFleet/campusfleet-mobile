/**
 * Admin home (web: /admin, the hub of modules). Adds live counts from the same APIs the module screens use,
 * so the administrator sees what needs attention before opening a module.
 */
import { Text, View } from "react-native";
import { router } from "expo-router";
import { Banknote, CircleHelp, History, Layers, Users, Wrench } from "lucide-react-native";
import { Alert, Badge, ListRow, Screen, Stat } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useDirectory, useMaintenance, usePayroll } from "./api";
import { Muted, StatCell, StatGrid } from "./shared/ui";

export function AdminHomeScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const to = usePortalHref();
  const directory = useDirectory();
  const maintenance = useMaintenance();
  const payroll = usePayroll();

  const campus = directory.data?.actorCampus ?? null;
  const gaps = directory.data?.gaps ?? [];
  const open = maintenance.data?.requests.filter((r) => r.status === "OPEN").length;
  const inWorkshop = maintenance.data?.requests.filter((r) => r.status === "IN_PROGRESS").length;
  const staff = payroll.data?.staffList;
  const missingPayout = staff?.filter((s) => !s.isPayoutConfigured).length;
  /** Count once loaded; "…" while loading; "Not loaded" when the request failed (never a made-up number). */
  const show = (n: number | undefined, q: { isError: boolean }) => (n !== undefined ? n : q.isError ? "Not loaded" : "…");
  const icon = (I: typeof Users) => <I size={18} color={colors.primary} />;

  return (
    <Screen onRefresh={() => Promise.all([directory.refetch(), maintenance.refetch(), payroll.refetch()])}>
      <View style={{ gap: SPACING.xs }}>
        <Badge tone="brand">Administrator</Badge>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>{user?.fullName ? `Hello, ${user.fullName.split(" ")[0]}` : "Admin"}</Text>
        <Muted>{campus ? `${campus.name} · Choose what you want to manage.` : "Choose what you want to manage."}</Muted>
      </View>

      {directory.data && !campus ? (
        <Alert tone="warning" title="No campus assigned yet">
          Ask a super admin to assign your campus before adding users or changing roles.
        </Alert>
      ) : null}
      {gaps.length > 0 ? (
        <Alert tone="warning" title="Roles missing on your campus">
          {gaps.map((g) => `${g.name}: no ${g.role === "transport_admin" ? "transport admin" : "transport engineer"}`).join(". ")}. Give someone the role in Accounts and roles.
        </Alert>
      ) : null}

      <StatGrid>
        <StatCell>
          <Stat label="People" value={show(directory.data?.users.length, directory)} />
        </StatCell>
        <StatCell>
          <Stat label="Open repairs" value={show(open, maintenance)} tone={open ? "warning" : "default"} />
        </StatCell>
        <StatCell>
          <Stat label="In workshop" value={show(inWorkshop, maintenance)} />
        </StatCell>
        <StatCell>
          <Stat label="Payout details missing" value={show(missingPayout, payroll)} tone={missingPayout ? "warning" : "default"} />
        </StatCell>
      </StatGrid>

      <View style={{ gap: SPACING.sm }}>
        <ListRow
          icon={icon(Banknote)}
          label="Staff payroll"
          hint="Set pay, bonuses and bank or UPI details, and schedule salary payouts."
          onPress={() => router.push(to("salary"))}
        />
        <ListRow
          icon={icon(Wrench)}
          label="Maintenance"
          hint={open !== undefined ? `${open} open · ${inWorkshop} in workshop. Review repair requests and track their status.` : "Review repair requests and track their status."}
          onPress={() => router.push(to("maintenance"))}
        />
        <ListRow
          icon={icon(Users)}
          label="Accounts and roles"
          hint="Add staff, change roles and remove accounts. Everyone you manage uses your campus."
          onPress={() => router.push(to("users"))}
        />
        <ListRow icon={icon(Layers)} label="Zones" hint="Set fee zones, pass prices and boarding stops for your campus." onPress={() => router.push(to("zones"))} />
        <ListRow icon={icon(History)} label="Audit log" hint="See every change, with the name and role of the person who made it." onPress={() => router.push(to("audit"))} />
        <ListRow icon={icon(CircleHelp)} label="How it works" hint="Steps for every admin task." onPress={() => router.push(to("help"))} />
      </View>
    </Screen>
  );
}
