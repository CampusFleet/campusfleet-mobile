/**
 * Boarding (web /portal/qr, /portal/qr/show, /portal/qr/scan). Rules and copy: platform docs/BOARDING_LAYERS.md.
 *
 * - PassHubScreen "How to board": the methods that work for this student now, from GET /api/students/boarding-options:
 *   "Mark me on the bus" (GPS check-in) first, Face ID only when it runs on the student's bus, RFID, the ESP32 bus
 *   door screen. Then "If that does not work": the conductor's live QR (scanner) and the bus pass, always shown
 *   (also offline or when the options do not load).
 * - PassShowScreen: the rotating, server-signed bus pass. Always available (not a switchable method). The colour
 *   changes every second, is the same on every student's card and matches the conductor's Scan button; the clock
 *   shows it is live. Shows bus and seat. The pass (photo, name, bus, last code) is in the persisted cache, so it
 *   opens offline with an honest "offline" notice.
 * - PassScanScreen: scanner for live check-in QRs (conductor's phone, transport manager's campus QR, bus door
 *   screen). Always available; retired door posters and seat stickers are refused on the phone.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import QRCode from "react-native-qrcode-svg";
import { CheckCircle2, CloudOff, CreditCard, LocateFixed, QrCode, RefreshCw, ScanFace, ScanLine, ScanQrCode, UserCheck } from "lucide-react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, isApiError } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Screen, SectionTitle, Skeleton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { InterCampusInvites } from "@/features/shared/InterCampusInvites";
import { rideKeys } from "@/features/shared/commute/api";
import { Avatar, CardHeader, useNow } from "@/features/shared/ui";
import { useBoardWithQr, useBoardingOptions, useGpsCheckIn, usePassToken, useStudentMe } from "./api";
import { BOARDING_COPY as COPY, boardedTitle, passBusLine, refusalText, type Boarded } from "./boarding";
import { RfidLinkCard } from "./components/RfidLinkCard";
import { PASS_TEXT, clockOffsetMs, colourAt, passQrValue, passStillValid } from "./pass";

const successHaptic = () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
const errorHaptic = () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});

export function PassHubScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const options = useBoardingOptions();
  const o = options.data;
  const shown = o ? [o.methods.gps, o.methods.faceIdOnMyBus, o.methods.rfid, o.methods.esp32].filter(Boolean).length : null;
  return (
    <Screen onRefresh={() => options.refetch()}>
      <InterCampusInvites />
      <RfidLinkCard />
      <QueryState query={options} skeleton={<Skeleton lines={2} height={110} />}>
        {(d) => (
          <>
            {d.methods.gps ? (
              // A new shift (or bus) starts with a fresh card, not yesterday's result.
              <GpsCheckInCard key={`${d.bus?.busNumber ?? ""}|${d.bus?.shiftName ?? ""}|${d.bus?.departs ?? ""}`} myBus={d.bus?.busNumber ?? null} />
            ) : null}
            {d.methods.faceIdOnMyBus ? (
              <>
                <Method icon={<ScanFace size={22} color={colors.primary} />} title={COPY.faceIdTitle} text={COPY.faceIdBody} />
                <BusFaceScanCard />
              </>
            ) : null}
            {d.methods.rfid ? <Method icon={<CreditCard size={22} color={colors.primary} />} title={COPY.rfidTitle} text={COPY.rfidBody} /> : null}
            {d.methods.esp32 ? (
              <Method
                icon={<ScanLine size={22} color={colors.primary} />}
                title={COPY.esp32Title}
                text={COPY.esp32Body}
                action={
                  <Button
                    variant={d.methods.gps ? "secondary" : "primary"}
                    label={COPY.openScanner}
                    icon={<ScanQrCode size={16} color={d.methods.gps ? colors.foreground : colors.primaryForeground} />}
                    onPress={() => router.push(to("qr/scan"))}
                  />
                }
              />
            ) : null}
          </>
        )}
      </QueryState>
      {shown === 0 ? null : <SectionTitle>{COPY.fallbackTitle}</SectionTitle>}
      <Method
        icon={<ScanQrCode size={22} color={colors.mutedForeground} />}
        title={COPY.crewQrTitle}
        text={COPY.crewQrBody}
        action={
          <Button
            variant="secondary"
            label={COPY.openScanner}
            icon={<ScanQrCode size={16} color={colors.foreground} />}
            onPress={() => router.push(to("qr/scan"))}
            accessibilityHint="Opens the scanner for the conductor's live QR"
          />
        }
      />
      <Method
        icon={<UserCheck size={22} color={colors.mutedForeground} />}
        title={COPY.passTitle}
        text={COPY.passBody}
        action={
          <Button
            variant={shown === 0 ? "primary" : "secondary"}
            label={COPY.passTitle}
            icon={<QrCode size={16} color={shown === 0 ? colors.primaryForeground : colors.foreground} />}
            onPress={() => router.push(to("qr/show"))}
          />
        }
      />
    </Screen>
  );
}

function Method({ icon, title, text, action }: { icon: React.ReactNode; title: string; text: string; action?: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Card>
      <CardHeader icon={icon} title={title} />
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{text}</Text>
      {action}
    </Card>
  );
}

/** Success line used by the GPS card and the scanner: "You're on Bus 37 · Seat 14", shift name under it. */
function BoardedHeader({ result }: { result: Boarded }) {
  const { colors } = useTheme();
  return <CardHeader icon={<CheckCircle2 size={22} color={colors.success} />} title={boardedTitle(result)} subtitle={result.shiftName} />;
}

/** Layer 1, the default: "Mark me on the bus" checks the phone's location against the bus's live GPS. */
function GpsCheckInCard({ myBus }: { myBus: string | null }) {
  const { colors } = useTheme();
  const gps = useGpsCheckIn();
  const r = gps.data;
  if (r?.ok) {
    return (
      <Card>
        <BoardedHeader result={r} />
      </Card>
    );
  }
  const problem = r ? refusalText(r, myBus) : gps.error ? gps.error.message : null;
  const settingsOnly = Boolean(r && r.code === "LOCATION_NEEDED" && r.canAskAgain === false);
  return (
    <Card>
      <CardHeader icon={<LocateFixed size={22} color={colors.primary} />} title={COPY.gpsTitle} />
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{COPY.gpsBody}</Text>
      {problem && !gps.isPending ? <Alert tone="warning">{problem}</Alert> : null}
      <Button
        size="lg"
        label={gps.isPending ? COPY.gpsChecking : COPY.gpsButton}
        loading={gps.isPending}
        onPress={() => gps.mutate(undefined, { onSuccess: (res) => (res.ok ? successHaptic() : undefined) })}
      />
      {settingsOnly ? <Button variant="secondary" label="Open settings" onPress={() => void Linking.openSettings()} /> : null}
    </Card>
  );
}

/** "Scan my face on the bus" (web: BusFaceScan): the bus recorder takes the picture and matches only this student. */
function BusFaceScanCard() {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const [fails, setFails] = useState(0);
  const scan = useMutation({
    mutationFn: async () => {
      let coords: { latitude: number; longitude: number } | null = null;
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.granted) {
          const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          coords = { latitude: p.coords.latitude, longitude: p.coords.longitude };
        }
      } catch {
        /* the server explains when location is needed */
      }
      return api.post<{ busNumber?: number | null; seatNumber?: string | null; alreadyBoarded?: boolean }>("/api/students/bus-face-scan", coords ?? {});
    },
    onSuccess: () => {
      successHaptic();
      void qc.invalidateQueries({ queryKey: rideKeys.live("student") });
    },
    onError: () => setFails((n) => n + 1),
  });
  if (scan.isSuccess) {
    const d = scan.data;
    return (
      <Card>
        <CardHeader
          icon={<CheckCircle2 size={22} color={colors.success} />}
          title={d.alreadyBoarded ? "You are already on board" : "You are on board"}
          subtitle={`${d.busNumber != null ? `Bus ${d.busNumber}` : "Your bus"} · ${d.seatNumber ? `Seat ${d.seatNumber}` : "Seat not set"}`}
        />
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader icon={<ScanFace size={22} color={colors.primary} />} title="Scan my face on the bus" subtitle="Stand on the mark · Look up at the camera · Hold still" />
      {scan.isError ? <Alert tone="warning">{scan.error.message}</Alert> : null}
      {fails >= 3 ? (
        <Alert tone="info">After 3 tries, use another way to board: show your bus pass to the conductor.</Alert>
      ) : (
        <Button
          size="lg"
          label={scan.isPending ? "Look up at the camera…" : fails ? "Try again" : "I'm in front of the camera"}
          loading={scan.isPending}
          onPress={() => scan.mutate()}
        />
      )}
    </Card>
  );
}

export function PassShowScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const token = usePassToken();
  const me = useStudentMe();
  const now = useNow(250);
  const d = token.data;
  const offset = useMemo(() => (d?.colours ? clockOffsetMs(d.colours.serverNow, d.sentAt, d.receivedAt) : 0), [d]);
  const colour = colourAt(d?.colours, now, offset);
  const valid = d ? passStillValid(d.pass.window, now, offset) : false;
  const live = Boolean(d && colour && valid);
  const offline = Boolean(d && (token.isError || token.fetchStatus === "paused") && !valid);
  const secondsLeft = d ? Math.max(0, Math.ceil((d.receivedAt + d.pass.refreshInMs - now) / 1000)) : 0;
  const serverNow = now - offset;
  const clock = `${new Date(serverNow).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })} · ${new Date(serverNow)
    .toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" })
    .replace(",", "")}`;
  const name = me.data?.fullName || user?.fullName || null;
  const fg = live ? PASS_TEXT : colors.foreground;
  const sub = live ? PASS_TEXT : colors.mutedForeground;
  const busLine = passBusLine(d?.bus);

  return (
    <Screen onRefresh={() => Promise.all([token.refetch(), me.refetch()])}>
      {offline ? (
        <Alert tone="warning" title="You are offline">
          This is your last saved pass. Its code may be out of date, so the conductor can check you in from the passenger list using your photo. It refreshes when you are back online.
        </Alert>
      ) : null}
      {token.isError && !d ? (
        <Alert tone={isApiError(token.error) && token.error.offline ? "warning" : "danger"} title="Pass not loaded">
          {`${token.error.message} Trying again…`}
        </Alert>
      ) : null}
      <Card style={[styles.pass, live ? { backgroundColor: colour!, borderColor: "transparent" } : null]}>
        <View style={styles.passTop}>
          <Text style={[TYPE.sectionTitle, { color: fg }]} accessibilityRole="header">
            Bus pass
          </Text>
          {live ? (
            <View style={styles.validPill} accessibilityLabel={`Valid, ${clock}`}>
              <View style={[styles.liveDot, { backgroundColor: "#0a7552" }]} />
              <Text style={[TYPE.labelStrong, { color: PASS_TEXT, fontVariant: ["tabular-nums"] }]}>Valid · {clock}</Text>
            </View>
          ) : d ? (
            <Badge tone="amber" icon={<CloudOff size={12} color={colors.warning} />}>
              {offline ? "Offline" : "Reconnecting…"}
            </Badge>
          ) : token.isError ? (
            <Badge tone="red">Not loaded</Badge>
          ) : (
            <Badge>Loading</Badge>
          )}
        </View>
        <Avatar name={name} photoUrl={me.data?.photoUrl} size={88} style={{ borderWidth: 2, borderColor: colors.success }} />
        <View style={styles.qrBox} accessibilityLabel="Your boarding QR code" accessible>
          {d ? <QRCode value={passQrValue(d.pass)} size={220} ecl="M" backgroundColor="#ffffff" color="#000000" /> : <Skeleton lines={1} height={220} />}
        </View>
        {d && !offline ? (
          <View style={{ width: "100%", gap: 6 }}>
            <View style={styles.row}>
              <RefreshCw size={14} color={sub} />
              <Text style={[TYPE.labelStrong, { color: sub }]}>New code in {secondsLeft}s</Text>
            </View>
            <View style={[styles.bar, { backgroundColor: "rgba(0,0,0,0.1)" }]}>
              <View style={[styles.barFill, { width: `${Math.min(100, (secondsLeft / 60) * 100)}%` }]} />
            </View>
          </View>
        ) : null}
        <View style={{ alignItems: "center" }}>
          <Text style={[TYPE.pageTitle, { color: fg }]} numberOfLines={1}>
            {name || "Name not set"}
          </Text>
          <Text style={[TYPE.body, { color: sub }]}>Student ID: {me.data?.studentIdCode || "Not set"}</Text>
        </View>
        {d ? (
          <View style={[styles.busBox, { backgroundColor: live ? "rgba(255,255,255,0.7)" : colors.subtle }]}>
            {busLine ? (
              <>
                <Text style={[TYPE.label, { color: fg }]}>Assigned bus</Text>
                <Text style={[styles.busNo, { color: fg }]}>{busLine}</Text>
                {d.bus?.shiftName ? <Text style={[TYPE.body, { color: fg }]}>{d.bus.shiftName}</Text> : null}
              </>
            ) : (
              <Text style={[TYPE.bodyStrong, { color: fg }]}>No bus booked today</Text>
            )}
          </View>
        ) : null}
        <Text style={[TYPE.body, { color: sub, textAlign: "center" }]}>
          {"Show this to the conductor. The colour changes every second and matches the conductor's Scan button; a screenshot does not."}
        </Text>
      </Card>
      <Text style={[TYPE.label, styles.staffCheck, { color: colors.mutedForeground }]}>{COPY.passStaffCheck}</Text>
      <RfidLinkCard />
    </Screen>
  );
}

export function PassScanScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const options = useBoardingOptions();
  const [perm, requestPerm] = useCameraPermissions();
  const board = useBoardWithQr();
  const busy = useRef(false);
  const r = board.data;

  useEffect(() => {
    if (perm && !perm.granted && perm.canAskAgain) void requestPerm();
  }, [perm, requestPerm]);

  if (!perm) return <Screen><Skeleton lines={1} height={320} /></Screen>;
  if (!perm.granted) {
    return (
      <Screen>
        <Card>
          <EmptyState
            icon={<ScanLine size={24} color={colors.mutedForeground} />}
            title="Camera permission needed"
            description={`Allow the camera to scan a check-in QR. ${COPY.scanHint}`}
            action={
              <Button
                label={perm.canAskAgain ? "Allow camera" : "Open settings"}
                onPress={() => (perm.canAskAgain ? void requestPerm() : void Linking.openSettings())}
              />
            }
          />
        </Card>
      </Screen>
    );
  }
  return (
    <View style={[styles.fill, { backgroundColor: "#000" }]}>
      {!r?.ok ? (
        <CameraView
          style={styles.fill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={({ data }) => {
            if (busy.current || board.isPending) return;
            busy.current = true;
            board.mutate(data, {
              onSuccess: (res) => (res.ok ? successHaptic() : errorHaptic()),
              onError: errorHaptic,
              onSettled: () => {
                setTimeout(() => (busy.current = false), 2500);
              },
            });
          }}
        />
      ) : null}
      <View style={[styles.scanPanel, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {board.isPending ? (
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Checking you in…</Text>
        ) : r?.ok ? (
          <BoardedHeader result={r} />
        ) : r ? (
          <Alert tone="danger">{refusalText(r, options.data?.bus?.busNumber ?? null)}</Alert>
        ) : board.error ? (
          <Alert tone="danger">{board.error.message}</Alert>
        ) : (
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{COPY.scanHint}</Text>
        )}
        {r?.ok ? (
          <Button label="Go to My Commute" onPress={() => router.replace(to(""))} />
        ) : (
          <Button variant="secondary" label="Show my bus pass instead" onPress={() => router.push(to("qr/show"))} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  pass: { alignItems: "center", gap: SPACING.lg, maxWidth: 420, width: "100%", alignSelf: "center" },
  passTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", width: "100%", gap: SPACING.sm },
  validPill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, minHeight: 28, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.7)" },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  qrBox: { backgroundColor: "#ffffff", padding: 16, borderRadius: RADII.card, alignItems: "center", justifyContent: "center", minWidth: 252, minHeight: 252 },
  bar: { height: 4, borderRadius: 2, overflow: "hidden", width: "100%" },
  barFill: { height: 4, backgroundColor: "rgba(0,0,0,0.6)" },
  busBox: { width: "100%", borderRadius: RADII.control, paddingHorizontal: 12, paddingVertical: 8 },
  busNo: { fontSize: 26, fontWeight: "800", lineHeight: 32, fontVariant: ["tabular-nums"] },
  staffCheck: { textAlign: "center", maxWidth: 420, alignSelf: "center" },
  scanPanel: { position: "absolute", left: SPACING.lg, right: SPACING.lg, bottom: SPACING.xxl, padding: SPACING.lg, borderRadius: RADII.card, borderWidth: 1, gap: SPACING.md, maxWidth: 680, alignSelf: "center" },
});
