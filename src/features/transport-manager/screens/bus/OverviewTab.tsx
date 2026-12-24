/** Bus monitor → Overview (web BusOverviewTab): recorder and cameras (with settings), live position, roll call, crew, runs, Face ID captures. */
import { useMemo, useState } from "react";
import { router } from "expo-router";
import { Linking, StyleSheet, View } from "react-native";
import { Camera, Cpu, MapPin, Phone, RefreshCw, Settings2, Users } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, SectionTitle } from "@/components/ui";
import { RADII } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { fuelLine } from "@/features/shared/fuel-words";
import { useCheckRecorder, useSaveRecorder } from "../../api";
import { CHANNEL_LABEL, CHANNEL_TONE, healthAgeText } from "../../components/channel";
import { FleetMap } from "../../components/FleetMap";
import { BadgeRow, Body, InfoTile, Muted, Sheet, TileGrid } from "../../components/kit";
import { RollCallSummary } from "../../components/RollCallSummary";
import { freshnessLabel, gpsFreshness, runStatusLabel, runStatusTone, sentence, timeIst } from "../../format";
import type { BusMonitorDetail } from "../../schemas";

export function OverviewTab({ detail }: { detail: BusMonitorDetail }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const { bus, crew, gps, mdvr, gateDevices, todayTrips, recentCaptures } = detail;
  const check = useCheckRecorder(bus.id);
  const [checkNote, setCheckNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const rollCallTrip = todayTrips.find((t) => t.status === "IN_PROGRESS") || todayTrips.find((t) => t.status === "SCHEDULED") || null;
  const stops = useMemo(
    () =>
      [...(detail.mapRoute?.stops ?? [])]
        .sort((a, b) => a.order - b.order)
        .map((s, i) => ({ id: s.id, name: s.name, latitude: s.latitude, longitude: s.longitude, current: detail.mapRoute?.currentStopIndex === i })),
    [detail.mapRoute]
  );

  const checkNow = () =>
    check.mutate(undefined, {
      onSuccess: (d) =>
        setCheckNote({
          ok: d.online,
          text: !d.online
            ? "Recorder is offline: the bus is switched off or has no 4G signal."
            : d.checked
              ? "Recorder is online. Camera status updated."
              : "Recorder is online but did not report camera status. You can still start live view.",
        }),
      onError: (e) => setCheckNote({ ok: false, text: e.message }),
    });

  return (
    <>
      <Card>
        <View style={styles.header}>
          <Cpu size={20} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <SectionTitle>Recorder and cameras</SectionTitle>
            <Muted>{mdvr ? `Device ID ${mdvr.deviceIdNo}` : "No recorder set up for this bus yet"}</Muted>
          </View>
        </View>
        <TileGrid>
          <InfoTile label="Server 1 (CMSV6)" value={mdvr?.server1Host || "Not set"} />
          <InfoTile label="Server 2 (JT808)" value={mdvr?.server2Host || "Not set"} />
          <InfoTile
            label="Voltage and 4G signal"
            value={`${mdvr?.voltageV != null ? `${mdvr.voltageV.toFixed(1)} V` : "Not set"} · ${mdvr?.signalDbm != null ? `${mdvr.signalDbm} dBm` : "No signal"}`}
          />
          <InfoTile
            label="SD storage"
            value={mdvr?.sdUsedGb != null && mdvr?.sdTotalGb != null ? `${mdvr.sdUsedGb.toFixed(1)} / ${mdvr.sdTotalGb.toFixed(1)} GB` : "Not set"}
          />
          <InfoTile label="Fuel and odometer" value={fuelLine(detail.fuel)} />
        </TileGrid>
        <View style={styles.header}>
          <Body strong>Cameras (from the recorder)</Body>
          <View style={{ flex: 1 }} />
          <Muted>{healthAgeText(mdvr?.channelHealthAt)}</Muted>
        </View>
        {mdvr && mdvr.channels.length > 0 ? (
          <View style={{ gap: 6 }}>
            {mdvr.channels.map((c) => (
              <View key={c.id} style={[styles.channel, { borderColor: colors.border }]}>
                <Body numberOfLines={1}>{`${c.id} · ${c.name || c.id}`}</Body>
                <View style={{ flex: 1 }} />
                <Badge tone={CHANNEL_TONE[c.state]} dot={c.state === "LIVE"}>{CHANNEL_LABEL[c.state]}</Badge>
                {c.recording === false && c.state === "LIVE" ? <Badge tone="amber">Not recording</Badge> : null}
              </View>
            ))}
          </View>
        ) : (
          <Muted>Ask your transport admin to link this bus's recorder in Bus Data Sources to see its cameras.</Muted>
        )}
        <Muted>{`Firmware: ${mdvr?.firmwareApp || "Not set"} · Snapshot every ${mdvr?.snapshotIntervalS || 300} s`}</Muted>
        {gateDevices.length > 0 ? (
          <>
            <Body strong>Paired door and recorder devices</Body>
            <BadgeRow>
              {gateDevices.map((d) => (
                <Badge key={d.id} tone="blue">{`${d.kind} · ${d.deviceMac} (${d.door})`}</Badge>
              ))}
            </BadgeRow>
          </>
        ) : null}
        {checkNote ? <Alert tone={checkNote.ok ? "success" : "warning"}>{checkNote.text}</Alert> : null}
        <View style={styles.buttons}>
          {mdvr ? <Button style={styles.flex} variant="secondary" label="Check now" icon={<RefreshCw size={16} color={colors.primary} />} loading={check.isPending} onPress={checkNow} /> : null}
          <Button style={styles.flex} variant="secondary" label="Settings" icon={<Settings2 size={16} color={colors.primary} />} onPress={() => setEditing(true)} />
        </View>
      </Card>

      <Card>
        <View style={styles.header}>
          <MapPin size={20} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <SectionTitle>Live bus position</SectionTitle>
            <Muted>
              {gps
                ? gpsFreshness(gps.ageSeconds) === "live"
                  ? `${gps.latitude.toFixed(5)}, ${gps.longitude.toFixed(5)} · ${Math.round(gps.speedKmh)} km/h (${gps.ageSeconds} s ago)`
                  : `${freshnessLabel(gps.ageSeconds)}. The map shows where it was.`
                : "No live GPS position yet"}
            </Muted>
          </View>
        </View>
        {gps || stops.length >= 2 ? (
          <View style={[styles.map, { borderColor: colors.border }]}>
            <FleetMap
              accessibilityLabel={`Map of Bus ${bus.busNumber}${detail.mapRoute?.name ? ` on ${detail.mapRoute.name}` : ""}`}
              buses={gps ? [{ id: bus.id, label: `Bus ${bus.busNumber}`, latitude: gps.latitude, longitude: gps.longitude, freshness: gpsFreshness(gps.ageSeconds) }] : []}
              stops={stops}
            />
          </View>
        ) : (
          <EmptyState icon={<MapPin size={22} color={colors.mutedForeground} />} title="GPS offline" description="Waiting for a position from the bus GPS or the recorder's JT808 bridge." />
        )}
        {detail.mapRoute?.name ? <Muted>{`Route on the map: ${detail.mapRoute.name}`}</Muted> : null}
        {!gps && stops.length >= 2 ? <Muted>GPS offline. Showing the route only.</Muted> : null}
      </Card>

      {rollCallTrip ? <RollCallSummary tripId={rollCallTrip.tripId} /> : null}

      <Card>
        <View style={styles.header}>
          <Users size={20} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <SectionTitle>Crew and today's runs</SectionTitle>
            <Muted>{`Capacity: ${bus.capacity ?? "Not set"} · Route: ${bus.routeName || "Not set"}`}</Muted>
          </View>
        </View>
        <TileGrid>
          <CrewTile label="Driver" name={crew.driverName} phone={crew.driverPhone} />
          <CrewTile label="Conductor" name={crew.conductorName} phone={crew.conductorPhone} />
        </TileGrid>
        {todayTrips.length === 0 ? (
          <Muted>No runs scheduled for this bus today.</Muted>
        ) : (
          todayTrips.map((t) => (
            <View key={t.tripId} style={[styles.run, { borderColor: colors.border }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Body strong numberOfLines={1}>{`${t.shiftName || "Shift not set"}${t.startTime ? ` (${t.startTime})` : ""}`}</Body>
                <Muted numberOfLines={1}>{t.routeName || "Route not set"}</Muted>
                <BadgeRow>
                  <Badge tone={runStatusTone(t.status)} dot={t.status === "IN_PROGRESS"}>{runStatusLabel(t.status)}</Badge>
                  <Badge>{`${t.boarded}/${t.assigned} boarded`}</Badge>
                </BadgeRow>
              </View>
              <Button variant="secondary" label="Open" onPress={() => router.push(to("map", { tripId: t.tripId }))} />
            </View>
          ))
        )}
      </Card>

      <Card>
        <View style={styles.header}>
          <Camera size={20} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <SectionTitle>Face ID captures today</SectionTitle>
            <Muted>{`${detail.captureStats.matched} matched · ${detail.captureStats.unauthorized} unknown · ${detail.captureStats.rejected} rejected`}</Muted>
          </View>
        </View>
        {recentCaptures.length === 0 ? (
          <Muted>No face-camera captures for this bus today.</Muted>
        ) : (
          recentCaptures.map((cap) => (
            <View key={cap.id} style={[styles.run, { backgroundColor: colors.subtle, borderColor: colors.subtle }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Body strong numberOfLines={1}>{cap.matchedStudentName || (cap.outcome === "UNAUTHORIZED" ? "Unidentified person" : "No match")}</Body>
                <Muted numberOfLines={1}>{`${timeIst(cap.capturedAt)} · Door ${cap.door}${cap.matchDistance != null ? ` · distance ${cap.matchDistance.toFixed(3)}` : ""}`}</Muted>
              </View>
              <Badge tone={cap.outcome === "BOARDED" || cap.outcome === "PRESENCE" ? "green" : cap.outcome === "UNAUTHORIZED" || cap.outcome === "WRONG_BUS" ? "red" : "neutral"}>
                {sentence(String(cap.outcome || cap.status))}
              </Badge>
            </View>
          ))
        )}
      </Card>

      <RecorderSettingsSheet detail={detail} open={editing} onClose={() => setEditing(false)} />
    </>
  );
}

function CrewTile({ label, name, phone }: { label: string; name: string | null; phone: string | null }) {
  const { colors } = useTheme();
  return (
    <InfoTile
      label={label}
      value={
        <View style={{ gap: 4 }}>
          <Body strong numberOfLines={1}>{name || "Not set"}</Body>
          {phone ? (
            <Button
              variant="ghost"
              label={phone}
              icon={<Phone size={14} color={colors.primary} />}
              accessibilityLabel={`Call ${label.toLowerCase()} ${name ?? ""} at ${phone}`}
              onPress={() => void Linking.openURL(`tel:${phone}`)}
              style={{ alignSelf: "flex-start", paddingHorizontal: 0 }}
            />
          ) : (
            <Muted>No phone</Muted>
          )}
        </View>
      }
    />
  );
}

/** Recorder settings form (PUT mdvr-status). The server decides who may edit (engineer present → read-only). */
function RecorderSettingsSheet({ detail, open, onClose }: { detail: BusMonitorDetail; open: boolean; onClose: () => void }) {
  const { mdvr, bus } = detail;
  const save = useSaveRecorder(bus.id);
  const [deviceIdNo, setDeviceIdNo] = useState(mdvr?.deviceIdNo || "");
  const [plateNo, setPlateNo] = useState(mdvr?.plateNo || bus.registrationNo || "");
  const [server1Host, setServer1Host] = useState(mdvr?.server1Host || "");
  const [server2Host, setServer2Host] = useState(mdvr?.server2Host || "");
  const [cmsv6BaseUrl, setCmsv6BaseUrl] = useState(mdvr?.cmsv6BaseUrl || "");
  const [streamLiveUrl, setStreamLiveUrl] = useState(mdvr?.streamLiveUrl || "");
  const [snapshot, setSnapshot] = useState(String(mdvr?.snapshotIntervalS || 300));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const submit = () => {
    setError(null);
    setSaved(false);
    const snap = Number(snapshot);
    if (!deviceIdNo.trim()) return setError("Enter the recorder device ID.");
    if (!Number.isFinite(snap) || snap < 30 || snap > 3600) return setError("Snapshot interval must be 30 to 3600 seconds.");
    const url = (v: string) => (v.trim() ? v.trim() : null);
    if (cmsv6BaseUrl.trim() && !/^https?:\/\//i.test(cmsv6BaseUrl.trim())) return setError("The CMSV6 portal URL must start with http:// or https://.");
    save.mutate(
      {
        deviceIdNo: deviceIdNo.trim(),
        plateNo: url(plateNo),
        server1Host: url(server1Host),
        server2Host: url(server2Host),
        cmsv6BaseUrl: url(cmsv6BaseUrl),
        streamLiveUrl: url(streamLiveUrl),
        snapshotIntervalS: Math.round(snap),
      },
      {
        onSuccess: () => {
          setSaved(true);
          onClose();
        },
        onError: (e) => setError(e.message),
      }
    );
  };

  return (
    <Sheet open={open} onClose={onClose} title="Recorder settings" footer={<Button size="lg" label="Save settings" loading={save.isPending} onPress={submit} />}>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {saved ? <Alert tone="success">Recorder settings saved.</Alert> : null}
      <Field label="Recorder device ID (required)">
        <Input value={deviceIdNo} onChangeText={setDeviceIdNo} placeholder="e.g. 1001" autoCapitalize="none" autoCorrect={false} />
      </Field>
      <Field label="Plate number">
        <Input value={plateNo} onChangeText={setPlateNo} placeholder={bus.registrationNo} autoCapitalize="characters" autoCorrect={false} />
      </Field>
      <Field label="Server 1 (CMSV6)">
        <Input value={server1Host} onChangeText={setServer1Host} placeholder="fleet.lagaam.in" autoCapitalize="none" autoCorrect={false} />
      </Field>
      <Field label="Server 2 (JT808 bridge)">
        <Input value={server2Host} onChangeText={setServer2Host} placeholder="vps-ip:9808" autoCapitalize="none" autoCorrect={false} />
      </Field>
      <Field label="CMSV6 portal URL">
        <Input value={cmsv6BaseUrl} onChangeText={setCmsv6BaseUrl} placeholder="https://cmsv6.example.com" keyboardType="url" autoCapitalize="none" autoCorrect={false} />
      </Field>
      <Field label="Snapshot interval (seconds)" hint="30 to 3600">
        <Input value={snapshot} onChangeText={setSnapshot} keyboardType="number-pad" />
      </Field>
      <Field label="Live 720p stream URL (HLS or embed)">
        <Input value={streamLiveUrl} onChangeText={setStreamLiveUrl} placeholder="https://stream.campusfleet.in/hls/bus-37/ch2.m3u8" keyboardType="url" autoCapitalize="none" autoCorrect={false} />
      </Field>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  channel: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: RADII.control, paddingHorizontal: 10, flexWrap: "wrap" },
  buttons: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  flex: { flexGrow: 1 },
  map: { height: 260, borderRadius: RADII.control, overflow: "hidden", borderWidth: 1 },
  run: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: RADII.control, padding: 10 },
});
