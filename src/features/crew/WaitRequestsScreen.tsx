/**
 * /conductor/late-requests (also /driver/late-requests): "Wait for me" requests from riders on the current run,
 * plus SOS to the transport office. Data comes with the duty poll (haltRequests + busLocation); Wait / Can't wait /
 * Done → PATCH /api/dispatch/halt-requests. A new request gives a haptic buzz while the screen is open
 * (push notifications cover the app being closed).
 */
import { useEffect, useRef, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { AlertTriangle, Check, Hand, MapPin, X } from "lucide-react-native";
import { Badge, Button, Card, EmptyState, QueryState, Screen } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useDuty, useHaltAction } from "./api";
import { Avatar } from "./components/Avatar";
import { CallButton, NoTrip } from "./components/CrewCards";
import { SosSheet } from "./components/SosSheet";
import { toast } from "./components/Toast";
import { clock, distanceMeters, formatDistance } from "./derive";
import type { CrewDuty } from "./schemas";

const HOLD_SECONDS = 120;
const TONE = { PENDING: "amber", APPROVED: "green", REJECTED: "red" } as const;
const WORD: Record<string, string> = { PENDING: "Waiting", APPROVED: "Holding", REJECTED: "Can't wait", COMPLETED: "Done" };

export function WaitRequestsScreen({ role }: { role: "conductor" | "driver" }) {
  const duty = useDuty({ pollMs: 8000 });
  return (
    <Screen onRefresh={() => duty.refetch()}>
      <QueryState query={duty}>{(d) => (d.trip ? <Requests duty={d} /> : <NoTrip duty={d} role={role} />)}</QueryState>
    </Screen>
  );
}

function Requests({ duty }: { duty: CrewDuty }) {
  const { colors } = useTheme();
  const trip = duty.trip!;
  const halt = useHaltAction(trip.id);
  const [sosOpen, setSosOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const requests = duty.haltRequests;
  const pending = requests.filter((r) => r.status === "PENDING").length;
  const prev = useRef(pending);

  useEffect(() => {
    if (pending > prev.current) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    prev.current = pending;
  }, [pending]);
  useEffect(() => {
    if (!requests.some((r) => r.status === "APPROVED")) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [requests]);

  const act = (studentId: string, status: "APPROVED" | "REJECTED" | "COMPLETED") =>
    halt.mutate(
      { studentId, status },
      {
        onSuccess: () =>
          toast(status === "APPROVED" ? "The student was told the bus will wait." : status === "REJECTED" ? "The student was told the bus cannot wait." : "Request closed.", status === "COMPLETED" ? "info" : "success"),
        onError: (e) => toast(e.message, "error"),
      }
    );

  return (
    <>
      <View style={styles.head}>
        <Text style={[TYPE.body, { color: colors.mutedForeground, flex: 1 }]}>Students who asked the bus to wait for them</Text>
        {pending > 0 ? <Badge tone="amber" dot>{`${pending} waiting`}</Badge> : <Badge tone="green">None waiting</Badge>}
      </View>

      {requests.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Hand size={24} color={colors.mutedForeground} />}
            title="No requests on this run"
            description="The phone buzzes when a student asks the bus to wait while this screen is open. Turn on notifications to hear it when the app is closed."
          />
        </Card>
      ) : (
        requests.map((r) => {
          const phone = duty.manifest.find((p) => p.studentId === r.studentId)?.phone ?? null;
          const hasPos = typeof r.latitude === "number" && typeof r.longitude === "number";
          const dist = duty.busLocation && hasPos ? distanceMeters(duty.busLocation, { latitude: r.latitude!, longitude: r.longitude! }) : null;
          const left =
            r.status === "APPROVED" ? Math.max(0, HOLD_SECONDS - Math.round((now - new Date(r.updatedAt || r.createdAt).getTime()) / 1000)) : null;
          const busy = halt.isPending && halt.variables?.studentId === r.studentId;
          return (
            <Card key={r.studentId}>
              <View style={styles.row}>
                <Avatar url={r.studentPhoto} name={r.studentName} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <View style={styles.nameRow}>
                    <Text style={[TYPE.sectionTitle, { color: colors.foreground, flexShrink: 1 }]} numberOfLines={1}>{r.studentName}</Text>
                    <Badge tone={TONE[r.status as keyof typeof TONE] ?? "neutral"}>{WORD[r.status] ?? r.status}</Badge>
                  </View>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                    {[`Asked ${clock(r.createdAt)}`, dist != null ? `${formatDistance(dist)} from the bus` : null].filter(Boolean).join(" · ")}
                  </Text>
                  {left != null ? (
                    <Text style={[TYPE.bodyStrong, { color: colors.success }]}>{`Holding · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left`}</Text>
                  ) : null}
                </View>
              </View>
              <View style={styles.actions}>
                {r.status === "PENDING" ? (
                  <>
                    <Button variant="success" style={{ flex: 1 }} label="Wait" icon={<Check size={16} color="#fff" />} loading={busy} onPress={() => act(r.studentId, "APPROVED")} />
                    <Button variant="secondary" style={{ flex: 1 }} label="Can't wait" icon={<X size={16} color={colors.foreground} />} disabled={busy} onPress={() => act(r.studentId, "REJECTED")} />
                  </>
                ) : null}
                {r.status === "APPROVED" ? (
                  <Button variant="secondary" style={{ flex: 1 }} label="Done" loading={busy} onPress={() => act(r.studentId, "COMPLETED")} />
                ) : null}
                {hasPos ? (
                  <Button
                    variant="secondary"
                    label="Map"
                    icon={<MapPin size={16} color={colors.foreground} />}
                    onPress={() => void Linking.openURL(`https://www.google.com/maps?q=${r.latitude},${r.longitude}`)}
                    accessibilityLabel={`Show where ${r.studentName} is on a map`}
                  />
                ) : null}
                <CallButton phone={phone} name={r.studentName} />
              </View>
            </Card>
          );
        })
      )}

      <Button
        variant="danger"
        size="lg"
        block
        label="SOS · Report a problem"
        icon={<AlertTriangle size={20} color={colors.danger} />}
        onPress={() => setSosOpen(true)}
      />
      <SosSheet open={sosOpen} onClose={() => setSosOpen(false)} tripId={trip.id} />
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  row: { flexDirection: "row", gap: SPACING.md, alignItems: "flex-start" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
});
