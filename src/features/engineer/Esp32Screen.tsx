/**
 * /engineer/esp32: ESP32 bus readers (new readers detected on the network appear first; pair, reassign, unlink)
 * and door cameras / readers with device keys (pair by MAC, health, rotate key, revoke).
 * Web: ESP32CardHolderIssuanceView + GateDevicesPanel.
 */
import { useMemo, useState } from "react";
import { router } from "expo-router";
import { Alert as RNAlert, Share, Text, View } from "react-native";
import { Bus as BusIcon, Camera, Cpu, KeyRound, MonitorSmartphone, Plus, Power, Radio, RefreshCw, Trash2, Wifi, WifiOff } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Segmented, Skeleton } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import {
  useDataSources,
  useDismissDetected,
  useGateDevices,
  useLatestTap,
  usePairGateDevice,
  usePairReader,
  useRevokeGateDevice,
  useScreenFocused,
} from "./api";
import { BusPickerSheet } from "./components/BusPickerSheet";
import { CardHeader, Choices, KeyValues, Lead, Mono, dateTime, kitStyles, timeAgo } from "./components/kit";
import { isReaderActive } from "./logic";
import type { DeskBus, GateDevice, PairResult } from "./schemas";

const norm = (v: string | null | undefined) => (v ? v.toLowerCase().trim() : "");

/** Buses limited to the engineer's campuses when the scoped list (Bus data sources) is known. */
export function useCampusBuses(all: DeskBus[]): DeskBus[] {
  const scoped = useDataSources();
  return useMemo(() => {
    const ids = scoped.data ? new Set(scoped.data.rows.map((r) => r.busId)) : null;
    return ids ? all.filter((b) => ids.has(b.id)) : all;
  }, [all, scoped.data]);
}

export function Esp32Screen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const focused = useScreenFocused();
  const tap = useLatestTap(focused);
  const gate = useGateDevices(focused);
  const scoped = useDataSources();

  return (
    <Screen onRefresh={() => Promise.all([tap.refetch(), gate.refetch(), scoped.refetch()])}>
      <View style={kitStyles.wrap}>
        <Button variant="secondary" label="RFID cards" icon={<Radio size={16} color={colors.foreground} />} onPress={() => router.push(to("rfid"))} />
        <Button variant="secondary" label="Bus door displays" icon={<MonitorSmartphone size={16} color={colors.foreground} />} onPress={() => router.push(to("bus-displays"))} />
      </View>
      <Lead>New readers appear at the top. Assign each reader to a bus. Door cameras and readers get a device key below.</Lead>
      <QueryState query={tap} skeleton={<Skeleton lines={3} height={88} />}>
        {(d) => <Readers data={d} />}
      </QueryState>
      <DoorDevices />
    </Screen>
  );
}

function Readers({ data }: { data: NonNullable<ReturnType<typeof useLatestTap>["data"]> }) {
  const { colors } = useTheme();
  const buses = useCampusBuses(data.buses);
  const pair = usePairReader();
  const dismiss = useDismissDetected();
  const [tab, setTab] = useState<"ALL" | "DETECTED" | "ASSIGNED">("ALL");
  const [filter, setFilter] = useState("");
  // deviceId "" = typed by hand: the sheet asks for it first.
  const [assign, setAssign] = useState<{ deviceId: string; busId: number | null } | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "danger" | "info"; text: string } | null>(null);

  const hw = data.hardwareStatus ?? null;
  const active = isReaderActive(hw);
  const mappedMacs = useMemo(() => new Set(data.buses.flatMap((b) => [norm(b.rfidDeviceId), norm(b.gpsDeviceId)]).filter(Boolean)), [data.buses]);
  const detected = useMemo(() => data.unmappedDevices.filter((d) => d.deviceId && !mappedMacs.has(norm(d.deviceId))), [data.unmappedDevices, mappedMacs]);
  const paired = useMemo(() => buses.filter((b) => Boolean(b.rfidDeviceId)), [buses]);
  const q = filter.trim().toLowerCase();
  const shownDetected = detected.filter((d) => !q || d.deviceId.toLowerCase().includes(q));
  const shownPaired = paired.filter(
    (b) => !q || String(b.busNumber).includes(q) || String(b.registrationNo ?? "").toLowerCase().includes(q) || norm(b.rfidDeviceId).includes(q) || norm(b.model).includes(q)
  );
  const showDetected = tab !== "ASSIGNED";
  const showPaired = tab !== "DETECTED";

  const activeBus = hw?.deviceId ? data.buses.find((b) => norm(b.rfidDeviceId) === norm(hw.deviceId)) : null;
  const mapped = Boolean(activeBus || (hw?.isMapped && hw.busNumber && (hw.busId ?? 0) > 0));
  const activeBusNumber = activeBus?.busNumber ?? hw?.busNumber;
  const statusTitle = active ? (mapped ? `Live: Bus ${activeBusNumber}` : "Reader online (not assigned)") : mapped ? `Offline: Bus ${activeBusNumber}` : "Reader offline";
  const statusSub = hw?.deviceId ? `${hw.deviceId} · ${active ? "active now" : `last seen ${timeAgo(hw.lastSeen) || "not known"}`}` : "Waiting for a signal…";

  const confirmAssign = (bus: DeskBus, typed: string) => {
    if (!assign) return;
    setSheetError(null);
    const deviceId = typed.trim();
    if (!deviceId) return setSheetError("Missing the reader's MAC address or device ID.");
    pair.mutate(
      { busId: bus.id, deviceId },
      {
        onSuccess: () => {
          setAssign(null);
          setMessage({ tone: "success", text: `Reader ${deviceId} assigned to Bus ${bus.busNumber}.` });
        },
        onError: (e) => setSheetError(e.message),
      }
    );
  };

  const unlink = (bus: DeskBus) =>
    RNAlert.alert(`Unlink reader ${bus.rfidDeviceId}?`, "The bus will stop reporting card taps until you pair a reader again.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Unlink reader",
        style: "destructive",
        onPress: () =>
          pair.mutate(
            { busId: bus.id, deviceId: null },
            {
              onSuccess: () => setMessage({ tone: "info", text: "Reader unlinked. It shows under New when it reports again." }),
              onError: (e) => setMessage({ tone: "danger", text: e.message }),
            }
          ),
      },
    ]);

  const openManual = () => setAssign({ deviceId: "", busId: null });

  return (
    <>
      <Card>
        <View style={kitStyles.between}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{statusTitle}</Text>
            <Mono>{statusSub}</Mono>
          </View>
          <Badge tone={active ? "green" : "neutral"} dot={active}>
            {active ? "Online" : "Offline"}
          </Badge>
        </View>
        <View style={kitStyles.wrap}>
          <Button label="Enter MAC / ID" icon={<Plus size={16} color={colors.primaryForeground} />} onPress={openManual} />
          {hw ? (
            <Button
              variant="secondary"
              label="Clear heartbeat"
              icon={<Power size={16} color={colors.foreground} />}
              loading={dismiss.isPending && dismiss.variables?.clearStatus}
              onPress={() => dismiss.mutate({ clearStatus: true }, { onSuccess: () => setMessage({ tone: "info", text: "Heartbeat status cleared." }) })}
            />
          ) : null}
        </View>
      </Card>

      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "ALL", label: `All (${detected.length + paired.length})` },
          { value: "DETECTED", label: `New (${detected.length})` },
          { value: "ASSIGNED", label: `Paired (${paired.length})` },
        ]}
      />
      <Input value={filter} onChangeText={setFilter} placeholder="MAC, bus number, registration" accessibilityLabel="Search readers" autoCapitalize="none" autoCorrect={false} />

      {(!showDetected || shownDetected.length === 0) && (!showPaired || shownPaired.length === 0) ? (
        <Card>
          <EmptyState
            icon={<Cpu size={22} color={colors.mutedForeground} />}
            title="No readers found"
            description="Power on an ESP32 reader, or enter its MAC address to pair it by hand."
            action={<Button variant="secondary" label="Enter MAC / ID" onPress={openManual} />}
          />
        </Card>
      ) : null}

      {showDetected
        ? shownDetected.map((d) => (
            <Card key={d.deviceId} style={{ borderColor: colors.warningBorder, backgroundColor: colors.warningSoft }}>
              <View style={kitStyles.between}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Mono strong>{d.deviceId}</Mono>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                    Detected {timeAgo(d.detectedAt) || "recently"}
                    {d.lastCardUid ? ` · card ${d.lastCardUid}` : ""}
                  </Text>
                </View>
                <Badge tone="amber">New</Badge>
              </View>
              <View style={kitStyles.row}>
                <Button style={{ flex: 1 }} label="Assign bus" icon={<BusIcon size={16} color={colors.primaryForeground} />} onPress={() => setAssign({ deviceId: d.deviceId, busId: null })} />
                <IconButton
                  label={`Dismiss ${d.deviceId}`}
                  icon={<Trash2 size={18} color={colors.danger} />}
                  onPress={() => dismiss.mutate({ deviceId: d.deviceId }, { onSuccess: () => setMessage({ tone: "info", text: `Device ${d.deviceId} dismissed from the detected list.` }) })}
                />
              </View>
            </Card>
          ))
        : null}

      {showPaired
        ? shownPaired.map((b) => {
            const live = active && (hw?.busId === b.id || norm(hw?.deviceId) === norm(b.rfidDeviceId));
            return (
              <Card key={b.id}>
                <View style={kitStyles.between}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Bus {b.busNumber}</Text>
                    <Mono>{b.rfidDeviceId}</Mono>
                  </View>
                  {live ? (
                    <Badge tone="green" dot>
                      Live
                    </Badge>
                  ) : (
                    <Badge>Offline / standby</Badge>
                  )}
                </View>
                <KeyValues
                  items={[
                    ["Registration", String(b.registrationNo || "Not set")],
                    ["Seats", b.capacity ? String(b.capacity) : "Not set"],
                    ["Model", b.model || "Not set"],
                  ]}
                />
                <View style={kitStyles.row}>
                  <Button style={{ flex: 1 }} variant="secondary" label="Reassign" onPress={() => setAssign({ deviceId: b.rfidDeviceId!, busId: b.id })} />
                  <IconButton label={`Unlink reader from bus ${b.busNumber}`} icon={<Trash2 size={18} color={colors.danger} />} onPress={() => unlink(b)} />
                </View>
              </Card>
            );
          })
        : null}

      <BusPickerSheet
        open={Boolean(assign)}
        title="Assign reader to a bus"
        deviceId={assign?.deviceId || undefined}
        askDeviceId={assign?.deviceId === ""}
        buses={buses}
        initialBusId={assign?.busId ?? null}
        confirmLabel="Assign to bus"
        busy={pair.isPending}
        error={sheetError}
        onConfirm={confirmAssign}
        onClose={() => {
          setAssign(null);
          setSheetError(null);
        }}
      />

    </>
  );
}

// ─── Door cameras and readers (gate devices) ───────────────────────────────

type Kind = "MDVR_STREAM:CABIN" | "PI_GATE:CABIN" | "ESP32_RFID:BOTH";
const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: "MDVR_STREAM:CABIN", label: "Cabin MDVR (1 camera)" },
  { value: "PI_GATE:CABIN", label: "Pi camera, cabin (1 camera)" },
  { value: "ESP32_RFID:BOTH", label: "ESP32 RFID reader" },
];
const MAC_RE = /^([0-9A-F]{2}[:-]){5}[0-9A-F]{2}$|^[0-9A-F]{12}$/i;

function DoorDevices() {
  const { colors } = useTheme();
  const focused = useScreenFocused();
  const gate = useGateDevices(focused);
  const tap = useLatestTap(false);
  const buses = useCampusBuses(tap.data?.buses ?? []);
  const pair = usePairGateDevice();
  const revoke = useRevokeGateDevice();
  const [mac, setMac] = useState("");
  const [bus, setBus] = useState<DeskBus | null>(null);
  const [kind, setKind] = useState<Kind>("MDVR_STREAM:CABIN");
  const [pickBus, setPickBus] = useState(false);
  const [issued, setIssued] = useState<PairResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [macError, setMacError] = useState<string | null>(null);

  const doPair = (v: { mac: string; busId: number; kind: string; door: string }) => {
    setError(null);
    setIssued(null);
    pair.mutate(v as Parameters<typeof pair.mutate>[0], {
      onSuccess: (r) => {
        setIssued(r);
        setMac("");
      },
      onError: (e) => setError(e.message),
    });
  };

  const onPair = () => {
    const m = mac.trim();
    if (!MAC_RE.test(m)) return setMacError("Enter a valid MAC address (AA:BB:CC:DD:EE:FF).");
    setMacError(null);
    if (!bus) return setError("Choose a bus.");
    const [k, door] = kind.split(":");
    doPair({ mac: m, busId: bus.id, kind: k, door });
  };

  const rotate = (d: GateDevice) =>
    RNAlert.alert(`Rotate the key for ${d.device_mac}?`, "The old key stops working at once. You get a new key to put in the device.", [
      { text: "Cancel", style: "cancel" },
      { text: "Rotate key", style: "destructive", onPress: () => doPair({ mac: d.device_mac, busId: d.bus_id!, kind: d.kind, door: d.door }) },
    ]);

  const onRevoke = (d: GateDevice) =>
    RNAlert.alert("Revoke this device?", "It will stop being able to send data immediately.", [
      { text: "Cancel", style: "cancel" },
      { text: "Revoke device", style: "destructive", onPress: () => revoke.mutate(d.id, { onError: (e) => setError(e.message) }) },
    ]);

  const health = (d: GateDevice) =>
    (d.health?.cameras ? Object.entries(d.health.cameras).map(([k, v]) => `${k}: ${v ? "ok" : "FAIL"}`).join(" ") : "Not reported") +
    (d.health?.gps ? ` · GPS ${d.health.gps.fix ? "fix" : "no fix"}` : "");

  return (
    <Card>
      <CardHeader
        icon={<Camera size={18} color={colors.primary} />}
        title="Door cameras and readers"
        subtitle="Pair by MAC address, check health, rotate or revoke keys."
        right={<IconButton label="Refresh devices" icon={<RefreshCw size={16} color={colors.foreground} />} onPress={() => void gate.refetch()} />}
      />
      <Field label="MAC address" error={macError}>
        <Input value={mac} onChangeText={setMac} placeholder="D8:3A:DD:12:34:56" autoCapitalize="characters" autoCorrect={false} />
      </Field>
      <Field label="Bus">
        <Button variant="secondary" label={bus ? `Bus ${bus.busNumber}` : "Choose a bus"} icon={<BusIcon size={16} color={colors.foreground} />} onPress={() => setPickBus(true)} />
      </Field>
      <Choices label="Device type" value={kind} onChange={setKind} options={KIND_OPTIONS} />
      <Button label="Pair device" loading={pair.isPending} disabled={!mac.trim() || !bus} onPress={onPair} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {issued ? (
        <Alert tone="warning" title={`Device key for ${issued.mac} (Bus ${issued.busNumber}, v${issued.keyVersion})`}>
          Put this key in the device config now (/etc/campusfleet/agent.env → CF_DEVICE_KEY). It is not shown again; pair again to rotate it.
        </Alert>
      ) : null}
      {issued ? (
        <View style={{ gap: SPACING.sm }}>
          <View style={{ padding: SPACING.md, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.subtle }}>
            <Mono>{issued.deviceKey}</Mono>
          </View>
          <View style={kitStyles.row}>
            <Button style={{ flex: 1 }} variant="secondary" label="Share key" onPress={() => void Share.share({ message: issued.deviceKey })} />
            <Button style={{ flex: 1 }} variant="secondary" label="I have saved it" onPress={() => setIssued(null)} />
          </View>
        </View>
      ) : null}

      <QueryState query={gate} skeleton={<Skeleton lines={2} height={96} />}>
        {(d) =>
          d.devices.length === 0 ? (
            <EmptyState icon={<Camera size={22} color={colors.mutedForeground} />} title="No devices paired yet" description="Enter a MAC address and choose a bus above to pair the first device." />
          ) : (
            <View style={{ gap: SPACING.sm }}>
              {d.devices.map((dev) => (
                <View key={dev.id} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm, opacity: dev.revoked_at ? 0.6 : 1 }}>
                  <View style={kitStyles.between}>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Mono strong>{dev.device_mac}</Mono>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                        {dev.kind} · key v{dev.key_version}
                        {dev.firmware_version ? ` · fw ${dev.firmware_version}` : ""}
                      </Text>
                    </View>
                    {dev.revoked_at ? (
                      <Badge>Revoked</Badge>
                    ) : dev.online ? (
                      <Badge tone="green" icon={<Wifi size={12} color={colors.success} />}>
                        Online
                      </Badge>
                    ) : (
                      <Badge icon={<WifiOff size={12} color={colors.mutedForeground} />}>Offline</Badge>
                    )}
                  </View>
                  <KeyValues
                    items={[
                      ["Bus", dev.busNumber ? `Bus ${dev.busNumber}` : "Not set"],
                      ["Door", dev.door],
                      ["Queue", dev.health?.queueDepth != null ? String(dev.health.queueDepth) : "Not reported"],
                      ["Cameras / GPS", health(dev)],
                      ["Last seen", dev.last_seen_at ? dateTime(dev.last_seen_at) : "Never"],
                    ]}
                  />
                  {!dev.revoked_at ? (
                    <View style={kitStyles.row}>
                      {dev.kind !== "PHONE" && dev.bus_id ? (
                        <Button style={{ flex: 1 }} variant="secondary" label="Rotate key" icon={<KeyRound size={16} color={colors.foreground} />} onPress={() => rotate(dev)} />
                      ) : null}
                      <Button style={{ flex: 1 }} variant="danger" label="Revoke" icon={<Trash2 size={16} color={colors.danger} />} onPress={() => onRevoke(dev)} />
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          )
        }
      </QueryState>

      <BusPickerSheet
        open={pickBus}
        title="Choose a bus"
        buses={buses}
        initialBusId={bus?.id ?? null}
        confirmLabel="Use this bus"
        onConfirm={(b) => {
          setBus(b);
          setPickBus(false);
          setError(null);
        }}
        onClose={() => setPickBus(false)}
      />
    </Card>
  );
}
