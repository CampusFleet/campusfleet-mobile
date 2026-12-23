/** Student Account (web /portal/settings): shared AccountScreen + profile, home stop, Face ID, seat and shift preferences. */
import { View } from "react-native";
import { router } from "expo-router";
import { CreditCard, ListChecks, UserRound, Wallet } from "lucide-react-native";
import { ListRow } from "@/components/ui";
import { SPACING } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { AccountScreen } from "@/features/shared/AccountScreen";
import { usePlan, useStudentMe } from "./api";
import { FaceIdPrivacyCard, HomeStopCard, SeatPrefsCard, ShiftPrefsCard, StudentProfileCard } from "./SettingsSections";

export function StudentAccountScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const me = useStudentMe();
  const plan = usePlan();
  const canRide = Boolean(plan.data?.hasAccess);
  return (
    <AccountScreen
      photoUrl={me.data?.photoUrl}
      photoNote={
        me.data?.photoLocked
          ? "This is your pass photo. It is locked once your pass is paid; the transport office can change it."
          : "This is your pass photo. Retake it in Your details."
      }
      onRefresh={() => Promise.all([me.refetch(), plan.refetch()])}
      exportExtra={async () => ({ studentProfile: me.data ?? null, plan: plan.data ?? null })}
    >
      <View style={{ gap: SPACING.sm }}>
        {!canRide ? (
          <ListRow label="Your details" hint="Home, pickup stop and pass photo" icon={<UserRound size={18} color={colors.primary} />} onPress={() => router.push(to("onboarding"))} />
        ) : null}
        <ListRow label="Plan" hint="Semester pass or pay per trip" icon={<ListChecks size={18} color={colors.primary} />} onPress={() => router.push(to("plan"))} />
        {canRide ? <ListRow label="Pass & fees" hint="Semester pass, fees and receipts" icon={<CreditCard size={18} color={colors.primary} />} onPress={() => router.push(to("payments"))} /> : null}
        {plan.data?.perTripEnabled ? <ListRow label="Wallet" hint="Money for pay-per-trip rides" icon={<Wallet size={18} color={colors.primary} />} onPress={() => router.push(to("wallet"))} /> : null}
      </View>
      <StudentProfileCard />
      {me.data ? <HomeStopCard /> : null}
      <FaceIdPrivacyCard />
      {canRide ? <SeatPrefsCard /> : null}
      {canRide ? <ShiftPrefsCard /> : null}
    </AccountScreen>
  );
}
