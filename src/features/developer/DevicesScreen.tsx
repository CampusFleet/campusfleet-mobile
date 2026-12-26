/**
 * /developer/devices (Devices tab): choose a campus, then each bus with its RFID reader and door display
 * (GET /api/developer/devices?campusId=). Door displays: set up over USB (Android, bus-display-setup), check
 * (display-check) and remove. RFID readers are set up on the website for now; this list shows their status.
 * The engineer switches devices on or off. Contract: platform docs/DEVICE_SETUP_SPLIT.md. Website: /developer/devices.
 */
import { useState } from "react";
import { router } from "expo-router";
import { Alert as RNAlert, Text, View } from "react-native";
import { BusFront, ScanLine, Trash2 } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Screen, Skeleton } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { NOT_CONFIGURED_TEXT } from "@/core/bus-display/api-types";
import { Lead, kitStyles } from "@/features/engineer/components/kit";
import { RFID_WEB_SETUP_TEXT, readerBadge, readerLine } from "@/features/engineer/logic";
import { PickerField, useNow } from "@/features/shared/ui";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useDevices, useRemoveBusDisplay } from "./api";
import { FIRMWARE_MISSING_TEXT, REMOVE_BODY, busLabel, checkedLine, displayBadge, removeTitle, removedText, setUpLine } from "./bus-display/logic";
import type { DeviceBusRow } from "./schemas";

export const READERS_NOT_READY_TEXT = "RFID readers are not ready on the server yet. Finish the reader database setup.";

export function DevicesScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const [campusId, setCampusId] = useState<string | null>(null);
  const query = useDevices(campusId);
  const remove = useRemoveBusDisplay();
  // Keeps "Last checked 5 min ago" and the "Check the clock" badge current while the screen stays open.
  const now = useNow(60_000);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const onRemove = (row: DeviceBusRow) => {
    const display = row.display;
    if (!display) return;
    RNAlert.alert(removeTitle(row.busNumber), REMOVE_BODY, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove display",
        style: "destructive",
        onPress: () => {
          setMessage(null);
          remove.mutate(display.id, {
            onSuccess: () => setMessage({ tone: "success", text: removedText(row.busNumber) }),
            onError: (e) => setMessage({ tone: "danger", text: e.message || "Could not remove the display." }),
          });
        },
      },
    ]);
  };

  return (
    <Screen onRefresh={() => query.refetch()}>
      <Lead>Install the bus devices: the RFID card reader and the ESP32 door display. The transport engineer switches them on.</Lead>
      <QueryState query={query} skeleton={<Skeleton lines={3} height={132} />}>
        {(data) => {
          const shownCampus = data.campusId ?? campusId ?? "";
          const params = (busId: number): Record<string, string> => ({ busId: String(busId), ...(data.campusId ? { campusId: data.campusId } : {}) });
          return (
            <>
              {data.campuses.length > 1 ? (
                <PickerField
                  value={shownCampus}
                  options={data.campuses.map((c) => ({ value: c.id, label: c.name }))}
                  onChange={(id) => {
                    setMessage(null);
                    setCampusId(id);
                  }}
                  placeholder="Choose a campus"
                  title="Campus"
                  accessibilityLabel="Campus"
                />
              ) : null}
              {!data.ready.displays ? (
                <Alert tone="warning" title="Not ready yet">
                  {NOT_CONFIGURED_TEXT}
                </Alert>
              ) : data.displayFirmware === null ? (
                <Alert tone="info">{FIRMWARE_MISSING_TEXT}</Alert>
              ) : null}
              {!data.ready.readers ? <Alert tone="warning">{READERS_NOT_READY_TEXT}</Alert> : null}
              <Alert tone="info">{RFID_WEB_SETUP_TEXT}</Alert>
              {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
              {data.buses.length === 0 ? (
                <Card>
                  <EmptyState
                    icon={<BusFront size={22} color={colors.mutedForeground} />}
                    title={data.campuses.length === 0 ? "No campuses yet" : "No buses on this campus"}
                    description="Buses are added by the transport administrator."
                  />
                </Card>
              ) : (
                data.buses.map((row) => (
                  <DeviceBusCard
                    key={row.busId}
                    row={row}
                    now={now}
                    checkAfterDays={data.checkAfterDays}
                    removing={remove.isPending && remove.variables === row.display?.id}
                    onSetUp={() =>
                      !data.ready.displays ? setMessage({ tone: "danger", text: NOT_CONFIGURED_TEXT }) : router.push(to("bus-display-setup", params(row.busId)))
                    }
                    onCheck={() => router.push(to("display-check", params(row.busId)))}
                    onRemove={() => onRemove(row)}
                  />
                ))
              )}
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}

function DeviceBusCard({
  row,
  now,
  checkAfterDays,
  removing,
  onSetUp,
  onCheck,
  onRemove,
}: {
  row: DeviceBusRow;
  now: number;
  checkAfterDays: number;
  removing: boolean;
  onSetUp: () => void;
  onCheck: () => void;
  onRemove: () => void;
}) {
  const { colors } = useTheme();
  const bus = busLabel(row.busNumber);
  const reader = readerBadge(row.reader);
  const display = displayBadge(row.display, now, checkAfterDays);
  const active = row.display?.status === "ACTIVE";
  const setUpLabel = active ? "Set up again" : "Set up display";
  return (
    <Card>
      <View style={{ gap: 2 }}>
        <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{bus}</Text>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
          {row.registrationNo || "Registration not set"}
        </Text>
      </View>
      <View style={{ gap: 2 }} accessible accessibilityLabel={`${bus} RFID reader: ${reader.label}`}>
        <View style={kitStyles.between}>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>RFID reader</Text>
          <Badge tone={reader.tone}>{reader.label}</Badge>
        </View>
        {row.reader ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{readerLine(row.reader, now)}</Text> : null}
      </View>
      <View style={{ gap: SPACING.xs }}>
        <View style={kitStyles.between} accessible accessibilityLabel={`${bus} door display: ${display.label}`}>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>Door display</Text>
          <Badge tone={display.tone}>{display.label}</Badge>
        </View>
        {row.display ? (
          <View style={{ gap: 2 }}>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{setUpLine(row.display)}</Text>
            {active ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{checkedLine(row.display, now)}</Text> : null}
          </View>
        ) : null}
      </View>
      <View style={kitStyles.wrap}>
        {active ? (
          <Button label="Check display" accessibilityLabel={`Check display, ${bus}`} icon={<ScanLine size={16} color={colors.primaryForeground} />} onPress={onCheck} />
        ) : null}
        <Button variant={active ? "secondary" : "primary"} label={setUpLabel} accessibilityLabel={`${setUpLabel}, ${bus}`} onPress={onSetUp} />
        {active ? (
          <Button variant="danger" label="Remove" accessibilityLabel={`Remove display, ${bus}`} icon={<Trash2 size={16} color={colors.danger} />} loading={removing} onPress={onRemove} />
        ) : null}
      </View>
    </Card>
  );
}
