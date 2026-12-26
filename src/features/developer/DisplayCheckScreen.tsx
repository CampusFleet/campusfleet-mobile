/**
 * /developer/display-check?busId=&campusId=: check one bus's door display (camera scan, or USB on Android) and store
 * its clock offset. Opened from Devices. Calls POST /api/developer/devices/bus-displays/check.
 */
import { router } from "expo-router";
import { BusFront } from "lucide-react-native";
import { Button, Card, EmptyState, QueryState, Screen, Skeleton } from "@/components/ui";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useDevices } from "./api";
import { DisplayCheckPanel } from "./bus-display/DisplayCheck";

export function DisplayCheckScreen({ busId, campusId = null }: { busId: number; campusId?: string | null }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const query = useDevices(campusId);
  const validBus = Number.isInteger(busId) && busId > 0;
  return (
    <Screen>
      <QueryState query={query} skeleton={<Skeleton lines={2} height={120} />}>
        {(data) => {
          const row = validBus ? data.buses.find((b) => b.busId === busId) : undefined;
          if (!row || row.display?.status !== "ACTIVE") {
            return (
              <Card>
                <EmptyState
                  icon={<BusFront size={22} color={colors.mutedForeground} />}
                  title={row ? "This bus has no door display yet" : "This bus is not in the list"}
                  description="Open the check from Devices."
                  action={<Button variant="secondary" label="Devices" onPress={() => router.replace(to("devices"))} />}
                />
              </Card>
            );
          }
          return <DisplayCheckPanel target={{ busId: row.busId, busNumber: row.busNumber }} />;
        }}
      </QueryState>
    </Screen>
  );
}
