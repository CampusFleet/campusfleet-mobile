/**
 * Bus pass scanner (web QRPassScanner + useQrPassScanner + QRIdentityCheck), native camera via expo-camera.
 *
 * Step 1: scan the pass (or type the student ID) → POST /api/boarding/scan PREVIEW_VERIFY.
 * Step 2: compare the face with the photo on file → CONFIRM_BOARDING (or "Hold seat" with a trip, or "Not a match").
 * Without `trip` (manager /scan) no trip is sent: the server boards the student on their own booking today and
 * the check shows their bus and fee status. Passes are never verified on the phone.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { useIsFocused } from "expo-router";
import { Camera, CheckCircle2, Footprints, ShieldAlert, UserX } from "lucide-react-native";
import { Alert, Badge, Button, Card, Field, Input, Segmented, SectionTitle } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { postBoardingScan, postRoamingHold, usePassColourFeed } from "../api";
import { FEE_STATUS, busLabel } from "../format";
import { colourAt, resultFromFailure, type ScanResult } from "../logic";
import { AuthImage, Body, Muted } from "./kit";

const PASS_TEXT = "#111827";


export interface ScanTrip {
  tripId: string;
  busId: number;
  busNumber: string | number;
}

interface Pending {
  raw: string;
  student: { id?: string; fullName: string; studentIdCode?: string; photoUrl?: string; department?: string; semester?: string | number; paymentStatus?: string };
  booking: { seatNumber?: string | null; passengerType?: string; mergeStopName?: string };
  bus: { busNumber?: string | null } | null;
}


export function PassScanner({ trip }: { trip?: ScanTrip }) {
  const { colors } = useTheme();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [mode, setMode] = useState<"CAMERA" | "MANUAL">("CAMERA");
  const [cameraOn, setCameraOn] = useState(false);
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const colours = usePassColourFeed();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!focused) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [focused]);
  const colour = colourAt(colours.data?.feed, now, colours.data?.offsetMs ?? 0);
  const tripBody = trip ? { tripId: trip.tripId, busId: trip.busId } : {};
  const stamp = () => new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", second: "2-digit" });

  const verify = useCallback(
    async (raw: string) => {
      const code = raw.trim();
      if (!code || busy || pending) return;
      const t = Date.now();
      if (last.current.code === code && t - last.current.at < 2500) return;
      last.current = { code, at: t };
      setBusy(true);
      setResult(null);
      try {
        const r = await postBoardingScan({ action: "PREVIEW_VERIFY", qrData: code, ...tripBody });
        if (!r.ok) {
          const res = resultFromFailure(r.data, "This pass could not be verified. Do not let the student board on it.");
          void Haptics.notificationAsync(res.status === "DUPLICATE" ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Error).catch(() => {});
          setResult(res);
          return;
        }
        void Haptics.selectionAsync().catch(() => {});
        setPending({ raw: code, student: r.data.student || { fullName: "Student" }, booking: r.data.booking || {}, bus: r.data.bus || null });
      } catch (e) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setResult({ status: "REJECTED", message: e instanceof Error ? e.message : "Could not reach the server. Check the connection and scan again.", at: stamp() });
      } finally {
        setBusy(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy, pending, trip?.tripId, trip?.busId]
  );

  const finishBoarded = (p: Pending, confirmedBus: string | null) => {
    const standing = p.booking.passengerType === "STANDING_TILL_MERGE";
    const onBus = !trip && confirmedBus ? ` on ${busLabel(confirmedBus)}` : "";
    const seat = p.booking.seatNumber || "";
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setResult({
      status: "APPROVED",
      studentName: p.student.fullName,
      seat: standing ? "Standing" : seat || undefined,
      message: standing ? `Boarded${onBus}. Standing until ${p.booking.mergeStopName || "the merge stop"}.` : seat ? `Boarded${onBus}. Seat ${seat}.` : `Boarded${onBus}. No seat yet.`,
      at: stamp(),
    });
    setPending(null);
    setManual("");
  };

  const confirm = async () => {
    if (!pending) return;
    const p = pending;
    setBusy(true);
    try {
      const r = await postBoardingScan({ action: "CONFIRM_BOARDING", qrData: p.raw, ...tripBody });
      if (!r.ok) {
        const res =
          r.data?.code === "ALREADY_BOARDED" || r.data?.status === "DUPLICATE"
            ? { status: "DUPLICATE" as const, studentName: p.student.fullName, message: `Already boarded: ${p.student.fullName} was checked in earlier. This scan was not counted.`, at: stamp() }
            : resultFromFailure(r.data, "Could not save the boarding. Scan again or mark the student on the passenger list.");
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setResult(res);
        setPending(null);
        return;
      }
      finishBoarded(p, r.data?.bus?.busNumber ?? p.bus?.busNumber ?? null);
    } catch {
      setResult({ status: "REJECTED", message: "No connection. Check the network and scan again, or mark the student on the passenger list.", at: stamp() });
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  const hold = async () => {
    if (!pending || !trip || !pending.student.id) return confirm();
    const p = pending;
    setBusy(true);
    let held = false;
    try {
      await postRoamingHold({ studentId: p.student.id!, tripId: trip.tripId, busId: trip.busId });
      held = true;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setResult({
        status: "APPROVED",
        studentName: p.student.fullName,
        seat: p.booking.seatNumber || undefined,
        message: `Seat held. ${p.student.fullName} can walk around campus without leaving a bag on the seat. Their phone rings when the bus is about to leave.`,
        at: stamp(),
      });
      setPending(null);
      setManual("");
    } catch {
      // Same as the web: when the hold fails, board normally (below).
    } finally {
      setBusy(false);
    }
    if (!held) await confirm();
  };

  const reject = () => {
    if (!pending) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    setResult({ status: "REJECTED", studentName: pending.student.fullName, message: `Not allowed to board: the face does not match the photo on file for ${pending.student.fullName}.`, at: stamp() });
    setPending(null);
    setManual("");
  };

  const scanning = mode === "CAMERA" && cameraOn && focused && !pending && permission?.granted;

  return (
    <View style={{ gap: 16 }}>
      {pending ? (
        <IdentityCheck pending={pending} busy={busy} showToday={!trip} onConfirm={confirm} onHold={trip ? hold : undefined} onReject={reject} />
      ) : (
        <>
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: "CAMERA", label: "Camera" },
              { value: "MANUAL", label: "Type code" },
            ]}
          />
          {mode === "CAMERA" ? (
            <Card>
              {!permission ? null : !permission.granted ? (
                <>
                  <Body>Allow the camera to scan bus passes.</Body>
                  <Button label={permission.canAskAgain ? "Allow camera" : "Camera blocked: use Type code"} disabled={!permission.canAskAgain} onPress={() => void requestPermission()} icon={<Camera size={18} color={colors.primaryForeground} />} />
                </>
              ) : scanning ? (
                <>
                  <View style={[styles.camera, { borderColor: colour ?? colors.border }]}>
                    <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={busy ? undefined : (r) => void verify(r.data)} />
                    <View pointerEvents="none" style={[styles.frame, { borderColor: "#ffffff" }]} />
                  </View>
                  <Muted>{busy ? "Checking the pass…" : "Point the camera at the student's bus pass."}</Muted>
                  <Button variant="secondary" label="Stop camera" onPress={() => setCameraOn(false)} />
                </>
              ) : (
                <Button
                  size="lg"
                  accessibilityLabel="Start camera"
                  icon={<Camera size={20} color={colour ? PASS_TEXT : colors.primaryForeground} />}
                  onPress={() => setCameraOn(true)}
                  style={colour ? { backgroundColor: colour, borderColor: colour } : undefined}
                >
                  <Text style={[TYPE.bodyStrong, { fontSize: 16, color: colour ? PASS_TEXT : colors.primaryForeground }]}>Start camera</Text>
                </Button>
              )}
              <ColourNote colour={colour} />
            </Card>
          ) : (
            <Card>
              <Field label="Student ID or pass code">
                <Input value={manual} onChangeText={setManual} autoCapitalize="characters" autoCorrect={false} returnKeyType="go" onSubmitEditing={() => void verify(manual)} placeholder="e.g. 23BCS1042" />
              </Field>
              <Button
                size="lg"
                accessibilityLabel="Check pass"
                loading={busy}
                disabled={!manual.trim()}
                onPress={() => {
                  last.current = { code: "", at: 0 };
                  void verify(manual);
                }}
                style={colour ? { backgroundColor: colour, borderColor: colour } : undefined}
              >
                {!busy ? <Text style={[TYPE.bodyStrong, { fontSize: 16, color: colour ? PASS_TEXT : colors.primaryForeground }]}>Check pass</Text> : undefined}
              </Button>
              <ColourNote colour={colour} />
            </Card>
          )}
        </>
      )}
      {result ? <ResultCard result={result} /> : null}
    </View>
  );
}

function ColourNote({ colour }: { colour: string | null }) {
  return <Muted>{colour ? "The student's pass colour must match this button." : "Colour check off (no connection)."}</Muted>;
}

function ResultCard({ result }: { result: ScanResult }) {
  const tone = result.status === "APPROVED" ? "success" : result.status === "DUPLICATE" ? "warning" : "danger";
  const title =
    result.status === "APPROVED" ? `Boarded${result.studentName ? `: ${result.studentName}` : ""}` : result.status === "DUPLICATE" ? "Already boarded" : result.status === "WRONG_BUS" ? "Wrong bus" : "Do not board";
  return (
    <Alert tone={tone} title={title}>
      {`${result.message}${result.seat && result.status !== "APPROVED" ? ` Seat ${result.seat}.` : ""} (${result.at})`}
    </Alert>
  );
}

function IdentityCheck({
  pending,
  busy,
  showToday,
  onConfirm,
  onHold,
  onReject,
}: {
  pending: Pending;
  busy: boolean;
  showToday: boolean;
  onConfirm: () => void;
  onHold?: () => void;
  onReject: () => void;
}) {
  const { colors } = useTheme();
  const { student, booking } = pending;
  const hasPhoto = Boolean(student.photoUrl);
  const seat = booking.passengerType === "STANDING_TILL_MERGE" ? "Standing (till merge stop)" : booking.seatNumber || "No seat yet";
  const fee = student.paymentStatus ? FEE_STATUS[student.paymentStatus] : undefined;
  return (
    <Card>
      <Muted>Step 2 of 2</Muted>
      <SectionTitle>Check the face against the photo</SectionTitle>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {hasPhoto ? (
          <AuthImage uri={student.photoUrl} alt={`Photo on file for ${student.fullName}`} size={120} />
        ) : (
          <View style={[styles.noPhoto, { borderColor: colors.dangerBorder, backgroundColor: colors.dangerSoft }]}>
            <ShieldAlert size={22} color={colors.danger} />
            <Text style={[TYPE.labelStrong, { color: colors.danger, textAlign: "center" }]}>No photo on file</Text>
          </View>
        )}
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{student.fullName}</Text>
          {student.studentIdCode ? <Muted>{`ID ${student.studentIdCode}`}</Muted> : null}
          {student.semester ? <Muted>{`Sem ${student.semester}`}</Muted> : null}
          {showToday ? <Badge tone={fee?.tone || "neutral"}>{fee?.word || "Fee status not set"}</Badge> : null}
          {showToday ? <Body>{`Bus today: ${pending.bus?.busNumber ? busLabel(pending.bus.busNumber) : "Not set"}`}</Body> : null}
          <Body>{`Seat: ${seat}`}</Body>
          <Muted>{`Department: ${student.department || "Not set"}`}</Muted>
        </View>
      </View>
      {hasPhoto ? (
        <Alert tone="info">Board only if the person in front of you matches this photo.</Alert>
      ) : (
        <Alert tone="danger" title="No photo on file">Ask for the college ID card and check the face before boarding.</Alert>
      )}
      <View style={{ flexDirection: "row", gap: 8 }}>
        {onHold ? <Button style={{ flex: 1 }} variant="secondary" size="lg" label="Hold seat" icon={<Footprints size={18} color={colors.foreground} />} disabled={busy} onPress={onHold} /> : null}
        <Button style={{ flex: 1 }} variant="secondary" size="lg" label="Not a match" icon={<UserX size={18} color={colors.foreground} />} disabled={busy} onPress={onReject} />
      </View>
      <Button variant="success" size="lg" label={busy ? "Saving" : hasPhoto ? "Matches, board" : "ID checked, board"} icon={busy ? undefined : <CheckCircle2 size={18} color="#ffffff" />} loading={busy} onPress={onConfirm} />
    </Card>
  );
}

const styles = StyleSheet.create({
  camera: { width: "100%", aspectRatio: 1, borderRadius: RADII.card, overflow: "hidden", borderWidth: 4, backgroundColor: "#000" },
  frame: { position: "absolute", top: "18%", left: "18%", right: "18%", bottom: "18%", borderWidth: 3, borderRadius: 18 },
  noPhoto: { width: 120, height: 120, borderRadius: RADII.control, borderWidth: 1, alignItems: "center", justifyContent: "center", gap: 6, padding: 8 },
});
