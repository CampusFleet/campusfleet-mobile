/**
 * /conductor/bus-qr (platform BusQrTab): only when the transport office switched on "Bus / seat QR" (staticQr).
 * - Live screen: rolling code minted by the server (GET /api/boarding/rolling-token), refetched as each step ends.
 * - Door poster and seat stickers: static codes with the same payload as the web, shared as a PNG image
 *   (iOS share sheet with Print / Save; Android opens the image in the photo viewer to print or share).
 */
import { useRef, useState } from "react";
import { Modal, Platform, Share, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import QRCode from "react-native-qrcode-svg";
import { File, Paths } from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import { Clock, Maximize2, Minimize2, QrCode, Share2, ShieldCheck } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Screen, Segmented, Skeleton, WithInfo } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useBoardingLocks, useRollingToken } from "@/features/crew/api";
import { NoTrip } from "@/features/crew/components/CrewCards";
import { toast } from "@/features/crew/components/Toast";
import type { DutyTrip } from "@/features/crew/schemas";
import { useConductor } from "./useConductor";

type View3 = "LIVE" | "POSTER" | "SEATS";

export function BusQrScreen() {
  const { duty } = useConductor();
  const locks = useBoardingLocks();
  const { colors } = useTheme();
  return (
    <Screen onRefresh={() => Promise.all([duty.refetch(), locks.refetch()])}>
      <QueryState query={locks}>
        {(l) =>
          !l.staticQr ? (
            <Card>
              <EmptyState
                icon={<QrCode size={24} color={colors.mutedForeground} />}
                title="Bus QR is switched off"
                description="Door and seat QR codes are only used when the transport office turns on “Bus / seat QR” boarding. Use the scanner and the passenger manifest instead."
              />
            </Card>
          ) : (
            <QueryState query={duty}>{(d) => (d.trip ? <BusQr trip={d.trip} /> : <NoTrip duty={d} role="conductor" what="The bus QR appears here once you have a trip for today." />)}</QueryState>
          )
        }
      </QueryState>
    </Screen>
  );
}

async function shareQrPng(svgRef: { toDataURL?: (cb: (b64: string) => void) => void } | null, name: string) {
  if (!svgRef?.toDataURL) throw new Error("The code is not ready yet.");
  const base64 = await new Promise<string>((resolve) => svgRef.toDataURL!((b) => resolve(b)));
  const file = new File(Paths.cache, `${name}.png`);
  if (file.exists) file.delete();
  file.create();
  file.write(base64, { encoding: "base64" });
  if (Platform.OS === "android") {
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", { data: file.contentUri, type: "image/png", flags: 1 });
  } else {
    await Share.share({ url: file.uri, title: name });
  }
}

function BusQr({ trip }: { trip: DutyTrip }) {
  const { colors } = useTheme();
  const [view, setView] = useState<View3>("LIVE");
  const [full, setFull] = useState(false);
  const posterRef = useRef<any>(null);
  const bus = trip.bus;
  const staticPayload = JSON.stringify({ type: "BUS_QR", busId: bus.id, busNumber: bus.busNumber, registrationNo: bus.registrationNo });

  const share = async (ref: any, name: string) => {
    try {
      await shareQrPng(ref, name);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not share the image.", "error");
    }
  };

  return (
    <>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" style={[TYPE.pageTitle, { color: colors.foreground }]}>Bus door QR</Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Students scan this code with their phone to check in.</Text>
      </View>
      <Segmented<View3>
        value={view}
        onChange={setView}
        options={[
          { value: "LIVE", label: "Live screen" },
          { value: "POSTER", label: "Door poster" },
          { value: "SEATS", label: `Seat QRs (${bus.capacity})` },
        ]}
      />

      {view === "LIVE" ? (
        <>
          <Button variant="secondary" label="Full screen" icon={<Maximize2 size={16} color={colors.foreground} />} onPress={() => setFull(true)} />
          <LiveCode trip={trip} />
          <Modal visible={full} animationType="fade" onRequestClose={() => setFull(false)} supportedOrientations={["portrait", "landscape"]}>
            <FullScreen onClose={() => setFull(false)}>
              <LiveCode trip={trip} big />
            </FullScreen>
          </Modal>
        </>
      ) : view === "POSTER" ? (
        <>
          <View style={styles.poster} accessibilityLabel={`Door poster for Bus ${bus.busNumber}`}>
            <Text style={styles.posterKicker}>CampusFleet · Door check-in (backup)</Text>
            <Text style={styles.posterBus}>{`Bus ${bus.busNumber}`}</Text>
            {bus.registrationNo ? <Text style={styles.posterReg}>{`Reg. ${bus.registrationNo}`}</Text> : null}
            {trip.route?.name ? <Text style={styles.posterRoute}>{`Route: ${trip.route.name}`}</Text> : null}
            <View style={styles.qrWhite}>
              <QRCode value={staticPayload} size={240} ecl="H" color="#000000" backgroundColor="#ffffff" quietZone={12} getRef={(r) => (posterRef.current = r)} />
            </View>
            <View style={styles.howTo}>
              <Text style={styles.howTitle}>How to board</Text>
              {["Open the CampusFleet app on your phone.", "Point your camera at this QR code.", "Your attendance is saved and your seat shows Boarded."].map((t, i) => (
                <Text key={i} style={styles.howStep}>{`${i + 1}. ${t}`}</Text>
              ))}
            </View>
          </View>
          <Button label={Platform.OS === "ios" ? "Share or print" : "Open image to print or share"} icon={<Share2 size={16} color={colors.primaryForeground} />} onPress={() => void share(posterRef.current, `Bus_${bus.busNumber}_Door_QR`)} />
        </>
      ) : (
        <SeatSheet trip={trip} onShare={share} />
      )}
    </>
  );
}

function LiveCode({ trip, big = false }: { trip: DutyTrip; big?: boolean }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const q = useRollingToken(trip.bus.id, true);
  const size = Math.min(big ? Math.min(width, height) - 120 : Math.min(width - 96, 300), 520);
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
          <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>{`Bus ${trip.bus.busNumber}`}</Text>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{[trip.bus.registrationNo, trip.route?.name].filter(Boolean).join(" · ")}</Text>
          {/* QR stays black on white in every theme so phone cameras can read it. */}
          <View style={styles.qrWhite} accessible accessibilityRole="image" accessibilityLabel={`Check-in code for Bus ${trip.bus.busNumber}`}>
            <QRCode value={t.payload.qrPayloadString} size={size} ecl="M" color="#000000" backgroundColor="#ffffff" />
          </View>
          <View style={styles.liveHint}>
            <Clock size={14} color={colors.mutedForeground} />
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{`New code every ${t.payload.stepSeconds} s, so screenshots do not work.`}</Text>
          </View>
          <View style={styles.liveHint}>
            <ShieldCheck size={14} color={colors.success} />
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Point the phone camera straight at this screen.</Text>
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

function SeatSheet({ trip, onShare }: { trip: DutyTrip; onShare: (ref: any, name: string) => Promise<void> }) {
  const { colors } = useTheme();
  const refs = useRef<Record<number, any>>({});
  const seats = Array.from({ length: Math.max(0, trip.bus.capacity) }, (_, i) => i + 1);
  if (!seats.length) return <Alert tone="warning">This bus has no seat count set. Ask the transport office to add it.</Alert>;
  return (
    <Card>
      <WithInfo label="Seat QR stickers" info={{ text: "Backup codes for the depot team to print and stick on each seat back, for when the door screen is off." }}>
        <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>Seat QR stickers</Text>
      </WithInfo>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Tap a code to share or print it.</Text>
      <View style={styles.seatGrid}>
        {seats.map((n) => (
          <View key={n} style={[styles.seatCard, { borderColor: colors.border, backgroundColor: colors.subtle }]}>
            <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>{`Seat ${n}`}</Text>
            <View style={[styles.qrWhite, { padding: 6 }]} accessible accessibilityRole="image" accessibilityLabel={`Seat ${n} code`}>
              <QRCode
                value={JSON.stringify({ type: "SEAT_QR", busId: trip.bus.id, seatId: n, busNumber: trip.bus.busNumber })}
                size={88}
                ecl="H"
                color="#000000"
                backgroundColor="#ffffff"
                getRef={(r) => (refs.current[n] = r)}
              />
            </View>
            <Button variant="ghost" label="Share" accessibilityLabel={`Share seat ${n} code`} onPress={() => void onShare(refs.current[n], `Bus_${trip.bus.busNumber}_Seat_${n}_QR`)} />
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  qrWhite: { backgroundColor: "#ffffff", padding: 12, borderRadius: RADII.card },
  liveHint: { flexDirection: "row", alignItems: "center", gap: 6 },
  poster: { backgroundColor: "#ffffff", borderWidth: 2, borderColor: "#000000", borderRadius: RADII.card, padding: SPACING.xl, alignItems: "center", gap: SPACING.sm },
  posterKicker: { fontSize: 12, fontWeight: "600", color: "#404040" },
  posterBus: { fontSize: 34, fontWeight: "800", color: "#000000" },
  posterReg: { fontSize: 12, fontWeight: "700", color: "#ffffff", backgroundColor: "#000000", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8, overflow: "hidden" },
  posterRoute: { fontSize: 14, fontWeight: "500", color: "#404040" },
  howTo: { alignSelf: "stretch", backgroundColor: "#f5f5f5", borderRadius: RADII.control, padding: SPACING.md, gap: 4 },
  howTitle: { fontSize: 14, fontWeight: "700", color: "#000000" },
  howStep: { fontSize: 14, color: "#262626" },
  seatGrid: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm, justifyContent: "center" },
  seatCard: { width: 136, borderWidth: 1, borderRadius: RADII.control, padding: SPACING.sm, alignItems: "center", gap: 4 },
});
