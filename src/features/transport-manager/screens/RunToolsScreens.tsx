/**
 * Run tools for the manager: /transport-manager/scanner?tripId= (scan passes onto this run's bus) and
 * /transport-manager/late-requests?tripId= ("wait for me" requests; PATCH /api/dispatch/halt-requests).
 * /transport-manager/scan (no run) uses PassScanner without a trip: ScanPassScreen.
 */
import { Stack } from "expo-router";
import { Alert as NativeAlert, Linking, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Hand, MapPin, QrCode } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Screen, SectionTitle, Skeleton } from "@/components/ui";
import { useTheme } from "@/lib/theme-context";
import { useHaltRequests, useRunDuty, useUpdateHalt } from "../api";
import { BadgeRow, Body, Muted } from "../components/kit";
import { PassScanner } from "../components/PassScanner";
import { RunPicker } from "../components/RunPicker";
import { busLabel, timeIst } from "../format";

export function ScanPassScreen() {
  const { colors } = useTheme();
  return (
    <Screen>
      <Body>Check a student's bus pass and board them on their bus today.</Body>
      <Card>
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <QrCode size={20} color={colors.primary} />
          <View style={{ flex: 1, gap: 2 }}>
            <SectionTitle>Any student, their own bus</SectionTitle>
            <Muted>After the scan you see the photo, fee status, and the student's bus and seat today.</Muted>
          </View>
        </View>
      </Card>
      <PassScanner />
      <Alert tone="info" title="No bus booked today?">
        The scan says so and nobody is boarded. Ask the transport office to give the student a bus first.
      </Alert>
    </Screen>
  );
}

export function RunScannerScreen({ tripId }: { tripId?: string }) {
  const q = useRunDuty(tripId ?? null);
  if (!tripId) {
    return (
      <Screen>
        <RunPicker purpose="pass scanner" />
      </Screen>
    );
  }
  return (
    <Screen>
      <QueryState query={q} skeleton={<Skeleton lines={2} height={120} />}>
        {(duty) =>
          duty.trip?.id === tripId ? (
            <>
              <Stack.Screen options={{ title: `Scan · ${busLabel(duty.trip.bus.busNumber)}` }} />
              <Body>{`Boards students booked on ${busLabel(duty.trip.bus.busNumber)}${duty.trip.shift ? ` (${duty.trip.shift.name})` : ""}. Students on another bus are refused.`}</Body>
              <PassScanner trip={{ tripId: duty.trip.id, busId: duty.trip.bus.id, busNumber: duty.trip.bus.busNumber }} />
            </>
          ) : (
            <Alert tone="warning" title="Run not found">This run is not on today's list.</Alert>
          )
        }
      </QueryState>
    </Screen>
  );
}

const HALT_LABEL: Record<string, string> = { PENDING: "Waiting for answer", APPROVED: "Bus will wait", REJECTED: "Declined", COMPLETED: "Picked up" };
const haltTone = (s: string) => (s === "PENDING" ? "amber" : s === "APPROVED" ? "blue" : s === "COMPLETED" ? "green" : "neutral") as "amber" | "blue" | "green" | "neutral";

export function RunWaitRequestsScreen({ tripId }: { tripId?: string }) {
  const { colors } = useTheme();
  const q = useHaltRequests(tripId ?? null);
  const update = useUpdateHalt(tripId ?? "");
  if (!tripId) {
    return (
      <Screen>
        <RunPicker purpose="wait requests" />
      </Screen>
    );
  }
  const set = (studentId: string, name: string, status: "APPROVED" | "REJECTED" | "COMPLETED") => {
    const go = () =>
      update.mutate(
        { studentId, status },
        {
          onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
          onError: (e) => NativeAlert.alert("Could not update", e.message),
        }
      );
    if (status === "REJECTED") {
      NativeAlert.alert(`Decline ${name}'s request?`, "The student is told the bus will not wait.", [
        { text: "Cancel", style: "cancel" },
        { text: "Decline", style: "destructive", onPress: go },
      ]);
    } else go();
  };
  return (
    <Screen onRefresh={() => q.refetch()}>
      <Body>Students ask the bus to wait for them. Requests expire after 15 minutes.</Body>
      <QueryState
        query={q}
        skeleton={<Skeleton lines={3} height={90} />}
        empty={(list) =>
          list.length === 0 ? (
            <Card>
              <EmptyState icon={<Hand size={22} color={colors.mutedForeground} />} title="No wait requests" description="When a student taps “Wait for me”, the request shows here." />
            </Card>
          ) : null
        }
      >
        {(list) =>
          list.map((h) => (
            <Card key={h.studentId}>
              <Body strong>{h.studentName}</Body>
              <BadgeRow>
                <Badge tone={haltTone(h.status)}>{HALT_LABEL[h.status] ?? h.status}</Badge>
                <Muted>{`Asked ${timeIst(h.createdAt)}`}</Muted>
              </BadgeRow>
              {h.latitude !== 0 || h.longitude !== 0 ? (
                <Button
                  variant="ghost"
                  label="Where the student is"
                  icon={<MapPin size={16} color={colors.primary} />}
                  onPress={() => void Linking.openURL(`https://www.google.com/maps?q=${h.latitude},${h.longitude}`)}
                  style={{ alignSelf: "flex-start", paddingHorizontal: 0 }}
                />
              ) : null}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {h.status === "PENDING" ? <Button variant="success" label="Wait" loading={update.isPending} onPress={() => set(h.studentId, h.studentName, "APPROVED")} /> : null}
                {h.status === "PENDING" ? <Button variant="danger" label="Decline" disabled={update.isPending} onPress={() => set(h.studentId, h.studentName, "REJECTED")} /> : null}
                {h.status === "APPROVED" ? <Button label="Picked up" loading={update.isPending} onPress={() => set(h.studentId, h.studentName, "COMPLETED")} /> : null}
              </View>
            </Card>
          ))
        }
      </QueryState>
    </Screen>
  );
}
