/**
 * /engineer/rfid-readers: the ESP32 RFID card reader of each bus of the engineer's campus (GET /api/engineer/rfid-readers):
 * status (online, last seen, firmware) and the engineer's on/off switch per bus and for all buses
 * (PATCH /api/engineer/devices/switch). The developer installs readers. Contract: platform docs/DEVICE_SETUP_SPLIT.md.
 */
import { router } from "expo-router";
import { View } from "react-native";
import { CreditCard } from "lucide-react-native";
import { Alert, Button, QueryState, Screen, Skeleton } from "@/components/ui";
import { useNow } from "@/features/shared/ui";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useRfidReaders } from "./api";
import { DeviceSwitchList, type SwitchBusRow } from "./components/DeviceSwitchList";
import { Lead, kitStyles } from "./components/kit";
import { readerBadge, readerLine } from "./logic";
import type { ReadersResponse } from "./schemas";

export const READERS_NOT_READY_TEXT = "RFID readers are not ready on the server yet. Ask the developer to finish the server setup.";

export function readerSwitchRows(data: ReadersResponse, now: number): SwitchBusRow[] {
  return data.buses.map((row) => ({
    busId: row.busId,
    busNumber: row.busNumber,
    registrationNo: row.registrationNo,
    installed: row.installed,
    on: row.on,
    badge: readerBadge(row.reader),
    lines: row.reader ? [readerLine(row.reader, now)] : [],
  }));
}

export function RfidReadersScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const query = useRfidReaders();
  const now = useNow(30_000);
  return (
    <Screen onRefresh={() => query.refetch()}>
      <Lead>Switch RFID card boarding on or off for each bus. Students can tap their card only on buses where the reader is installed and on.</Lead>
      <View style={kitStyles.row}>
        <Button variant="secondary" label="RFID cards" icon={<CreditCard size={16} color={colors.foreground} />} onPress={() => router.push(to("rfid"))} />
      </View>
      <QueryState query={query} skeleton={<Skeleton lines={3} height={120} />}>
        {(data) => (
          <>
            {data.ready === false ? (
              <Alert tone="warning" title="Not ready yet">
                {READERS_NOT_READY_TEXT}
              </Alert>
            ) : null}
            <DeviceSwitchList device="reader" rows={readerSwitchRows(data, now)} />
          </>
        )}
      </QueryState>
    </Screen>
  );
}
