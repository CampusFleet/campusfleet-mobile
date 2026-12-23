/**
 * A pay-per-trip ride waiting for payment (web: PendingRideCard). Shift and time only, never bus details:
 * those appear on My Commute once the fare is paid.
 */
import { Text, View } from "react-native";
import { router } from "expo-router";
import { Clock } from "lucide-react-native";
import { Alert, Badge, Button, Card } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { formatRupees } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { CardHeader, InfoRows } from "@/features/shared/ui";
import type { PendingRideView } from "../schemas";
import { topupPrefillRupees, type usePayments } from "../payments";

const istTime = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

export function istDay(ymd: string, now = Date.now()): string {
  const today = new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
  const tomorrow = new Date(now + 5.5 * 3600_000 + 86_400_000).toISOString().slice(0, 10);
  if (ymd === today) return "Today";
  if (ymd === tomorrow) return "Tomorrow";
  return new Date(`${ymd}T00:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

export function PendingRideCard({
  ride,
  payments,
  onAddMoney,
}: {
  ride: PendingRideView;
  payments: ReturnType<typeof usePayments>;
  /** On the wallet screen: fill the amount instead of opening the wallet. */
  onAddMoney?: (rupees: number) => void;
}) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const extra = ride.shortPaise > ride.farePaise;
  const prefill = topupPrefillRupees(ride.shortPaise);
  return (
    <Card style={{ borderColor: colors.warningBorder }}>
      <CardHeader
        icon={<Clock size={20} color={colors.warning} />}
        title="Pay to get your bus details"
        subtitle={`${istDay(ride.date)} · ${ride.shiftName || "Your ride"}${ride.departureTime ? ` · ${ride.departureTime}` : ""}`}
        action={<Badge tone="amber" dot>Payment pending</Badge>}
      />
      <InfoRows
        rows={[
          { label: "Fare", value: formatRupees(ride.farePaise) },
          { label: "Pay by", value: istTime(ride.cutoffAt) },
        ]}
      />
      {extra ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{formatRupees(ride.shortPaise)} includes earlier unpaid rides, which are paid first.</Text> : null}
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Not paid by {istTime(ride.cutoffAt)}? The ride is released and nothing is charged.</Text>
      {payments.error ? <Alert tone="danger">{payments.error}</Alert> : null}
      <View style={{ gap: SPACING.sm }}>
        <Button
          size="lg"
          label={`Pay ${formatRupees(ride.shortPaise)} for this ride`}
          loading={payments.paying === "ride"}
          disabled={payments.paying !== null}
          onPress={() => void payments.pay("ride", { purpose: "RIDE_PAYMENT", callbackPath: "/portal" })}
        />
        <Button
          size="lg"
          variant="secondary"
          label="Add money to wallet"
          onPress={() => (onAddMoney ? onAddMoney(prefill) : router.push(to("wallet", { amount: String(prefill) })))}
        />
      </View>
    </Card>
  );
}
