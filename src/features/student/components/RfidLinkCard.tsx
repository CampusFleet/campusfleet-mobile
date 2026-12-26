/**
 * "Link your RFID card" on the student home and the Boarding tab (platform docs/DEVICE_SETUP_SPLIT.md). Hidden unless
 * GET /api/students/rfid-link says the student is eligible (no card yet, RFID live on their bus); renders nothing
 * while loading and on errors. "Link RFID card" opens a 2-minute claim (POST); the card then says which bus reader
 * to tap, counts down and polls every 2 s until the card is linked, the time runs out or the student cancels (DELETE).
 * Shows only the bus number. Website: components/portal/RfidLinkCard.tsx (same words).
 */
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { CreditCard } from "lucide-react-native";
import { Alert, Badge, Button, Card } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { CardHeader, useNow } from "@/features/shared/ui";
import { cancelRfidLink, startRfidLink, useRfidLinkStatus } from "../api";
import {
  LOCAL_EXPIRY_GRACE_MS,
  RFID_LINK_INITIAL,
  RFID_LINK_NOTICE_TEXT,
  RFID_LINK_NOTICE_TONE,
  RFID_LINK_TEXT as T,
  formatCountdown,
  rfidLinkReducer,
  secondsLeft,
  type RfidLinkState,
} from "../rfidLink";

export function RfidLinkCard() {
  const [state, dispatch] = useReducer(rfidLinkReducer, RFID_LINK_INITIAL);
  const waiting = state.kind === "waiting";
  const status = useRfidLinkStatus(waiting);
  const [busy, setBusy] = useState<"start" | "cancel" | null>(null);
  const [cancelError, setCancelError] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Every answer of the GET (including polls) moves the card; a failed GET keeps what is shown.
  useEffect(() => {
    if (status.data) dispatch({ type: "status", status: { ok: true, ...status.data } });
    else if (status.isError) dispatch({ type: "status", status: { ok: false } });
  }, [status.data, status.dataUpdatedAt, status.isError]);

  const prevKind = useRef(state.kind);
  useEffect(() => {
    if (prevKind.current === "waiting" && state.kind === "linked") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    prevKind.current = state.kind;
  }, [state.kind]);

  const onStart = useCallback(async () => {
    setBusy("start");
    setCancelError(false);
    const res = await startRfidLink();
    if (!alive.current) return;
    setBusy(null);
    dispatch(res.ok ? { type: "started", busNumber: res.busNumber, expiresAt: res.expiresAt } : { type: "startFailed", code: res.code });
  }, []);

  const onCancel = useCallback(async () => {
    setBusy("cancel");
    const ok = await cancelRfidLink();
    if (!alive.current) return;
    setBusy(null);
    setCancelError(!ok);
    if (ok) dispatch({ type: "cancelled" });
  }, []);

  const onTimedOut = useCallback(() => dispatch({ type: "timedOut" }), []);

  return <RfidLinkView state={state} busy={busy} cancelError={cancelError} onStart={onStart} onCancel={onCancel} onTimedOut={onTimedOut} />;
}

/** One card per state. Exported for render tests. */
export function RfidLinkView({
  state,
  busy = null,
  cancelError = false,
  onStart,
  onCancel,
  onTimedOut,
}: {
  state: RfidLinkState;
  busy?: "start" | "cancel" | null;
  cancelError?: boolean;
  onStart?: () => void;
  onCancel?: () => void;
  onTimedOut?: () => void;
}) {
  const { colors } = useTheme();
  if (state.kind === "hidden") return null;
  const icon = <CreditCard size={20} color={colors.primary} />;

  if (state.kind === "linked") {
    return (
      <Card>
        <Alert tone="success" title={T.linkedTitle}>
          {T.linked}
        </Alert>
      </Card>
    );
  }

  if (state.kind === "waiting") {
    return (
      <Card>
        <CardHeader icon={icon} title={T.title} action={<Badge tone="blue" dot>Waiting</Badge>} />
        <Text accessibilityLiveRegion="polite" accessibilityRole="text" style={[TYPE.bodyStrong, { fontSize: 18, color: colors.foreground }]}>
          {T.waiting(state.busNumber)}
        </Text>
        <Countdown expiresAt={state.expiresAt} onTimedOut={onTimedOut} />
        {cancelError ? <Alert tone="danger">{T.cancelFailed}</Alert> : null}
        <Button variant="secondary" label={T.cancel} accessibilityLabel="Cancel linking the card" loading={busy === "cancel"} onPress={onCancel} />
      </Card>
    );
  }

  const { notice } = state;
  return (
    <Card>
      <CardHeader icon={icon} title={T.title} />
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{T.idle(state.busNumber)}</Text>
      {notice ? (
        <View accessibilityLiveRegion="polite">
          <Alert tone={RFID_LINK_NOTICE_TONE[notice]} title={notice === "CARD_TAKEN" ? "Card not linked" : undefined}>
            {RFID_LINK_NOTICE_TEXT[notice]}
          </Alert>
        </View>
      ) : null}
      <Button
        label={notice ? T.retry : T.start}
        accessibilityLabel={notice ? "Try linking the card again" : T.start}
        icon={<CreditCard size={16} color={colors.primaryForeground} />}
        loading={busy === "start"}
        disabled={notice === "RATE_LIMITED"}
        onPress={onStart}
      />
    </Card>
  );
}

/** "Time left 1:45", ticking every second only while a claim is open. Ends the wait if the server never answers. */
function Countdown({ expiresAt, onTimedOut }: { expiresAt: string; onTimedOut?: () => void }) {
  const { colors } = useTheme();
  const now = useNow(1_000);
  const sec = secondsLeft(expiresAt, now);
  useEffect(() => {
    const end = Date.parse(expiresAt);
    if (Number.isFinite(end) && now > end + LOCAL_EXPIRY_GRACE_MS) onTimedOut?.();
  }, [expiresAt, now, onTimedOut]);
  return (
    <View style={{ gap: SPACING.xs }} accessible accessibilityLabel={`Time left ${formatCountdown(sec)}`}>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Time left</Text>
      <Text style={[TYPE.pageTitle, { color: colors.foreground, fontVariant: ["tabular-nums"] }]}>{formatCountdown(sec)}</Text>
      {sec === 0 ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{T.checking}</Text> : null}
    </View>
  );
}
