/**
 * Security → Seat checks (web SecuritySeatAlertsTab): cabin camera alerts (unmarked rider, bag/object, camera
 * moved) with the proof photo, seat boxes, who is booked on a seat, and resolve actions.
 * On the phone the seat boxes are drawn on the photo and listed as buttons below it (boxes are too small to tap).
 */
import { useMemo, useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, Image, StyleSheet, View } from "react-native";
import Svg, { Rect, Text as SvgText } from "react-native-svg";
import { Armchair, CheckCircle2, Eye, EyeOff, Package, UserRound, Video } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Skeleton } from "@/components/ui";
import { RADII } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useAuthedImage, useSeatOccupant, useUpdateSeatAlert } from "../../api";
import { AuthImage, BadgeRow, Body, ChipTabs, Muted, PickerField, Sheet } from "../../components/kit";
import { dateTimeIst } from "../../format";
import type { SeatAlert } from "../../schemas";

const KIND_LABEL: Record<SeatAlert["alertKind"], string> = { UNMARKED_RIDER: "Unmarked rider", NON_HUMAN_OBJECT: "Non-human / object", CAMERA_MOVED: "Camera moved" };
const RESOLUTION_OPTIONS = [
  { value: "NON_HUMAN_OBJECT", label: "Non-human object", hint: "Bag, jacket, shadow, or empty seat." },
  { value: "STUDENT_BOARDED", label: "Rider boarded / marked", hint: "Confirmed rider asked to scan or marked manually." },
  { value: "FALSE_ALARM", label: "False alarm", hint: "Camera misread the seat." },
  { value: "CAMERA_ISSUE", label: "Camera issue / moved", hint: "View shifted or needs recalibration." },
  { value: "OTHER", label: "Other", hint: "Describe below." },
] as const;
type ResolutionKind = (typeof RESOLUTION_OPTIONS)[number]["value"];
const RESOLUTION_TEXT: Record<string, string> = { NON_HUMAN_OBJECT: "Non-human object", STUDENT_BOARDED: "Rider boarded / marked", FALSE_ALARM: "False alarm", CAMERA_ISSUE: "Camera issue", OTHER: "Resolved" };
const STATUS_BADGE = { OPEN: { tone: "red", label: "Open" }, ACKNOWLEDGED: { tone: "amber", label: "Acknowledged" }, RESOLVED: { tone: "green", label: "Resolved" } } as const;
const objectLabelText = (l?: string | null) => (l === "backpack" ? "Backpack" : l === "handbag" ? "Handbag" : l === "suitcase" ? "Suitcase" : "Non-human object");

type StatusFilter = "ALL" | SeatAlert["status"];
type KindFilter = "ALL" | SeatAlert["alertKind"];

export function SeatAlerts({ alerts, migrationRequired }: { alerts: SeatAlert[]; migrationRequired: boolean }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const update = useUpdateSeatAlert();
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [kind, setKind] = useState<KindFilter>("ALL");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resolving, setResolving] = useState<SeatAlert | null>(null);
  const [resKind, setResKind] = useState<ResolutionKind>("NON_HUMAN_OBJECT");
  const [resNotes, setResNotes] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alerts.filter((a) => {
      if (status !== "ALL" && a.status !== status) return false;
      if (kind !== "ALL" && a.alertKind !== kind) return false;
      if (!q) return true;
      return [a.busNumber != null ? `bus ${a.busNumber}` : "", a.registrationNo ?? "", a.routeName ?? "", a.shiftName ?? "", a.channel, ...a.seats].join(" ").toLowerCase().includes(q);
    });
  }, [alerts, status, kind, search]);

  const patch = (a: SeatAlert, next: "RESOLVED", resolutionKind: string, notes?: string) => {
    setBusyId(a.id);
    setMsg(null);
    update.mutate(
      { id: a.id, status: next, resolutionKind, resolutionNotes: notes },
      {
        onSuccess: () => {
          setMsg({ ok: true, text: "Seat alert resolved." });
          setResolving(null);
          setResNotes("");
        },
        onError: (e) => setMsg({ ok: false, text: e.message }),
        onSettled: () => setBusyId(null),
      }
    );
  };

  if (migrationRequired) {
    return (
      <Alert tone="warning" title="Database migration needed">
        Ask the developer to apply 20261222_security_seat_alerts_and_alarms.sql to start recording seat alerts and proof photos.
      </Alert>
    );
  }
  return (
    <>
      <ChipTabs<StatusFilter>
        label="Seat alert status"
        value={status}
        onChange={setStatus}
        options={[
          { value: "ALL", label: "All" },
          { value: "OPEN", label: "Open" },
          { value: "ACKNOWLEDGED", label: "Acknowledged" },
          { value: "RESOLVED", label: "Resolved" },
        ]}
      />
      <PickerField<KindFilter>
        label="Alert type"
        value={kind}
        onChange={setKind}
        options={[
          { value: "ALL", label: "All types" },
          { value: "UNMARKED_RIDER", label: "Unmarked rider" },
          { value: "NON_HUMAN_OBJECT", label: "Non-human / object" },
          { value: "CAMERA_MOVED", label: "Camera moved" },
        ]}
      />
      <Field label="Search seat alerts">
        <Input value={search} onChangeText={setSearch} placeholder="Bus, seat, or route" autoCorrect={false} autoCapitalize="none" />
      </Field>
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Armchair size={22} color={colors.mutedForeground} />}
            title={alerts.length === 0 ? "No seat alerts yet" : "No seat alerts match"}
            description={
              alerts.length === 0
                ? "When a seat camera spots an unmarked rider, a bag or object, or a camera shift for 2 checks in a row during a trip, it appears here with its proof photo."
                : "Change the filters or search to view other alerts."
            }
            action={
              status !== "ALL" || kind !== "ALL" || search ? (
                <Button variant="secondary" label="Clear filters" onPress={() => { setStatus("ALL"); setKind("ALL"); setSearch(""); }} />
              ) : undefined
            }
          />
        </Card>
      ) : (
        filtered.map((a) => {
          const st = STATUS_BADGE[a.status];
          const isObj = a.alertKind === "NON_HUMAN_OBJECT";
          const seatSummary = a.seats.map((c) => (a.objectLabels?.[c] ? `${c} (${objectLabelText(a.objectLabels[c])})` : c)).join(", ");
          return (
            <Card key={a.id}>
              <BadgeRow>
                <Badge tone={a.alertKind === "UNMARKED_RIDER" ? "red" : "amber"}>{KIND_LABEL[a.alertKind]}</Badge>
                <Badge tone={st.tone} dot>{st.label}</Badge>
                <Badge>{a.channel}</Badge>
                {a.peopleCount != null ? <Badge tone="blue">{`${a.peopleCount} people in view`}</Badge> : null}
              </BadgeRow>
              <Body strong>{[a.busNumber != null ? `Bus ${a.busNumber}` : "Bus", a.registrationNo ? `(${a.registrationNo})` : null, a.routeName, a.shiftName].filter(Boolean).join(" · ")}</Body>
              {seatSummary ? <Body>{`Seat${a.seats.length === 1 ? "" : "s"}: ${seatSummary}`}</Body> : null}
              <Muted>{`${dateTimeIst(a.detectedAt)} IST`}</Muted>
              <ProofViewer alert={a} />
              {a.status === "RESOLVED" ? (
                <Muted>{`${a.resolutionKind ? RESOLUTION_TEXT[a.resolutionKind] ?? "Resolved" : "Resolved"}${a.resolvedBy ? ` · ${a.resolvedBy}` : ""}${a.resolutionNotes ? ` — ${a.resolutionNotes}` : ""}`}</Muted>
              ) : null}
              <View style={styles.actions}>
                {a.status !== "RESOLVED" && a.alertKind !== "CAMERA_MOVED" ? (
                  <Button
                    variant="secondary"
                    label="Mark non-human"
                    icon={<Package size={16} color={colors.primary} />}
                    loading={busyId === a.id && !resolving}
                    onPress={() => patch(a, "RESOLVED", "NON_HUMAN_OBJECT", isObj ? "Confirmed non-human object." : "Confirmed no rider — non-human object on seat.")}
                  />
                ) : null}
                {a.status !== "RESOLVED" ? (
                  <Button
                    variant="success"
                    label="Resolve"
                    icon={<CheckCircle2 size={16} color="#ffffff" />}
                    disabled={busyId === a.id}
                    onPress={() => {
                      setResolving(a);
                      setResKind(isObj ? "NON_HUMAN_OBJECT" : a.alertKind === "CAMERA_MOVED" ? "CAMERA_ISSUE" : "STUDENT_BOARDED");
                      setResNotes("");
                    }}
                  />
                ) : null}
                <Button variant="ghost" label="Live camera" icon={<Video size={16} color={colors.primary} />} onPress={() => router.push(to(`buses/${a.busId}`, { tab: "live" }))} />
              </View>
            </Card>
          );
        })
      )}
      <Sheet
        open={Boolean(resolving)}
        onClose={() => setResolving(null)}
        title="Resolve seat alert"
        footer={
          <Button
            variant="success"
            size="lg"
            label="Resolve and close"
            loading={Boolean(resolving && busyId === resolving.id)}
            onPress={() => {
              if (!resolving) return;
              if (resKind === "OTHER" && !resNotes.trim()) return setMsg({ ok: false, text: "Describe what happened for “Other”." });
              patch(resolving, "RESOLVED", resKind, resNotes.trim());
            }}
          />
        }
      >
        {resolving ? <Body>{`Bus ${resolving.busNumber ?? resolving.busId} · ${resolving.channel}${resolving.seats.length ? ` · seats ${resolving.seats.join(", ")}` : ""}`}</Body> : null}
        <PickerField<ResolutionKind> label="What was it?" value={resKind} onChange={setResKind} options={RESOLUTION_OPTIONS.map((o) => ({ value: o.value, label: o.label, hint: o.hint }))} />
        <Field label="Notes (optional)">
          <Input value={resNotes} onChangeText={setResNotes} multiline maxLength={500} style={{ minHeight: 96, textAlignVertical: "top" }} />
        </Field>
        {msg && !msg.ok ? <Alert tone="danger">{msg.text}</Alert> : null}
      </Sheet>
    </>
  );
}

function ProofViewer({ alert }: { alert: SeatAlert }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [boxes, setBoxes] = useState(true);
  const [seat, setSeat] = useState<string | null>(null);
  if (!alert.hasEvidence) return <Muted>Proof photo not stored or expired (kept 30 days).</Muted>;
  if (!open) {
    return <Button variant="secondary" label="View proof photo (access is logged)" icon={<Eye size={16} color={colors.primary} />} onPress={() => setOpen(true)} />;
  }
  const seats = Object.entries(alert.overlayBoxes?.seats ?? {});
  return (
    <View style={{ gap: 8 }}>
      <ProofImage alert={alert} showBoxes={boxes} />
      {seats.length > 0 || (alert.overlayBoxes?.people?.length ?? 0) > 0 ? (
        <Button
          variant="ghost"
          label={boxes ? "Hide boxes" : "Show boxes"}
          icon={boxes ? <EyeOff size={16} color={colors.primary} /> : <Eye size={16} color={colors.primary} />}
          onPress={() => setBoxes(!boxes)}
          style={{ alignSelf: "flex-start" }}
        />
      ) : null}
      <Muted>Red boxes: flagged seats. Green: checked seats. Blue: person. Amber: bag or object.</Muted>
      {seats.length > 0 ? (
        <>
          <Muted>Tap a seat to see the student booked on it.</Muted>
          <View style={styles.seatRow}>
            {seats.map(([code]) => (
              <Button key={code} variant={alert.seats.includes(code) ? "danger" : "secondary"} label={code} onPress={() => setSeat(code)} />
            ))}
          </View>
        </>
      ) : null}
      <SeatOccupantSheet alertId={alert.id} code={seat} onClose={() => setSeat(null)} />
    </View>
  );
}

function ProofImage({ alert, showBoxes }: { alert: SeatAlert; showBoxes: boolean }) {
  const { colors } = useTheme();
  const img = useAuthedImage(`/api/transport-manager/seat-alerts/${encodeURIComponent(alert.id)}/evidence`);
  const [ratio, setRatio] = useState(16 / 9);
  if (img.isLoading) {
    return (
      <View style={[styles.proof, { aspectRatio: ratio, backgroundColor: colors.subtle, alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (!img.data) return <Alert tone="info">Proof photo is unavailable or has expired.</Alert>;
  const flagged = new Set(alert.seats);
  const ob = alert.overlayBoxes;
  return (
    <View style={[styles.proof, { aspectRatio: ratio, borderColor: colors.border }]}>
      <Image
        source={{ uri: img.data }}
        style={StyleSheet.absoluteFill}
        resizeMode="stretch"
        accessibilityLabel={`Cabin camera proof for Bus ${alert.busNumber ?? alert.busId} ${alert.channel}`}
        onLoad={(e) => {
          const s = e.nativeEvent?.source;
          if (s?.width && s?.height) setRatio(s.width / s.height);
        }}
      />
      {showBoxes && ob ? (
        <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none" pointerEvents="none">
          {Object.entries(ob.seats ?? {}).map(([code, b]) => {
            const [x1, y1, x2, y2] = b;
            const red = flagged.has(code);
            return (
              <Rect key={`s-${code}`} x={x1 * 100} y={y1 * 100} width={(x2 - x1) * 100} height={(y2 - y1) * 100} fill="none" stroke={red ? "#ef4444" : "#22c55e"} strokeWidth={red ? 0.9 : 0.5} />
            );
          })}
          {Object.entries(ob.seats ?? {}).map(([code, b]) => (
            <SvgText key={`t-${code}`} x={b[0] * 100 + 0.8} y={b[1] * 100 + 3.5} fontSize={3.2} fill={flagged.has(code) ? "#ef4444" : "#22c55e"} fontWeight="bold">
              {code}
            </SvgText>
          ))}
          {(ob.people ?? []).map((b, i) => (
            <Rect key={`p-${i}`} x={b[0] * 100} y={b[1] * 100} width={(b[2] - b[0]) * 100} height={(b[3] - b[1]) * 100} fill="none" stroke="#38bdf8" strokeWidth={0.6} />
          ))}
          {(ob.bags ?? []).map((g, i) => (
            <Rect key={`b-${i}`} x={g.box[0] * 100} y={g.box[1] * 100} width={(g.box[2] - g.box[0]) * 100} height={(g.box[3] - g.box[1]) * 100} fill="none" stroke="#f59e0b" strokeWidth={0.6} strokeDasharray="1.5 1" />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

function SeatOccupantSheet({ alertId, code, onClose }: { alertId: string; code: string | null; onClose: () => void }) {
  const { colors } = useTheme();
  const q = useSeatOccupant(alertId, code);
  return (
    <Sheet open={Boolean(code)} onClose={onClose} title={code ? `Seat ${code}` : "Seat"}>
      {q.isLoading ? <Skeleton lines={2} height={56} /> : null}
      {q.isError ? <Alert tone="danger">{q.error.message}</Alert> : null}
      {q.data ? (
        <View style={{ alignItems: "center", gap: 10 }}>
          <AuthImage uri={q.data.photoUrl} alt={q.data.name} size={120} />
          <Body strong>{q.data.name}</Body>
        </View>
      ) : null}
      {q.data === null ? (
        <View style={{ alignItems: "center", gap: 8 }}>
          <UserRound size={28} color={colors.mutedForeground} />
          <Body>{`No student assigned to seat ${code}.`}</Body>
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  proof: { width: "100%", borderRadius: RADII.control, overflow: "hidden", borderWidth: 1 },
  seatRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
});
