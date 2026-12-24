/**
 * /engineer/data-sources: one card per bus showing which device feeds it (live position source, video recorder,
 * ESP32 GPS unit / RFID reader, door cameras), choose the position source and link a recorder (web: BusDataSourcesView).
 */
import { useMemo, useState, type ReactNode } from "react";
import { router } from "expo-router";
import { Text, View } from "react-native";
import { Cable, Camera, Cpu, DoorOpen, MapPin, Search, Video } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Input, QueryState, Screen, Skeleton, Segmented, WithInfo } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useDataSources, useLinkRecorder, useRecorders, useScreenFocused, useSetLocationSource } from "./api";
import { Lead, Mono, Sheet, kitStyles } from "./components/kit";
import { LOCATION_KINDS, type DataSourceRow, type LocationKind, type LocationSetting } from "./schemas";

const SETTING_OPTIONS: { value: LocationSetting; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "recorder", label: "Recorder" },
  { value: "gps_device", label: "GPS unit" },
  { value: "phone", label: "Phone" },
];
const LONG: Record<LocationSetting, string> = {
  auto: "Automatic (best device reporting now)",
  recorder: "Video recorder (Lagaam)",
  gps_device: "GPS unit / ESP32",
  phone: "Driver's phone",
};
const SHORT: Record<LocationKind, string> = { recorder: "Recorder", gps_device: "GPS unit", phone: "Phone" };

export function DataSourcesScreen() {
  const focused = useScreenFocused();
  const query = useDataSources({ poll: focused });
  const [q, setQ] = useState("");
  const [linkFor, setLinkFor] = useState<DataSourceRow | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const { colors } = useTheme();

  return (
    <Screen onRefresh={() => query.refetch()}>
      <WithInfo label="Bus data sources" info={{ text: "Each bus gets its live position, cameras, GPS unit, RFID reader and door cameras from the devices linked here." }}>
        <Lead>Which device feeds each bus.</Lead>
      </WithInfo>
      <View style={{ gap: 6 }}>
        <View style={kitStyles.row}>
          <Search size={16} color={colors.mutedForeground} />
          <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Find a bus</Text>
        </View>
        <Input value={q} onChangeText={setQ} placeholder="Bus number or registration" accessibilityLabel="Find a bus" autoCorrect={false} />
      </View>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      <QueryState query={query} skeleton={<Skeleton lines={3} height={200} />}>
        {(data) => (
          <BusList
            data={data.rows}
            q={q}
            canEdit={data.canEdit}
            settingSaved={data.settingSaved}
            onLink={setLinkFor}
            onMessage={setMessage}
          />
        )}
      </QueryState>
      <LinkRecorderSheet
        row={linkFor}
        rows={query.data?.rows ?? []}
        onClose={() => setLinkFor(null)}
        onDone={(text) => {
          setLinkFor(null);
          setMessage({ tone: "success", text });
        }}
      />
    </Screen>
  );
}

function BusList({
  data,
  q,
  canEdit,
  settingSaved,
  onLink,
  onMessage,
}: {
  data: DataSourceRow[];
  q: string;
  canEdit: boolean;
  settingSaved: boolean;
  onLink: (r: DataSourceRow) => void;
  onMessage: (m: { tone: "success" | "danger"; text: string }) => void;
}) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const setSource = useSetLocationSource();
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return data.filter((r) => !n || `bus ${r.busNumber} ${r.registrationNo ?? ""}`.toLowerCase().includes(n));
  }, [data, q]);

  const choose = (row: DataSourceRow, value: LocationSetting) => {
    if (value === row.locationSource) return;
    setSource.mutate(
      { busId: row.busId, locationSource: value },
      {
        onSuccess: () => onMessage({ tone: "success", text: `Bus ${row.busNumber}: position now from ${LONG[value]}.` }),
        onError: (e) => onMessage({ tone: "danger", text: e.message }),
      }
    );
  };

  return (
    <>
      {!settingSaved ? (
        <Alert tone="warning" title="Position source cannot be saved yet">
          The database update for position sources is not applied yet. Until then every bus uses Automatic.
        </Alert>
      ) : null}
      {shown.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Cable size={22} color={colors.mutedForeground} />}
            title={data.length ? "No bus matches" : "No buses on your campus"}
            description={data.length ? "Try another bus number." : "Your campus is assigned when an administrator sets your role on Accounts and roles."}
          />
        </Card>
      ) : null}
      {shown.map((row) => {
        const reporting = LOCATION_KINDS.filter((k) => row.lastSeen[k]);
        const pending = setSource.isPending && setSource.variables?.busId === row.busId;
        return (
          <Card key={row.busId}>
            <View style={kitStyles.between}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>Bus {row.busNumber}</Text>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                  {row.registrationNo || "Registration not set"}
                </Text>
              </View>
              {reporting.length > 0 ? (
                <Badge tone="green" dot>
                  Position live
                </Badge>
              ) : (
                <Badge>No position now</Badge>
              )}
            </View>

            <Section icon={<MapPin size={16} color={colors.mutedForeground} />} label="Live position from">
              <Text style={[TYPE.body, { color: colors.foreground }]}>{LONG[row.locationSource]}</Text>
              {canEdit && settingSaved ? (
                <View style={{ opacity: pending ? 0.55 : 1 }} pointerEvents={pending ? "none" : "auto"}>
                  <Segmented options={SETTING_OPTIONS} value={row.locationSource} onChange={(v) => choose(row, v)} />
                </View>
              ) : null}
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                {row.locationSource === "auto" ? "The first device reporting in the last 90 s is used." : "Falls back to another device if this one stops for 90 s."}
              </Text>
              <View style={kitStyles.wrap}>
                {LOCATION_KINDS.map((k) => (
                  <Badge key={k} tone={row.lastSeen[k] ? "green" : "neutral"}>
                    {`${SHORT[k]}: ${row.lastSeen[k] ? "reporting" : "silent"}`}
                  </Badge>
                ))}
              </View>
            </Section>

            <Section icon={<Video size={16} color={colors.mutedForeground} />} label="Cameras (video recorder)">
              {row.recorder ? (
                <View style={kitStyles.wrap}>
                  <Mono>{row.recorder.deviceId}</Mono>
                  <Badge tone={row.recorder.online ? "green" : "neutral"}>{row.recorder.online ? "Online" : row.recorder.online === false ? "Offline" : "Not checked"}</Badge>
                  {row.recorder.channels > 0 ? <Badge>{`${row.recorder.channels} cameras`}</Badge> : null}
                </View>
              ) : (
                <View style={{ gap: SPACING.sm }}>
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Not linked</Text>
                  {canEdit ? (
                    <Button variant="secondary" label="Link recorder" icon={<Camera size={16} color={colors.foreground} />} onPress={() => onLink(row)} />
                  ) : null}
                </View>
              )}
            </Section>

            <Section icon={<Cpu size={16} color={colors.mutedForeground} />} label="GPS unit / RFID reader (ESP32)">
              <Text style={[TYPE.body, { color: colors.foreground }]}>
                GPS: <Mono>{row.gpsDeviceId || "Not set"}</Mono>
              </Text>
              <Text style={[TYPE.body, { color: colors.foreground }]}>
                RFID: <Mono>{row.rfidDeviceId || "Not set"}</Mono>
              </Text>
              <Button variant="ghost" label="Change in ESP32 readers" onPress={() => router.push(to("esp32"))} style={{ alignSelf: "flex-start", paddingHorizontal: 0 }} />
            </Section>

            <Section icon={<DoorOpen size={16} color={colors.mutedForeground} />} label="Door cameras">
              <Text style={[TYPE.body, { color: colors.foreground }]}>{row.doorCameras ? `${row.doorCameras} paired` : "None"}</Text>
            </Section>
          </Card>
        );
      })}
    </>
  );
}

function Section({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: SPACING.md, paddingTop: SPACING.md, borderTopWidth: 1, borderColor: colors.border }}>
      <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: colors.subtle, alignItems: "center", justifyContent: "center" }}>{icon}</View>
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <Text style={[TYPE.labelStrong, { color: colors.mutedForeground }]}>{label}</Text>
        {children}
      </View>
    </View>
  );
}

export function LinkRecorderSheet({
  row,
  rows,
  onClose,
  onDone,
}: {
  row: DataSourceRow | null;
  rows: DataSourceRow[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { colors } = useTheme();
  const recorders = useRecorders(Boolean(row));
  const link = useLinkRecorder();
  const [error, setError] = useState<string | null>(null);
  const busLabel = (id: number | null) => (id == null ? null : rows.find((r) => r.busId === id)?.busNumber ?? id);

  return (
    <Sheet open={Boolean(row)} onClose={onClose} title={row ? `Link a recorder to Bus ${row.busNumber}` : "Link a recorder"}>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <QueryState query={recorders} skeleton={<Skeleton lines={2} height={64} />}>
        {(d) =>
          !d.configured ? (
            <Alert tone="warning">Lagaam is not set up yet (CMSV6 settings).</Alert>
          ) : d.devices.length === 0 ? (
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No recorders in the Lagaam account.</Text>
          ) : (
            <View style={{ gap: SPACING.sm }}>
              {d.devices.map((dev) => {
                const other = dev.linkedBusId != null && dev.linkedBusId !== row?.busId ? busLabel(dev.linkedBusId) : null;
                const suggested = dev.suggestedBusId === row?.busId;
                return (
                  <View key={dev.deviceId} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm }}>
                    <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{dev.plate || dev.deviceId}</Text>
                    <Mono>{dev.deviceId}</Mono>
                    <View style={kitStyles.wrap}>
                      {suggested ? <Badge tone="blue">Name matches this bus</Badge> : null}
                      {other != null ? <Badge tone="amber">{`Now on Bus ${other}`}</Badge> : null}
                    </View>
                    <Button
                      label={other != null ? "Move here" : "Link"}
                      loading={link.isPending && link.variables?.deviceId === dev.deviceId}
                      disabled={link.isPending}
                      onPress={() => {
                        if (!row) return;
                        setError(null);
                        link.mutate(
                          { deviceId: dev.deviceId, busId: row.busId },
                          { onSuccess: () => onDone(`Recorder ${dev.deviceId} linked to Bus ${row.busNumber}.`), onError: (e) => setError(e.message) }
                        );
                      }}
                    />
                  </View>
                );
              })}
            </View>
          )
        }
      </QueryState>
    </Sheet>
  );
}
