/**
 * Student "My Commute" (web /portal). Students who cannot ride yet see the next setup step (details or plan),
 * same rule as the web's studentLandingPath. Otherwise: invitations, "need the bus home?", roll call, "Link your RFID
 * card" (only when RFID is live on the student's bus and they have no card), alert
 * permissions, today's ride (shared CommuteView), quick links, crew contact and SOS.
 * The ride is cached: the last known bus shows offline with "Last updated".
 */
import { useState } from "react";
import { View } from "react-native";
import { Stack, router } from "expo-router";
import { CreditCard, ListChecks, PhoneCall, ShieldAlert, UserRound, Wallet } from "lucide-react-native";
import { Alert, Button, Card, EmptyState, ListRow, QueryState, Screen, Skeleton } from "@/components/ui";
import { CallAlertPermissionCard } from "@/components/CallAlertPermissionCard";
import { SPACING } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { AlertsBell } from "@/features/shared/AlertsBell";
import { InterCampusInvites } from "@/features/shared/InterCampusInvites";
import { useBoardingPolicy } from "@/features/shared/api";
import { CommuteView } from "@/features/shared/commute/CommuteView";
import { useRide, useRideLive } from "@/features/shared/commute/api";
import { usePlan, useShiftPrefs } from "./api";
import { usePayments } from "./payments";
import { CrewSheet, OutgoingSeatCard, SosSheet } from "./components/HomeExtras";
import { PendingRideCard } from "./components/PendingRideCard";
import { RfidLinkCard } from "./components/RfidLinkCard";
import { RollCallCard } from "./components/RollCallCard";

const DAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
const istDayName = () => DAYS[new Date(Date.now() + 5.5 * 3600_000).getUTCDay()];

export function StudentHomeScreen() {
  const plan = usePlan();
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <AlertsBell audience="commuter" /> }} />
      {plan.data && !plan.data.hasAccess ? <SetupNeeded profileDone={plan.data.profileDone} onRefresh={() => plan.refetch()} /> : <Commute walletEnabled={Boolean(plan.data?.perTripEnabled || plan.data?.campusPerTripEnabled)} onRefreshPlan={() => plan.refetch()} />}
    </>
  );
}

function SetupNeeded({ profileDone, onRefresh }: { profileDone: boolean; onRefresh: () => Promise<unknown> }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  return (
    <Screen onRefresh={onRefresh}>
      <InterCampusInvites />
      <Card>
        <EmptyState
          icon={profileDone ? <ListChecks size={24} color={colors.primary} /> : <UserRound size={24} color={colors.primary} />}
          title={profileDone ? "Choose how to pay" : "Add your details"}
          description={
            profileDone
              ? "Your details are saved. Pick the semester pass or pay per trip to start riding."
              : "Home address, pickup stop and pass photo. Then you choose how to pay."
          }
          action={<Button size="lg" label={profileDone ? "Open Plan" : "Add your details"} onPress={() => router.push(to(profileDone ? "plan" : "onboarding"))} />}
        />
      </Card>
      <ListRow label="How it works" hint="What to do before your first ride" onPress={() => router.push(to("help"))} />
    </Screen>
  );
}

function Commute({ walletEnabled, onRefreshPlan }: { walletEnabled: boolean; onRefreshPlan: () => Promise<unknown> }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const ride = useRide("student");
  const live = useRideLive("student", ride.data);
  const policy = useBoardingPolicy();
  const shift = useShiftPrefs();
  const payments = usePayments();
  const [crewOpen, setCrewOpen] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);

  const refreshAll = () => Promise.all([ride.refetch(), live.refetch(), onRefreshPlan(), payments.check()]);

  return (
    <Screen onRefresh={refreshAll}>
      {payments.notices.map((n) => (
        <Alert key={n} tone="success">
          {n}
        </Alert>
      ))}
      <InterCampusInvites onResponded={() => void ride.refetch()} />
      <OutgoingSeatCard enabled />
      <RollCallCard enabled />
      <RfidLinkCard />
      <CallAlertPermissionCard />
      <QueryState query={ride} skeleton={<Skeleton lines={3} height={120} />}>
        {(r) => (
          <CommuteView
            audience="student"
            ride={r}
            live={live.data}
            locks={policy.data}
            dayOff={shift.data ? { off: shift.data.isTodayOff, dayName: istDayName() } : null}
            pendingCard={r.paymentPending ? <PendingRideCard ride={r.paymentPending} payments={payments} /> : null}
            refreshing={ride.isRefetching || live.isRefetching}
            onRefresh={() => void refreshAll()}
          />
        )}
      </QueryState>
      <View style={{ gap: SPACING.sm }}>
        <ListRow label="Pass & fees" hint="Semester pass, fees and receipts" icon={<CreditCard size={18} color={colors.primary} />} onPress={() => router.push(to("payments"))} />
        {walletEnabled ? <ListRow label="Wallet" hint="Money for pay-per-trip rides" icon={<Wallet size={18} color={colors.primary} />} onPress={() => router.push(to("wallet"))} /> : null}
        <ListRow label="Plan" hint="Semester pass or pay per trip" icon={<ListChecks size={18} color={colors.primary} />} onPress={() => router.push(to("plan"))} />
        <ListRow label="Call crew" hint="Your bus conductor" icon={<PhoneCall size={18} color={colors.success} />} onPress={() => setCrewOpen(true)} />
        <ListRow label="SOS" hint="Alert the transport office and your crew" icon={<ShieldAlert size={18} color={colors.danger} />} onPress={() => setSosOpen(true)} />
      </View>
      <CrewSheet open={crewOpen} onClose={() => setCrewOpen(false)} ride={ride.data} />
      <SosSheet open={sosOpen} onClose={() => setSosOpen(false)} />
    </Screen>
  );
}
