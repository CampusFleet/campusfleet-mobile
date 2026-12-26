/**
 * Transport manager fuel bills (platform docs/FUEL_BILLS.md): the manager adds bills for any bus of the campus and
 * sees a read-only Refuels list. No review, prices, pumps or budget (those are the transport admin's).
 * - /transport-manager/fuel: `RefuelsList` over GET /api/transport-manager/fuel/bills, "Show bill photo" via
 *   GET /api/transport-manager/fuel/bills/<id>/photo, no Reviewed badge. A fuel bill push opens
 *   /transport-manager/fuel?bill=<id>: that bill comes first, highlighted, with its photo open.
 * - /transport-manager/fuel-bill: bus picker (GET /api/transport-manager/buses) + `FuelBillFlow`
 *   (GET /api/fuel/bill-context, POST /api/fuel/bills).
 */
import { useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Screen } from "@/components/ui";
import { usePortalHref } from "@/navigation/hrefs";
import { fuelBillKeys, MANAGER_BILLS_PATH } from "@/features/fuel/api";
import { CampusBusFuelBill } from "@/features/fuel/FuelBillScreen";
import { RefuelsList } from "@/features/fuel/RefuelsList";
import { useCampusBuses } from "../api";
import { Body } from "../components/kit";

export function ManagerFuelScreen() {
  const to = usePortalHref();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ bill?: string }>();
  const focusBill = typeof params.bill === "string" && params.bill ? params.bill : null;
  return (
    <Screen onRefresh={() => qc.invalidateQueries({ queryKey: [...fuelBillKeys.all, "bills"] })}>
      <Body>Refuels of your campus with the bill photo and the place. Add a bill for any bus.</Body>
      <RefuelsList onAdd={() => router.push(to("fuel-bill"))} listPath={MANAGER_BILLS_PATH} showReview={false} photos focusBill={focusBill} />
    </Screen>
  );
}

export function ManagerFuelBillScreen() {
  const q = useCampusBuses();
  return <CampusBusFuelBill query={q} buses={q.data?.buses ?? []} />;
}
