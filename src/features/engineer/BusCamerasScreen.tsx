/**
 * /engineer/cameras/:busId: what each recorder camera of one bus does (face attendance, head count, seat check),
 * how often it takes a picture, crew in view and head count tolerance (web: BusCamerasSheet).
 *
 * Live video: the app has no in-app video player (expo-video is not installed), so "Watch live" asks the server
 * for the camera's HLS link (audited) and opens it in the system browser (Safari / Chrome Custom Tab).
 * "Test camera" on the web sends the frame on screen in its own player to the face service; the app cannot grab
 * that frame, so the screen says so instead of showing the button.
 */
import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Text, View } from "react-native";
import { Armchair, RefreshCw, Video } from "lucide-react-native";
import { Alert, Badge, Button, Card, QueryState, Screen, Skeleton, WithInfo } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { fetchLiveUrl, useBusCameras, useCheckRecorder, useSaveBusCameras } from "./api";
import { Choices, SwitchRow, kitStyles } from "./components/kit";
import { functionLabel } from "./logic";
import { INTERVAL_CHOICES, type CameraFunction, type CameraFunctions, type RecorderChannel } from "./schemas";

const HEALTH: Record<RecorderChannel["state"], { label: string; tone: "green" | "red" | "neutral" }> = {
  LIVE: { label: "Signal", tone: "green" },
  NO_SIGNAL: { label: "No signal", tone: "red" },
  UNKNOWN: { label: "Not checked", tone: "neutral" },
};

const intervalLabel = (s: number) => (s < 60 ? `${s} s` : `${s / 60} min`);

export function BusCamerasScreen({ busId, busLabel }: { busId: number; busLabel: string }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const query = useBusCameras(busId);
  const save = useSaveBusCameras(busId);
  const check = useCheckRecorder(busId);
  const [fns, setFns] = useState<CameraFunctions | null>(null);
  const [tolerance, setTolerance] = useState<number | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "danger" | "warning"; text: string } | null>(null);
  const [liveLoading, setLiveLoading] = useState<string | null>(null);
  const [liveError, setLiveError] = useState<Record<string, string>>({});

  const serverFns = query.data?.functions;
  const serverKey = useMemo(() => JSON.stringify([serverFns ?? null, query.data?.headcountTolerance ?? null]), [serverFns, query.data?.headcountTolerance]);
  useEffect(() => {
    if (!query.data) return;
    setFns(query.data.functions);
    setTolerance(query.data.headcountTolerance);
  }, [serverKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = fns ?? serverFns ?? {};
  const tol = tolerance ?? query.data?.headcountTolerance ?? 2;
  const dirty = Boolean(query.data && JSON.stringify([current, tol]) !== serverKey);
  const update = (ch: string, patch: Partial<CameraFunction>) => setFns({ ...current, [ch]: { ...current[ch], ...patch } });

  const watch = async (ch: string) => {
    setLiveLoading(ch);
    setLiveError((m) => ({ ...m, [ch]: "" }));
    try {
      const d = await fetchLiveUrl(busId, ch);
      await WebBrowser.openBrowserAsync(d.hlsUrl);
    } catch (e) {
      setLiveError((m) => ({ ...m, [ch]: e instanceof Error ? e.message : "Could not start live video." }));
      void query.refetch();
    } finally {
      setLiveLoading(null);
    }
  };

  const onCheck = () =>
    check.mutate(undefined, {
      onSuccess: (d) => setMessage(d.online ? { tone: "success", text: "Recorder is online." } : { tone: "warning", text: "Recorder is still offline." }),
      onError: (e) => setMessage({ tone: "danger", text: e.message }),
    });

  const onSave = () =>
    save.mutate(
      { functions: current, headcountTolerance: tol },
      {
        onSuccess: () => setMessage({ tone: "success", text: `Camera settings saved for ${busLabel}.` }),
        onError: (e) => setMessage({ tone: "danger", text: e.message }),
      }
    );

  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryState query={query} skeleton={<Skeleton lines={3} height={160} />}>
        {(data) => {
          if (!data.linked) {
            return (
              <View style={{ gap: SPACING.md }}>
                <Alert tone="info" title="No recorder linked">
                  Link this bus's recorder first in Bus data sources (Link recorder).
                </Alert>
                <Button variant="secondary" label="Open Bus data sources" onPress={() => router.push(to("data-sources"))} />
              </View>
            );
          }
          const offline = data.online === false;
          const canEdit = data.canEdit;
          const anyHeadcount = Object.values(current).some((f) => f.headcount);
          return (
            <>
              <WithInfo label="Cameras" info={{ text: "Each picture uses about 0.1–0.2 MB of the bus SIM's data." }}>
                <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Cameras work only during a trip, with the recorder online.</Text>
              </WithInfo>
              {offline ? (
                <View style={{ gap: SPACING.sm }}>
                  <Alert tone="warning" title="Recorder is offline">
                    The bus is switched off or has no 4G signal. Settings still save; live video needs it online.
                  </Alert>
                  <Button variant="secondary" label="Check now" icon={<RefreshCw size={16} color={colors.foreground} />} loading={check.isPending} onPress={onCheck} />
                </View>
              ) : null}
              {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
              {data.channels.length === 0 ? (
                <Alert tone="info">Camera list not loaded yet. Open Bus data sources → Link recorder once to load it.</Alert>
              ) : (
                <Alert tone="info" title="Live video opens in your browser">
                  “Watch live” opens the camera in the system browser. Close it when you are done: live video uses the bus SIM's data. “Test camera” (face check on the live picture) is only on the website for now.
                </Alert>
              )}

              {data.channels.map((c) => {
                const f = current[c.id];
                if (!f) return null;
                const h = offline ? { label: "Offline", tone: "neutral" as const } : HEALTH[c.state];
                return (
                  <Card key={c.id}>
                    <View style={kitStyles.between}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                          {c.id} · {c.name}
                        </Text>
                        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{functionLabel(f)}</Text>
                      </View>
                      <Badge tone={h.tone} dot={!offline && c.state === "LIVE"}>
                        {h.label}
                      </Badge>
                    </View>
                    <SwitchRow label="Face attendance" description="Match faces with students booked on the trip." value={f.face} disabled={!canEdit} onChange={(v) => update(c.id, { face: v })} />
                    <SwitchRow label="Head count" description="Count people and alert if more than boarded students." value={f.headcount} disabled={!canEdit} onChange={(v) => update(c.id, { headcount: v })} />
                    <SwitchRow
                      label="Seat check"
                      description="Warn when someone sits in a seat with no attendance marked. Mark the seats first."
                      value={f.seats}
                      disabled={!canEdit}
                      onChange={(v) => update(c.id, { seats: v })}
                    />
                    {f.face || f.headcount || f.seats ? (
                      <>
                        <Choices
                          label="Picture every"
                          value={f.intervalS}
                          disabled={!canEdit}
                          onChange={(v) => update(c.id, { intervalS: v })}
                          options={INTERVAL_CHOICES.map((s) => ({ value: s as number, label: intervalLabel(s) }))}
                        />
                        <Choices
                          label="Crew in view (driver / conductor seen)"
                          value={f.crewAllowance}
                          disabled={!canEdit || !f.headcount}
                          onChange={(v) => update(c.id, { crewAllowance: v })}
                          options={[0, 1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
                        />
                      </>
                    ) : null}
                    <View style={kitStyles.wrap}>
                      <Button
                        variant="secondary"
                        label="Watch live"
                        icon={liveLoading === c.id ? undefined : <Video size={16} color={colors.foreground} />}
                        loading={liveLoading === c.id}
                        disabled={offline || c.state === "NO_SIGNAL"}
                        onPress={() => void watch(c.id)}
                        accessibilityHint="Opens the live camera in the browser"
                      />
                      <Button
                        variant="secondary"
                        label="Mark seats"
                        icon={<Armchair size={16} color={colors.foreground} />}
                        onPress={() => router.push(to(`cameras/${busId}/seats`, { channel: c.id, bus: busLabel }))}
                      />
                    </View>
                    {liveError[c.id] ? <Text style={[TYPE.labelStrong, { color: colors.danger }]}>{liveError[c.id]}</Text> : null}
                  </Card>
                );
              })}

              {anyHeadcount ? (
                <Card>
                  <Choices
                    label="Head count tolerance"
                    value={tol}
                    disabled={!canEdit}
                    onChange={setTolerance}
                    options={[0, 1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))}
                  />
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                    Alert only when the count is higher than boarded students + crew + this number, on 3 pictures in a row.
                  </Text>
                </Card>
              ) : null}

              {canEdit ? (
                <View style={{ gap: SPACING.sm }}>
                  <Button size="lg" label="Save" loading={save.isPending} disabled={!dirty} onPress={onSave} />
                  {dirty ? (
                    <Button
                      variant="secondary"
                      label="Undo changes"
                      onPress={() => {
                        setFns(data.functions);
                        setTolerance(data.headcountTolerance);
                      }}
                    />
                  ) : null}
                </View>
              ) : (
                <Alert tone="info" title="View only">
                  Only transport engineers can change camera settings.
                </Alert>
              )}
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}
