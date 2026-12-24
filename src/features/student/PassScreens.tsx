/**
 * Boarding (web /portal/qr, /portal/qr/show, /portal/qr/scan).
 *
 * - PassHubScreen: one card per boarding method the transport office has switched on (validation_locks);
 *   nothing for a method that is off. The bus pass is always offered as the fallback.
 * - PassShowScreen: the rotating, server-signed bus pass. Always available (not a switchable method). The colour
 *   changes every second and matches the conductor's Scan button; the clock shows it is live. The pass (photo,
 *   name, bus, last code) is in the persisted cache, so it opens offline with an honest "offline" notice.
 * - PassScanScreen: the student scans the bus door/seat QR, only when the policy allows it (staticQr).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import QRCode from "react-native-qrcode-svg";
import { CheckCircle2, CloudOff, CreditCard, QrCode, RefreshCw, ScanFace, ScanLine, UserCheck } from "lucide-react-native";
import { useMutation } from "@tanstack/react-query";
import { api, isApiError } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Screen, Skeleton, WithInfo } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { InterCampusInvites } from "@/features/shared/InterCampusInvites";
import { useBoardingPolicy } from "@/features/shared/api";
import { rideKeys } from "@/features/shared/commute/api";
import { Avatar, CardHeader, useNow } from "@/features/shared/ui";
import { usePassToken, useStudentMe } from "./api";
import { PASS_TEXT, clockOffsetMs, colourAt, parseBusQr, passQrValue, passStillValid } from "./pass";
import { useQueryClient } from "@tanstack/react-query";

export function PassHubScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const policy = useBoardingPolicy();
  return (
    <Screen onRefresh={() => policy.refetch()}>
      <InterCampusInvites />
      <QueryState query={policy} skeleton={<Skeleton lines={3} height={110} />}>
        {(locks) => {
          const count = [locks.faceId, locks.staticQr, locks.rfid].filter(Boolean).length;
          return (
            <>
              {count > 1 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Use whichever is easiest at your bus.</Text> : null}
              {locks.faceId ? (
                <>
                  <Method icon={<ScanFace size={22} color={colors.primary} />} title="Face ID at the door" text="Look at the camera above the door as you get on. Nothing to show or scan." />
                  <BusFaceScanCard />
                </>
              ) : null}
              {locks.staticQr ? (
                <Method
                  icon={<ScanLine size={22} color={colors.primary} />}
                  title="Scan the bus QR"
                  text="Scan the QR on the bus door or your seat with your phone."
                  action={<Button label="Open scanner" onPress={() => router.push(to("qr/scan"))} />}
                />
              ) : null}
              {locks.rfid ? <Method icon={<CreditCard size={22} color={colors.primary} />} title="Tap your RFID card" text="Tap your campus card on the reader at the bus door." /> : null}
              <Method
                icon={<UserCheck size={22} color={colors.mutedForeground} />}
                title={count ? "If that does not work" : "Conductor check-in"}
                text="The conductor can check you in from the passenger list using your pass photo. Or show your bus pass to the conductor or a transport manager."
                action={<Button variant={count ? "secondary" : "primary"} label="Show my bus pass" icon={<QrCode size={16} color={count ? colors.foreground : colors.primaryForeground} />} onPress={() => router.push(to("qr/show"))} />}
              />
            </>
          );
        }}
      </QueryState>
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
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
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
          <WithInfo
            label="Bus pass"
            info={{ text: "The colour changes every second and matches the conductor's Scan button, so a screenshot does not work." }}
          >
            <Text style={[TYPE.sectionTitle, { color: fg }]} accessibilityRole="header">
              Bus pass
            </Text>
          </WithInfo>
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
            {d.bus?.busNumber != null ? (
              <>
                <Text style={[TYPE.label, { color: fg }]}>Assigned bus</Text>
                <Text style={[styles.busNo, { color: fg }]}>Bus {d.bus.busNumber}</Text>
                {d.bus.shiftName ? <Text style={[TYPE.body, { color: fg }]}>{d.bus.shiftName}</Text> : null}
              </>
            ) : (
              <Text style={[TYPE.bodyStrong, { color: fg }]}>No bus booked today</Text>
            )}
          </View>
        ) : null}
        <Text style={[TYPE.body, { color: sub, textAlign: "center" }]}>
          Show this to the conductor.
        </Text>
      </Card>
    </Screen>
  );
}

export function PassScanScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const qc = useQueryClient();
  const policy = useBoardingPolicy();
  const [perm, requestPerm] = useCameraPermissions();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const busy = useRef(false);

  const board = useMutation({
    mutationFn: async (raw: string) => {
      const parsed = parseBusQr(raw);
      if (!parsed.ok) throw new Error(parsed.error);
      let coords: { latitude: number; longitude: number } | null = null;
      try {
        const lp = await Location.requestForegroundPermissionsAsync();
        if (lp.granted) {
          const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          coords = { latitude: p.coords.latitude, longitude: p.coords.longitude };
        }
      } catch {
        /* GPS is optional; the server decides */
      }
      const { busId, seatId, rollingPayload, rollingToken } = parsed.qr;
      return api.post<{ message?: string; seatId?: string }>("/api/students/board-self-service", {
        busId,
        seatId,
        rollingPayload,
        rollingToken,
        ...(coords ? coords : {}),
      });
    },
    onSuccess: (d) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setResult({ ok: true, text: d.seatId ? `You are on board. Your seat is ${d.seatId}.` : d.message || "You are checked in. Welcome on board!" });
      void qc.invalidateQueries({ queryKey: rideKeys.live("student") });
    },
    onError: (e) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setResult({ ok: false, text: e instanceof Error ? e.message : "Could not check you in. Try again." });
    },
    onSettled: () => {
      setTimeout(() => (busy.current = false), 2500);
    },
  });

  useEffect(() => {
    if (perm && !perm.granted && perm.canAskAgain) void requestPerm();
  }, [perm, requestPerm]);

  if (policy.data && !policy.data.staticQr) {
    return (
      <Screen>
        <Card>
          <EmptyState
            icon={<ScanLine size={24} color={colors.mutedForeground} />}
            title="Bus QR scanning is off"
            description="Your transport office has not switched on scanning the bus door QR with your phone. Use one of the other boarding methods."
            action={<Button label="See how to board" onPress={() => router.replace(to("qr"))} />}
          />
        </Card>
      </Screen>
    );
  }
  if (!perm) return <Screen><Skeleton lines={1} height={320} /></Screen>;
  if (!perm.granted) {
    return (
      <Screen>
        <Card>
          <EmptyState
            icon={<ScanLine size={24} color={colors.mutedForeground} />}
            title="Camera permission needed"
            description="Allow the camera to scan the QR code on the bus door or your seat."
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
      {!result?.ok ? (
        <CameraView
          style={styles.fill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={({ data }) => {
            if (busy.current || board.isPending) return;
            busy.current = true;
            setResult(null);
            board.mutate(data);
          }}
        />
      ) : null}
      <View style={[styles.scanPanel, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {board.isPending ? (
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Checking you in…</Text>
        ) : result ? (
          <Alert tone={result.ok ? "success" : "danger"}>{result.text}</Alert>
        ) : (
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Point the camera at the QR on the bus door or your seat.</Text>
        )}
        {result?.ok ? (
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
  busNo: { fontSize: 30, fontWeight: "800", lineHeight: 36, fontVariant: ["tabular-nums"] },
  scanPanel: { position: "absolute", left: SPACING.lg, right: SPACING.lg, bottom: SPACING.xxl, padding: SPACING.lg, borderRadius: RADII.card, borderWidth: 1, gap: SPACING.md, maxWidth: 680, alignSelf: "center" },
});
