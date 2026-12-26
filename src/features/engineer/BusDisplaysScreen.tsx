/**
 * /engineer/bus-displays: the ESP32 door display of each bus of the engineer's campus (GET /api/engineer/bus-displays):
 * status, and the engineer's on/off switch per bus and for all buses (PATCH /api/engineer/devices/switch). The
 * developer installs, checks and removes displays (developer Devices tab). Contract: platform docs/DEVICE_SETUP_SPLIT.md.
 */
import { Alert, QueryState, Screen, Skeleton } from "@/components/ui";
import { NOT_CONFIGURED_TEXT } from "@/core/bus-display/api-types";
import { checkedLine, displayBadge, setUpLine } from "@/features/developer/bus-display/logic";
import { useNow } from "@/features/shared/ui";
import { useBusDisplays } from "./api";
import { DeviceSwitchList, type SwitchBusRow } from "./components/DeviceSwitchList";
import { Lead } from "./components/kit";
import type { EngineerBusDisplays } from "./schemas";

export function displaySwitchRows(data: EngineerBusDisplays, now: number): SwitchBusRow[] {
  return data.buses.map((row) => {
    const d = row.display;
    return {
      busId: row.busId,
      busNumber: row.busNumber,
      registrationNo: row.registrationNo,
      installed: row.installed,
      on: row.on,
      badge: displayBadge(d, now, data.checkAfterDays),
      lines: d ? [setUpLine(d), ...(d.status === "ACTIVE" ? [checkedLine(d, now)] : [])] : [],
    };
  });
}

export function BusDisplaysScreen() {
  const query = useBusDisplays();
  // Keeps "Last checked 5 min ago" and the "Check the clock" badge current while the screen stays open.
  const now = useNow(60_000);
  return (
    <Screen onRefresh={() => query.refetch()}>
      <Lead>Switch the ESP32 door screen on or off for each bus. Students see it only on buses where it is installed and on.</Lead>
      <QueryState query={query} skeleton={<Skeleton lines={3} height={132} />}>
        {(data) => (
          <>
            {data.configured === false ? (
              <Alert tone="warning" title="Not ready yet">
                {NOT_CONFIGURED_TEXT}
              </Alert>
            ) : null}
            <DeviceSwitchList device="display" rows={displaySwitchRows(data, now)} />
          </>
        )}
      </QueryState>
    </Screen>
  );
}
