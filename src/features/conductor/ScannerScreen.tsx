/**
 * /conductor/scanner (platform src/app/conductor/scanner/page.tsx + QRPassScanner): camera scan of the student's
 * signed bus pass, or "Type code" (student ID / name, picked from the chart), then the face check. Departure alarm
 * bar on top, "Not checked in" list at the bottom, offline queue banner.
 */
import { useMemo, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useIsFocused } from "expo-router";
import { Camera, CameraOff, CheckCircle2, CloudOff, Flashlight, Footprints, RefreshCw, ShieldAlert, UserCheck, UserX, XCircle } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Segmented, SectionTitle } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { Avatar } from "@/features/crew/components/Avatar";
import { NoTrip } from "@/features/crew/components/CrewCards";
import { Sheet } from "@/features/crew/components/Sheet";
import { busLabel, hhmm, searchRiders, type Rider } from "@/features/crew/derive";
import { DepartureAlarm } from "./components/DepartureAlarm";
import { OutboxBanner } from "./components/OutboxBanner";
import { ColourCheckNote } from "./HubScreen";
import { PASS_TEXT, usePassColour } from "./usePassColour";
import { useConductor } from "./useConductor";
import { useScanner, type PendingCheck, type ScanResult } from "./useScanner";

export function ScannerScreen() {
  const { duty } = useConductor();
  return (
    <Screen onRefresh={() => duty.refetch()}>
      <QueryState query={duty}>
        {(d) => (d.trip ? <Scanner /> : <NoTrip duty={d} role="conductor" what="The scanner opens once you have a trip for today." />)}
      </QueryState>
    </Screen>
  );
}

function Scanner() {
  const { duty, riders, counts } = useConductor();
  const { colors } = useTheme();
  const d = duty.data!;
  const trip = d.trip!;
  const s = useScanner(trip, riders);
  const passColour = usePassColour();
  const [mode, setMode] = useState<"CAMERA" | "MANUAL">("CAMERA");
  const [code, setCode] = useState("");
  const [showAll, setShowAll] = useState(false);
  const waiting = useMemo(() => riders.filter((r) => !r.isBoarded && !r.isAbsent), [riders]);
  const matches = useMemo(() => (code.trim().length >= 2 ? searchRiders(riders, code).slice(0, 6) : []), [riders, code]);

  return (
    <>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" style={[TYPE.sectionTitle, { color: colors.foreground }]}>
          {`${busLabel(trip)}${trip.shift?.name ? ` · ${trip.shift.name}` : ""}`}
        </Text>
        {trip.shift?.startTime ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{`Departs ${hhmm(trip.shift.startTime)}`}</Text> : null}
      </View>

      <DepartureAlarm duty={d} counts={counts} variant="bar" />
      <OutboxBanner />

      <View
        accessibilityLabel={passColour ? "Pass colour now. The student's pass must show the same colour." : "Colour check off, no connection."}
        style={[styles.colour, { backgroundColor: passColour ?? colors.subtle, borderColor: passColour ?? colors.border }]}
      >
        <Text style={[TYPE.bodyStrong, { color: passColour ? PASS_TEXT : colors.mutedForeground }]}>{passColour ? "Pass colour now" : "No pass colour"}</Text>
      </View>
      <ColourCheckNote colour={passColour} />

      <Segmented<"CAMERA" | "MANUAL">
        value={mode}
        onChange={(v) => {
          setMode(v);
          s.setResult(null);
        }}
        options={[
          { value: "CAMERA", label: "Camera" },
          { value: "MANUAL", label: "Type code" },
        ]}
      />

      {mode === "CAMERA" ? (
        <CameraPanel onCode={(c) => void s.verify(c)} paused={s.processing || Boolean(s.pending)} />
      ) : (
        <Card>
          <Field label="Student ID, name or pass code" hint="Pick the student from the list, or tap “Check pass” to check what you typed.">
            <Input value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} placeholder="e.g. 22CS104 or Riya" returnKeyType="go" onSubmitEditing={() => void s.verify(code)} />
          </Field>
          {matches.map((r) => (
            <RiderPick key={r.reservationId} r={r} onPick={() => s.pick(r)} disabled={s.processing} />
          ))}
          <Button label="Check pass" icon={<UserCheck size={16} color={colors.primaryForeground} />} loading={s.processing} disabled={!code.trim()} onPress={() => void s.verify(code)} />
        </Card>
      )}

      {s.processing && !s.pending ? <Alert tone="info">Checking the pass…</Alert> : null}
      {s.result ? <ResultCard result={s.result} onDismiss={() => s.setResult(null)} /> : null}

      <SectionTitle>{`Not checked in (${waiting.length})`}</SectionTitle>
      {waiting.length === 0 ? (
        <Alert tone="success">Everyone on this bus is checked in.</Alert>
      ) : (
        <>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Tap a student to check them without a scan.</Text>
          {(showAll ? waiting : waiting.slice(0, 8)).map((r) => (
            <RiderPick key={r.reservationId} r={r} onPick={() => s.pick(r)} disabled={s.processing} />
          ))}
          {waiting.length > 8 && !showAll ? <Button variant="secondary" label={`Show all ${waiting.length}`} onPress={() => setShowAll(true)} /> : null}
        </>
      )}

      <IdentityCheck s={s} />
    </>
  );
}

function CameraPanel({ onCode, paused }: { onCode: (c: string) => void; paused: boolean }) {
  const { colors } = useTheme();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [on, setOn] = useState(false);
  const [facing, setFacing] = useState<"back" | "front">("back");
  const [torch, setTorch] = useState(false);

  if (!permission) return <Card><Text style={[TYPE.body, { color: colors.mutedForeground }]}>Checking camera access…</Text></Card>;
  if (!permission.granted) {
    return (
      <Card>
        <EmptyState
          icon={<Camera size={24} color={colors.primary} />}
          title="Camera access"
          description="The camera reads the QR code on the student's bus pass. Nothing is recorded or saved. Until it is allowed, use “Type code”."
          action={
            permission.canAskAgain ? (
              <Button label="Allow camera" onPress={() => void requestPermission()} />
            ) : (
              <Button label="Open settings" onPress={() => void Linking.openSettings()} />
            )
          }
        />
      </Card>
    );
  }
  if (!on) {
    return (
      <Card>
        <EmptyState
          icon={<Camera size={24} color={colors.primary} />}
          title="Scan the bus pass"
          description="Point the camera at the QR on the student's phone (“Show my bus pass”)."
          action={<Button size="lg" label="Start camera" icon={<Camera size={20} color={colors.primaryForeground} />} onPress={() => setOn(true)} />}
        />
      </Card>
    );
  }
  return (
    <View style={{ gap: SPACING.sm }}>
      <View style={styles.cameraBox}>
        {focused ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing={facing}
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={paused ? undefined : (e) => onCode(e.data)}
          />
        ) : null}
        <View pointerEvents="none" style={styles.aimWrap}>
          <View style={styles.aim}>
            <Text style={styles.aimText}>Point at the student's pass</Text>
          </View>
        </View>
      </View>
      <View style={styles.camControls}>
        <IconButton label="Switch front / back camera" icon={<RefreshCw size={18} color={colors.foreground} />} onPress={() => setFacing((f) => (f === "back" ? "front" : "back"))} />
        <IconButton label={torch ? "Turn the light off" : "Turn the light on"} icon={<Flashlight size={18} color={torch ? colors.warning : colors.foreground} />} onPress={() => setTorch((t) => !t)} accessibilityState={{ selected: torch }} />
        <Button variant="secondary" label="Stop camera" icon={<CameraOff size={16} color={colors.foreground} />} onPress={() => setOn(false)} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

function RiderPick({ r, onPick, disabled }: { r: Rider; onPick: () => void; disabled: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.pick, { borderColor: colors.border, backgroundColor: colors.card }]}>
      <Avatar url={r.photoUrl} name={r.fullName} size={40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>{r.fullName || "Name not set"}</Text>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
          {[r.seat ? `Seat ${r.seat}` : "No seat yet", r.studentIdCode, r.isBoarded ? "Boarded" : null, r.kind === "TEACHER" ? "Teacher" : null].filter(Boolean).join(" · ")}
        </Text>
      </View>
      <Button variant="secondary" label="Check" disabled={disabled} onPress={onPick} accessibilityLabel={`Check ${r.fullName}`} />
    </View>
  );
}

function ResultCard({ result, onDismiss }: { result: ScanResult; onDismiss: () => void }) {
  const { colors } = useTheme();
  const t = {
    APPROVED: { tone: "success" as const, word: "Boarded", Icon: CheckCircle2, fg: colors.success, bg: colors.successSoft, border: colors.successBorder },
    QUEUED: { tone: "warning" as const, word: "Saved offline", Icon: CloudOff, fg: colors.warning, bg: colors.warningSoft, border: colors.warningBorder },
    DUPLICATE: { tone: "warning" as const, word: "Already boarded", Icon: ShieldAlert, fg: colors.warning, bg: colors.warningSoft, border: colors.warningBorder },
    REJECTED: { tone: "danger" as const, word: "Not allowed", Icon: XCircle, fg: colors.danger, bg: colors.dangerSoft, border: colors.dangerBorder },
  }[result.status];
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[styles.result, { backgroundColor: t.bg, borderColor: t.border }]}>
      <View style={styles.resultHead}>
        {result.photoUrl ? <Avatar url={result.photoUrl} name={result.title} size={48} /> : <t.Icon size={28} color={t.fg} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Badge tone={t.tone === "success" ? "green" : t.tone === "warning" ? "amber" : "red"} icon={<t.Icon size={12} color={t.fg} />}>{t.word}</Badge>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground, marginTop: 4 }]} numberOfLines={2}>{result.title}</Text>
        </View>
      </View>
      <Text style={[TYPE.body, { color: colors.foreground }]}>{result.message}</Text>
      <Button variant="secondary" label="Next pass" onPress={onDismiss} />
    </View>
  );
}

/** Step 2 of 2: the conductor compares the face with the photo on file, then boards, holds the seat, or rejects. */
function IdentityCheck({ s }: { s: ReturnType<typeof useScanner> }) {
  const { colors } = useTheme();
  const p: PendingCheck | null = s.pending;
  const hasPhoto = Boolean(p?.photoUrl);
  return (
    <Sheet
      open={Boolean(p)}
      onClose={s.cancel}
      title="Check the face against the photo"
      footer={
        p ? (
          <>
            <View style={styles.pair}>
              {p.source === "server" ? (
                <Button variant="secondary" size="lg" style={{ flex: 1 }} label="Hold seat" icon={<Footprints size={20} color={colors.foreground} />} disabled={s.processing} onPress={() => void s.holdSeat()} accessibilityHint="Holds the seat; the student can walk around campus and is called before the bus leaves" />
              ) : null}
              <Button variant="danger" size="lg" style={{ flex: 1 }} label="Not a match" icon={<UserX size={20} color={colors.danger} />} disabled={s.processing} onPress={s.reject} />
            </View>
            <Button
              variant="success"
              size="lg"
              block
              label={s.processing ? "Saving" : hasPhoto ? "Matches, board" : "ID checked, board"}
              icon={<CheckCircle2 size={20} color="#fff" />}
              loading={s.processing}
              onPress={() => void s.confirm()}
            />
          </>
        ) : null
      }
    >
      {p ? (
        <>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Step 2 of 2</Text>
          <View style={styles.idRow}>
            <Avatar url={p.photoUrl} name={p.fullName} size={112} tall warnMissing />
            <View style={{ flex: 1, minWidth: 0, gap: SPACING.sm }}>
              <View>
                <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{p.fullName}</Text>
                {p.studentIdCode ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{`ID ${p.studentIdCode}`}</Text> : null}
                {p.semester ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{`Sem ${p.semester}`}</Text> : null}
                {p.source === "teacher" ? <Badge tone="blue">Teacher</Badge> : null}
              </View>
              <View style={[styles.cell, { backgroundColor: colors.subtle }]}>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Seat</Text>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{p.seat}</Text>
              </View>
              <View style={[styles.cell, { backgroundColor: colors.subtle }]}>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{p.source === "server" ? "Department" : "Class"}</Text>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={2}>{p.department || "Not set"}</Text>
              </View>
            </View>
          </View>
          {p.source === "offline" ? (
            <Alert tone="warning" title="Offline check">
              The pass signature cannot be checked without a connection. This student is on your list; board only if the face matches. The boarding is saved on the phone and sent when you are back online.
            </Alert>
          ) : null}
          {hasPhoto ? (
            <Alert tone="info">Board only if the person in front of you matches this photo.</Alert>
          ) : (
            <Alert tone="danger" title="No photo on file">Ask for the college ID card and check the face before boarding.</Alert>
          )}
        </>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  colour: { minHeight: 48, borderRadius: RADII.control, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  cameraBox: { width: "100%", maxWidth: 420, aspectRatio: 1, alignSelf: "center", borderRadius: RADII.card, overflow: "hidden", backgroundColor: "#000" },
  aimWrap: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  aim: { width: "68%", aspectRatio: 1, borderWidth: 2, borderColor: "rgba(255,255,255,0.85)", borderRadius: RADII.card, alignItems: "center", justifyContent: "flex-end", paddingBottom: 10 },
  aimText: { color: "#fff", fontSize: 12, fontWeight: "600", backgroundColor: "rgba(0,0,0,0.7)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: "hidden" },
  camControls: { flexDirection: "row", gap: SPACING.sm, alignItems: "center" },
  pick: { flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.sm, borderWidth: 1, borderRadius: RADII.control, minHeight: 56 },
  result: { borderWidth: 1, borderRadius: RADII.card, padding: SPACING.lg, gap: SPACING.sm },
  resultHead: { flexDirection: "row", gap: SPACING.md, alignItems: "center" },
  idRow: { flexDirection: "row", gap: SPACING.lg, alignItems: "flex-start" },
  cell: { borderRadius: RADII.control, padding: SPACING.sm },
  pair: { flexDirection: "row", gap: SPACING.sm },
});
