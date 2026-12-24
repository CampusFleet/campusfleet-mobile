/**
 * Bus monitor → Live camera and Recordings (web BusLiveFeedTab / BusRecordingsTab), with the seat check card.
 *
 * The app has no video player module (expo-video is not in this build), so a live camera opens its HLS stream
 * in the in-app browser, which plays HLS on iOS and Android. Recordings are H.265 FLV, which phone browsers cannot
 * play: the app lists them and opens that time on the website. See docs/phases/rebuild-phase-3-manager.md.
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { Armchair, ChevronLeft, ChevronRight, ExternalLink, Film, Play, RefreshCw, Video } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, IconButton, SectionTitle, Skeleton, WithInfo } from "@/components/ui";
import { RADII } from "@/constants/theme";
import { API_BASE_URL } from "@/lib/config";
import { useTheme } from "@/lib/theme-context";
import { useCheckRecorder, useLiveUrl, useRecordings, useSeatCheck } from "../../api";
import { CHANNEL_LABEL, CHANNEL_TONE, healthAgeText, offlineText } from "../../components/channel";
import { BadgeRow, Body, ChipTabs, Muted } from "../../components/kit";
import { dateLabel, hhmm, shiftDate, todayIst } from "../../format";
import type { BusMonitorDetail, Recording } from "../../schemas";

export function LiveTab({ detail }: { detail: BusMonitorDetail }) {
  const { colors } = useTheme();
  const { mdvr, bus } = detail;
  const channels = mdvr?.channels ?? [];
  const [channel, setChannel] = useState<string>(channels.find((c) => c.state === "LIVE")?.id ?? channels[0]?.id ?? "CH1");
  const live = useLiveUrl(bus.id);
  const check = useCheckRecorder(bus.id);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const offline = mdvr?.online === false;

  const watch = () => {
    setNote(null);
    live.mutate(channel, {
      onSuccess: async (d) => {
        await WebBrowser.openBrowserAsync(d.hlsUrl, { dismissButtonStyle: "close", enableBarCollapsing: true }).catch(() =>
          setNote({ ok: false, text: "Could not open the video player on this phone." })
        );
      },
      onError: (e) => setNote({ ok: false, text: e.message }),
    });
  };
  const checkNow = () =>
    check.mutate(undefined, {
      onSuccess: (d) =>
        setNote({
          ok: d.online,
          text: !d.online ? "Recorder is offline: the bus is switched off or has no 4G signal." : d.checked ? "Recorder is online. Camera status updated." : "Recorder is online but did not report camera status. You can still start live view.",
        }),
      onError: (e) => setNote({ ok: false, text: e.message }),
    });

  if (!mdvr) {
    return (
      <Card>
        <EmptyState icon={<Video size={22} color={colors.mutedForeground} />} title="No recorder linked" description="Ask your transport admin to link this bus's recorder in Bus Data Sources." />
      </Card>
    );
  }
  return (
    <>
      <Card>
        <SectionTitle>Live camera</SectionTitle>
        <Muted>{`Recorder ${mdvr.deviceIdNo} · ${offline ? offlineText(mdvr.lastHeartbeat) : healthAgeText(mdvr.channelHealthAt)}`}</Muted>
        {channels.length > 0 ? (
          <ChipTabs label="Camera" value={channel} onChange={setChannel} options={channels.map((c) => ({ value: c.id, label: `${c.id} · ${c.name || c.id} · ${CHANNEL_LABEL[c.state]}` }))} />
        ) : (
          <Muted>The recorder has not reported its cameras yet. Tap Check now.</Muted>
        )}
        {channels.find((c) => c.id === channel) ? (
          <BadgeRow>
            {(() => {
              const c = channels.find((x) => x.id === channel)!;
              return <Badge tone={CHANNEL_TONE[c.state]} dot={c.state === "LIVE"}>{`${c.id}: ${CHANNEL_LABEL[c.state]}`}</Badge>;
            })()}
          </BadgeRow>
        ) : null}
        {offline ? (
          <Alert tone="warning" title="Recorder offline">
            The bus is switched off or has no 4G signal. Tap Check now when the bus is running.
          </Alert>
        ) : null}
        {note ? <Alert tone={note.ok ? "success" : "warning"}>{note.text}</Alert> : null}
        <Button size="lg" label={`Watch ${channel} live`} icon={<Play size={18} color={colors.primaryForeground} />} loading={live.isPending} disabled={channels.length === 0} onPress={watch} />
        <Button variant="secondary" label="Check now" icon={<RefreshCw size={16} color={colors.primary} />} loading={check.isPending} onPress={checkNow} />
        <WithInfo label="Live camera" info={{ text: "Video opens in the phone's player. To keep a picture, take a screenshot." }}>
          <Muted>Video uses the bus's 4G data. Every view is logged.</Muted>
        </WithInfo>
      </Card>
      <SeatCheckCard busId={bus.id} />
    </>
  );
}

/** Latest camera seat check of the bus (web SeatCheckCard). */
function SeatCheckCard({ busId }: { busId: number }) {
  const { colors } = useTheme();
  const q = useSeatCheck(busId, true);
  if (q.data === undefined) return null;
  const c = q.data;
  const cannotSee = c ? c.hidden.length + c.far.length : 0;
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Armchair size={20} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <SectionTitle>{c ? `Seat check · ${c.channel}` : "Seat check"}</SectionTitle>
          <Muted>{c ? healthAgeText(c.checked_at) : "No seat check yet"}</Muted>
        </View>
      </View>
      {!c ? <Muted>Turn on "Seat check" for a camera and mark its seats in Transport admin → Bus Fleet → Cameras. It runs every 2 minutes during trips.</Muted> : null}
      {c?.camera_moved ? (
        <Alert tone="warning" title="Camera has moved">
          The picture no longer matches the seats, so the check is paused. Point the camera back, or mark the seats again.
        </Alert>
      ) : null}
      {c && !c.camera_moved ? (
        <>
          <BadgeRow>
            <Badge tone="blue">{`${c.occupied.length} seats taken`}</Badge>
            <Badge tone={c.unmarked.length ? "red" : "green"}>{c.unmarked.length ? `${c.unmarked.length} without attendance` : "All taken seats have attendance"}</Badge>
            {c.object_seats.length > 0 ? <Badge tone="amber">{`${c.object_seats.length} non-human / bag`}</Badge> : null}
            {cannotSee > 0 ? <Badge>{`${cannotSee} seats the camera cannot see`}</Badge> : null}
            {c.not_on_seat ? <Badge tone="amber">{`${c.not_on_seat} standing`}</Badge> : null}
          </BadgeRow>
          {c.unmarked.length > 0 ? <Body>{`Seats without attendance: ${c.unmarked.join(", ")}`}</Body> : null}
          {c.object_seats.length > 0 ? <Body>{`Non-human / bag detected: ${c.object_seats.join(", ")}`}</Body> : null}
          <Muted>Review proofs and resolve them in Security → Seat checks.</Muted>
        </>
      ) : null}
    </Card>
  );
}

export function RecordingsTab({ detail, initialDate, highlightAt }: { detail: BusMonitorDetail; initialDate?: string; highlightAt?: string }) {
  const { colors } = useTheme();
  const today = todayIst();
  const [date, setDate] = useState(initialDate && initialDate <= today ? initialDate : today);
  const [searched, setSearched] = useState<string | null>(null);
  const q = useRecordings(detail.bus.id, searched);
  const names = new Map((detail.mdvr?.channels ?? []).map((c) => [c.id, c.name]));

  if (!detail.mdvr) {
    return (
      <Card>
        <EmptyState icon={<Film size={22} color={colors.mutedForeground} />} title="No recorder linked" description="Ask your transport admin to link this bus's recorder first." />
      </Card>
    );
  }
  const byChannel = new Map<string, Recording[]>();
  for (const r of q.data ?? []) byChannel.set(r.channel, [...(byChannel.get(r.channel) ?? []), r]);
  const openOnWeb = (r: Recording) =>
    void WebBrowser.openBrowserAsync(
      `${API_BASE_URL}/transport-manager/buses/${detail.bus.id}?tab=recordings&date=${encodeURIComponent(searched ?? date)}&at=${encodeURIComponent(hhmm(r.startS))}`,
      { dismissButtonStyle: "close" }
    );

  return (
    <Card>
      <SectionTitle>Recordings</SectionTitle>
      <Muted>Video stored on the bus recorder's disk. The bus must be switched on to search it.</Muted>
      {highlightAt ? <Alert tone="info" title={`Jump to around ${highlightAt} IST`}>{`Tap Search to list recordings from ${dateLabel(date)}.`}</Alert> : null}
      <View style={styles.dateRow}>
        <IconButton label="Previous day" icon={<ChevronLeft size={20} color={colors.foreground} />} onPress={() => setDate(shiftDate(date, -1))} />
        <View style={{ flex: 1, alignItems: "center" }}>
          <Body strong>{dateLabel(date)}</Body>
          <Muted>{date === today ? "Today" : date}</Muted>
        </View>
        <IconButton label="Next day" icon={<ChevronRight size={20} color={colors.foreground} />} disabled={date >= today} onPress={() => setDate(shiftDate(date, 1))} />
      </View>
      <Button label="Search" loading={q.isFetching} onPress={() => (searched === date ? void q.refetch() : setSearched(date))} />
      {q.isError ? <Alert tone="danger" title="Could not search the recorder">{q.error.message}</Alert> : null}
      {searched && q.isLoading ? <Skeleton lines={2} height={48} /> : null}
      {q.data && q.data.length === 0 ? (
        <EmptyState icon={<Film size={22} color={colors.mutedForeground} />} title="No video on the recorder for this day" description="The disk may have been overwritten, or the bus was off all day." />
      ) : null}
      {q.data && q.data.length > 0 ? (
        <Alert tone="info" title="Playback opens on the website">
          These recordings use a video format phones cannot play in the app. Tap a time to open it on the CampusFleet website (sign in there once).
        </Alert>
      ) : null}
      {Array.from(byChannel.entries()).map(([ch, list]) => (
        <View key={ch} style={{ gap: 6 }}>
          <Body strong>{`${ch} · ${names.get(ch) || ch}`}</Body>
          <View style={styles.times}>
            {list.map((r, i) => {
              const near = highlightAt && hhmm(r.startS) <= highlightAt && hhmm(r.endS) >= highlightAt;
              return (
                <Button
                  key={`${r.startS}-${i}`}
                  variant={near ? "primary" : "secondary"}
                  disabled={r.playable === false}
                  label={`${hhmm(r.startS)}–${hhmm(r.endS)} · ${r.sizeMb} MB${r.alarm ? " · alarm" : ""}`}
                  icon={<ExternalLink size={14} color={near ? colors.primaryForeground : colors.primary} />}
                  accessibilityHint="Opens this recording on the website"
                  onPress={() => openOnWeb(r)}
                  style={[styles.time, r.alarm && !near ? { borderColor: colors.warningBorder, backgroundColor: colors.warningSoft } : null]}
                />
              );
            })}
          </View>
        </View>
      ))}
      <Muted>Times are IST. Recordings come from the bus over 4G; the bus must stay switched on.</Muted>
    </Card>
  );
}

const styles = StyleSheet.create({
  dateRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  times: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  time: { borderRadius: RADII.control },
});
