/**
 * /conductor/bus-qr (platform BusQrTab), spec platform docs/BOARDING_LAYERS.md "Conductor · Bus QR": the live
 * check-in QR only. Always on (it is a backup layer, not a setting). The server mints a rolling code
 * (GET /api/boarding/rolling-token?busId=), refetched as each step ends; only crew of this bus today get one (403
 * otherwise) and only students booked on this bus for the shift now can redeem it. No printed or static codes.
 */
import { useState } from "react";
import { Modal, Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import QRCode from "react-native-qrcode-svg";
import { Maximize2, Minimize2, ShieldCheck } from "lucide-react-native";
import { isApiError } from "@/api/client";
import { Alert, Badge, Button, Card, QueryState, Screen, Skeleton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useRollingToken } from "@/features/crew/api";
import { NoTrip } from "@/features/crew/components/CrewCards";
import type { DutyTrip } from "@/features/crew/schemas";
import { LIVE_QR_TITLE, liveQrDescription, liveQrNote, notCrewText } from "./guide";
import { useConductor } from "./useConductor";
export function BusQrScreen() {
  const { duty } = useConductor();
  return (
    <Screen onRefresh={() => duty.refetch()}>
      <QueryState query={duty}>
        {(d) => (d.trip ? <LiveQr trip={d.trip} /> : <NoTrip duty={d} role="conductor" what="The live check-in QR appears here once you have a trip for today." />)}
      </QueryState>
    </Screen>
  );
}
function LiveQr({ trip }: { trip: DutyTrip }) {
  const { colors } = useTheme();
  const [full, setFull] = useState(false);
  const q = useRollingToken(trip.bus.id, true);
  const bus = trip.bus.busNumber;
  const forbidden = isApiError(q.error) && q.error.status === 403;
  return (
    <>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" style={[TYPE.pageTitle, { color: colors.foreground }]}>{LIVE_QR_TITLE}</Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{liveQrDescription(bus, q.data?.payload.stepSeconds ?? 2)}</Text>
      </View>
      {forbidden ? (
        <Alert tone="warning" title="Not your bus today">
          {notCrewText(bus)}
        </Alert>
      ) : (
        <>
          <Button variant="secondary" label="Full screen" icon={<Maximize2 size={16} color={colors.foreground} />} onPress={() => setFull(true)} />
          <LiveCode trip={trip} query={q} />
          <Modal visible={full} animationType="fade" onRequestClose={() => setFull(false)} supportedOrientations={["portrait", "landscape"]}>
            <FullScreen onClose={() => setFull(false)}>
              <LiveCode trip={trip} query={q} big />
            </FullScreen>
          </Modal>
        </>
      )}
    </>
  );
}
function LiveCode({ trip, query: q, big = false }: { trip: DutyTrip; query: ReturnType<typeof useRollingToken>; big?: boolean }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const size = Math.min(big ? Math.min(width, height) - 160 : Math.min(width - 96, 300), 520);
  const bus = trip.bus.busNumber;
  return (
    <QueryState
      query={q}
      skeleton={
        <Card>
          <Skeleton lines={1} height={size} />
        </Card>
      }
    >
      {(t) => (
        <Card style={{ alignItems: "center" }}>
          <Badge tone="green" dot>Live</Badge>
          <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>{`Bus ${bus}`}</Text>
          {/* QR stays black on white in every theme so phone cameras can read it. */}
          <View style={styles.qrWhite} accessible accessibilityRole="image" accessibilityLabel={`Live check-in QR for Bus ${bus}`} testID="live-qr">
            <QRCode value={t.payload.qrPayloadString} size={size} ecl="M" color="#000000" backgroundColor="#ffffff" />
          </View>
          <View style={styles.hint}>
            <ShieldCheck size={14} color={colors.success} />
            <Text style={[TYPE.label, { color: colors.mutedForeground, flexShrink: 1 }]}>{liveQrNote(bus)}</Text>
          </View>
          <Text style={[TYPE.label, { color: colors.mutedForeground, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" }]} numberOfLines={1}>{`Code ${t.payload.token}`}</Text>
          {q.isError ? <Alert tone="warning">Could not refresh the code. Check the connection.</Alert> : null}
        </Card>
      )}
    </QueryState>
  );
}
function FullScreen({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + SPACING.md, paddingBottom: insets.bottom + SPACING.md, paddingHorizontal: SPACING.lg, gap: SPACING.md, justifyContent: "center" }}>
      {children}
      <Button variant="secondary" size="lg" label="Exit full screen" icon={<Minimize2 size={18} color={colors.foreground} />} onPress={onClose} />
    </View>
  );
}
const styles = StyleSheet.create({
  qrWhite: { backgroundColor: "#ffffff", padding: 12, borderRadius: RADII.card },
  hint: { flexDirection: "row", alignItems: "center", gap: 6 },
});
