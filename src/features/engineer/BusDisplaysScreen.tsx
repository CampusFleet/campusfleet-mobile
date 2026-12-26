/**
 * /engineer/bus-displays: the ESP32 door display of each bus of the engineer's campuses (GET /api/engineer/bus-displays).
 * Set up (wiring, firmware and the sealed key over USB, Android only: bus-display-setup), check (camera scan on every
 * phone, USB on Android) and remove. Which buses use the door display is chosen in Transit settings.
 * Website: components/engineer/bus-displays/BusDisplaysView.tsx (same words).
 */
import { useState } from "react";
import { router } from "expo-router";
import { Alert as RNAlert, Text, View } from "react-native";
import { BusFront, ScanLine, Settings2, Trash2 } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Screen, Skeleton } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { NOT_CONFIGURED_TEXT, type BusDisplayRow } from "@/core/bus-display/api-types";
import { useNow } from "@/features/shared/ui";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useBusDisplays, useRefreshBusDisplays, useRemoveBusDisplay } from "./api";
import { DisplayCheckSheet, type CheckTarget } from "./bus-display/DisplayCheckSheet";
import { FIRMWARE_MISSING_TEXT, REMOVE_BODY, TRANSIT_LINK_TEXT, busLabel, checkedLine, displayBadge, removeTitle, removedText, setUpLine } from "./bus-display/logic";
import { Lead, kitStyles } from "./components/kit";

export function BusDisplaysScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const query = useBusDisplays();
  const remove = useRemoveBusDisplay();
  const refresh = useRefreshBusDisplays();
  // Keeps "Last checked 5 min ago" and the "Check the clock" badge current while the screen stays open.
  const now = useNow(60_000);
  const [checkFor, setCheckFor] = useState<CheckTarget | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const onRemove = (row: BusDisplayRow) => {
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
      <Lead>Set up the ESP32 door screen for a bus: wiring, firmware and its key.</Lead>
      <QueryState query={query} skeleton={<Skeleton lines={3} height={132} />}>
        {(data) => (
          <>
            {data.configured === false ? (
              <Alert tone="warning" title="Not ready yet">
                {NOT_CONFIGURED_TEXT}
              </Alert>
            ) : data.firmware === null ? (
              <Alert tone="info">{FIRMWARE_MISSING_TEXT}</Alert>
            ) : null}
            {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
            <View style={{ gap: SPACING.xs }}>
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{TRANSIT_LINK_TEXT}</Text>
              <View style={kitStyles.row}>
                <Button variant="secondary" label="Transit settings" icon={<Settings2 size={16} color={colors.foreground} />} onPress={() => router.push(to("transit"))} />
              </View>
            </View>
            {data.buses.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<BusFront size={22} color={colors.mutedForeground} />}
                  title="No buses on your campus"
                  description="Your campus is assigned when an administrator sets your role on Accounts and roles."
                />
              </Card>
            ) : (
              data.buses.map((row) => (
                <BusDisplayCard
                  key={row.busId}
                  row={row}
                  now={now}
                  checkAfterDays={data.checkAfterDays}
                  removing={remove.isPending && remove.variables === row.display?.id}
                  onSetUp={() =>
                    data.configured === false ? setMessage({ tone: "danger", text: NOT_CONFIGURED_TEXT }) : router.push(to("bus-display-setup", { busId: String(row.busId) }))
                  }
                  onCheck={() => setCheckFor({ busId: row.busId, busNumber: row.busNumber })}
                  onRemove={() => onRemove(row)}
                />
              ))
            )}
          </>
        )}
      </QueryState>
      {checkFor ? (
        <DisplayCheckSheet
          target={checkFor}
          onClose={(changed) => {
            setCheckFor(null);
            if (changed) void refresh();
          }}
        />
      ) : null}
    </Screen>
  );
}

function BusDisplayCard({
  row,
  now,
  checkAfterDays,
  removing,
  onSetUp,
  onCheck,
  onRemove,
}: {
  row: BusDisplayRow;
  now: number;
  checkAfterDays: number;
  removing: boolean;
  onSetUp: () => void;
  onCheck: () => void;
  onRemove: () => void;
}) {
  const { colors } = useTheme();
  const badge = displayBadge(row.display, now, checkAfterDays);
  const active = row.display?.status === "ACTIVE";
  const bus = busLabel(row.busNumber);
  const setUpLabel = active ? "Set up again" : "Set up display";
  return (
    <Card>
      <View style={kitStyles.between}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{bus}</Text>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
            {row.registrationNo || "Registration not set"}
          </Text>
        </View>
        <Badge tone={badge.tone}>{badge.label}</Badge>
      </View>
      {row.display ? (
        <View style={{ gap: 2 }}>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{setUpLine(row.display)}</Text>
          {active ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{checkedLine(row.display, now)}</Text> : null}
        </View>
      ) : null}
      <View style={kitStyles.wrap}>
        {active ? (
          <Button label="Check display" accessibilityLabel={`Check display, ${bus}`} icon={<ScanLine size={16} color={colors.primaryForeground} />} onPress={onCheck} />
        ) : null}
        <Button variant={active ? "secondary" : "primary"} label={setUpLabel} accessibilityLabel={`${setUpLabel}, ${bus}`} onPress={onSetUp} />
        {active ? (
          <Button variant="danger" label="Remove" accessibilityLabel={`Remove, ${bus}`} icon={<Trash2 size={16} color={colors.danger} />} loading={removing} onPress={onRemove} />
        ) : null}
      </View>
    </Card>
  );
}
