/**
 * Hardware desk (web /transport-admin/esp32 and /transport-admin/rfid):
 * - ESP32 terminals: readers seen on the network (pair to a bus, dismiss), buses with their reader (unlink),
 *   pair by typing the device ID; door cameras / gate devices (pair by MAC with the key shown once, rotate key,
 *   revoke). GET /api/telematics/rfid/latest-tap (every 3 s while open), POST /api/telematics/devices, /api/gate/devices.
 * - RFID cards: cards tapped on a reader that nobody owns (assign to a student, dismiss), students with cards
 *   (replace, unlink), assign by typing the card UID. POST /api/telematics/rfid/map.
 */
import { useMemo, useState } from "react";
import { useIsFocused } from "expo-router";
import { Alert as RNAlert, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Cpu, KeyRound, Radio, Trash2, Wifi, WifiOff } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Segmented } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction, useClientState, useFleetSettings } from "../api";
import { Chips, errorText, OptionPicker, SearchField, SectionHead, useFlash, usePaged } from "../components/controls";
import { FormSheet } from "../components/FormSheet";
import { ageText, formatDateTime } from "../lib/format";
import type { Bus } from "../types";

interface LatestTap {
  unmappedList?: { rfidCardId: string; busId?: number; busNumber?: number; deviceId?: string; scannedAt: string }[];
  unmappedDevices?: { deviceId: string; detectedAt: string; lastCardUid?: string | null }[];
  buses?: Bus[];
  hardwareStatus?: { deviceId: string; busId: number; busNumber: number; isMapped: boolean; lastSeen: string } | null;
}

function useLatestTap() {
  const focused = useIsFocused();
  return useQuery({
    queryKey: taKeys.latestTap,
    queryFn: () => api.get<LatestTap>("/api/telematics/rfid/latest-tap"),
    refetchInterval: focused ? 3000 : false,
    meta: { persist: false },
  });
}

function HardwareStatus({ s }: { s: LatestTap["hardwareStatus"] }) {
  const { colors } = useTheme();
  const active = s?.lastSeen ? Date.now() - Date.parse(s.lastSeen) < 45_000 : false;
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {active ? <Wifi size={18} color={colors.success} /> : <WifiOff size={18} color={colors.mutedForeground} />}
        <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{active ? "A reader is sending now" : "No reader sent anything in the last 45 seconds"}</Text>
        <Badge tone={active ? "green" : "neutral"} dot={active}>
          {active ? "Live" : "Waiting"}
        </Badge>
      </View>
      {s ? (
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
          Last: {s.deviceId} · {s.isMapped ? `Bus ${s.busNumber}` : "not paired"} · {ageText(Math.round((Date.now() - Date.parse(s.lastSeen)) / 1000))}
        </Text>
      ) : null}
    </Card>
  );
}

// ── ESP32 terminals + door devices ─────────────────────────────────────────

export function Esp32Screen() {
  const { colors } = useTheme();
  const tap = useLatestTap();
  const cs = useClientState();
  const [flash, show] = useFlash();
  const [tab, setTab] = useState<"ALL" | "DETECTED" | "ASSIGNED">("ALL");
  const [q, setQ] = useState("");
  const [pair, setPair] = useState<{ deviceId: string; busId: string } | null>(null);
  const [manual, setManual] = useState(false);
  const [manualId, setManualId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const devices = useAction((b: { busId: number; deviceId: string | null }) => api.post("/api/telematics/devices", b), { invalidate: [taKeys.latestTap], clientState: true });
  const dismiss = useAction((deviceId: string) => api.delete("/api/telematics/rfid/latest-tap", { query: { deviceId } }), { invalidate: [taKeys.latestTap] });
  const buses = (tap.data?.buses?.length ? tap.data.buses : cs.data?.buses) || [];
  const detected = tap.data?.unmappedDevices || [];
  const assigned = buses.filter((b) => b.rfidDeviceId).filter((b) => !q.trim() || `${b.busNumber} ${b.rfidDeviceId} ${b.registrationNo}`.toLowerCase().includes(q.trim().toLowerCase()));
  const open = (deviceId: string) => {
    setError(null);
    const current = buses.find((b) => b.rfidDeviceId === deviceId);
    setPair({ deviceId, busId: current ? String(current.id) : "" });
  };
  return (
    <Screen onRefresh={() => Promise.all([tap.refetch(), cs.refetch()])}>
      {flash}
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Pair each bus's ESP32 RFID reader. New readers show up here a few seconds after they first send.</Text>
      <HardwareStatus s={tap.data?.hardwareStatus} />
      <Button variant="secondary" label="Pair by device ID" icon={<Cpu size={16} color={colors.foreground} />} onPress={() => (setManualId(""), setManual(true))} />
      <Chips
        label="Readers"
        value={tab}
        onChange={setTab}
        options={[
          { value: "ALL", label: "All" },
          { value: "DETECTED", label: "New readers", count: detected.length },
          { value: "ASSIGNED", label: "Paired", count: buses.filter((b) => b.rfidDeviceId).length },
        ]}
      />
      <QueryState query={tap}>
        {() => (
          <>
            {tab !== "ASSIGNED" ? (
              <>
                <SectionHead title={`New readers (${detected.length})`} />
                {detected.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No unpaired reader is sending.</Text> : null}
                {detected.map((d) => (
                  <Card key={d.deviceId}>
                    <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} selectable>
                      {d.deviceId}
                    </Text>
                    <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                      Seen {formatDateTime(d.detectedAt)}
                      {d.lastCardUid ? ` · last card ${d.lastCardUid}` : ""}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <Button style={{ flex: 1 }} label="Pair to a bus" onPress={() => open(d.deviceId)} />
                      <Button variant="secondary" label="Dismiss" onPress={() => dismiss.mutate(d.deviceId, { onSuccess: () => show(`Device ${d.deviceId} dismissed.`, "info") })} />
                    </View>
                  </Card>
                ))}
              </>
            ) : null}
            {tab !== "DETECTED" ? (
              <>
                <SectionHead title="Buses with a reader" />
                <SearchField value={q} onChange={setQ} placeholder="Bus or device ID" />
                {assigned.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No bus has a paired reader yet.</Text> : null}
                {assigned.map((b) => (
                  <Card key={b.id}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Bus {b.busNumber}</Text>
                        <Text style={[TYPE.label, { color: colors.mutedForeground }]} selectable>
                          {b.rfidDeviceId}
                        </Text>
                      </View>
                      <Button variant="secondary" label="Change" onPress={() => open(b.rfidDeviceId!)} />
                      <IconButton
                        label={`Unlink reader from Bus ${b.busNumber}`}
                        icon={<Trash2 size={18} color={colors.danger} />}
                        onPress={() =>
                          RNAlert.alert(`Unlink reader ${b.rfidDeviceId}?`, "The bus will stop reporting card taps until you pair a reader again.", [
                            { text: "Cancel", style: "cancel" },
                            { text: "Unlink reader", style: "destructive", onPress: () => devices.mutate({ busId: b.id, deviceId: null }, { onSuccess: () => show("Reader unlinked. It shows under new readers again.", "info"), onError: (e) => show(errorText(e), "danger") }) },
                          ])
                        }
                      />
                    </View>
                  </Card>
                ))}
              </>
            ) : null}
          </>
        )}
      </QueryState>

      <GateDevices buses={buses} show={show} />

      <FormSheet open={manual} title="Pair by device ID" onClose={() => setManual(false)} primaryLabel="Next" primaryDisabled={!manualId.trim()} onPrimary={() => (setManual(false), open(manualId.trim()))}>
        <Field label="ESP32 device ID or MAC address">
          <Input value={manualId} onChangeText={setManualId} autoCapitalize="characters" autoCorrect={false} placeholder="AA:BB:CC:DD:EE:FF" />
        </Field>
      </FormSheet>
      <FormSheet
        open={pair != null}
        title={pair ? `Pair ${pair.deviceId}` : "Pair reader"}
        onClose={() => setPair(null)}
        primaryLabel="Pair reader"
        primaryDisabled={!pair?.busId}
        primaryLoading={devices.isPending}
        onPrimary={() =>
          pair &&
          devices.mutate(
            { busId: Number(pair.busId), deviceId: pair.deviceId },
            {
              onSuccess: () => {
                const b = buses.find((x) => x.id === Number(pair.busId));
                setPair(null);
                show(`Reader ${pair.deviceId} paired to Bus ${b?.busNumber ?? ""}.`);
              },
              onError: (e) => setError(errorText(e, "Failed to pair the reader.")),
            }
          )
        }
      >
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {pair ? (
          <OptionPicker
            label="Bus"
            value={pair.busId}
            onChange={(busId) => setPair({ ...pair, busId })}
            searchable
            options={buses.sort((a, b) => a.busNumber - b.busNumber).map((b) => ({ value: String(b.id), label: `Bus ${b.busNumber}`, hint: b.rfidDeviceId ? `has ${b.rfidDeviceId}` : "no reader" }))}
          />
        ) : null}
      </FormSheet>
    </Screen>
  );
}

interface DeviceRow {
  id: string;
  device_mac: string;
  kind: "PI_GATE" | "ESP32_RFID" | "PHONE" | "MDVR_STREAM";
  bus_id: number | null;
  busNumber: number | null;
  door: "IN" | "OUT" | "BOTH" | "CABIN";
  label: string | null;
  key_version: number;
  last_seen_at: string | null;
  revoked_at: string | null;
  firmware_version: string | null;
  online: boolean;
  health: { cameras?: Record<string, boolean>; gps?: { fix?: boolean } } | null;
}
const KIND_LABEL: Record<string, string> = { MDVR_STREAM: "Recorder stream", PI_GATE: "Door camera (Pi)", ESP32_RFID: "ESP32 RFID", PHONE: "Phone" };

function GateDevices({ buses, show }: { buses: Bus[]; show: (m: string, t?: any) => void }) {
  const { colors } = useTheme();
  const q = useQuery({ queryKey: taKeys.gateDevices, queryFn: async () => (await api.get<{ devices: DeviceRow[] }>("/api/gate/devices")).devices || [], refetchInterval: 30_000 });
  const [form, setForm] = useState<{ mac: string; busId: string; door: DeviceRow["door"]; kind: "PI_GATE" | "ESP32_RFID" | "MDVR_STREAM" } | null>(null);
  const [issued, setIssued] = useState<{ mac: string; key: string; busNumber: number; keyVersion: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pairDev = useAction((b: Record<string, unknown>) => api.post<{ mac: string; deviceKey: string; busNumber: number; keyVersion: number }>("/api/gate/devices", b), { invalidate: [taKeys.gateDevices] });
  const revoke = useAction((id: string) => api.delete("/api/gate/devices", { query: { id } }), { invalidate: [taKeys.gateDevices] });
  const doPair = (b: Record<string, unknown>) =>
    pairDev.mutate(b, {
      onSuccess: (d) => {
        setForm(null);
        setIssued({ mac: d.mac, key: d.deviceKey, busNumber: d.busNumber, keyVersion: d.keyVersion });
      },
      onError: (e) => (form ? setError(errorText(e, "Pairing failed")) : show(errorText(e, "Pairing failed"), "danger")),
    });
  const healthText = (d: DeviceRow) =>
    (d.health?.cameras ? Object.entries(d.health.cameras).map(([k, v]) => `${k}: ${v ? "ok" : "FAIL"}`).join(" ") : "No camera report") + (d.health?.gps ? ` · GPS ${d.health.gps.fix ? "fix" : "no fix"}` : "");
  return (
    <>
      <SectionHead title="Door cameras and gate devices" subtitle="Pair by MAC address. The device key is shown once." action={<Button variant="secondary" label="Pair" onPress={() => (setError(null), setForm({ mac: "", busId: "", door: "CABIN", kind: "MDVR_STREAM" }))} />} />
      {issued ? (
        <Alert tone="success" title={`Key for ${issued.mac} (Bus ${issued.busNumber}, version ${issued.keyVersion})`}>
          {`${issued.key}\n\nCopy it into the device now. It is not shown again.`}
        </Alert>
      ) : null}
      <QueryState query={q}>
        {(list) =>
          list.length === 0 ? (
            <Card>
              <EmptyState icon={<Cpu size={22} color={colors.mutedForeground} />} title="No devices paired" description="Pair a door camera, recorder stream or reader by its MAC address." />
            </Card>
          ) : (
            <>
              {list.map((d) => (
                <Card key={d.id}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} selectable>
                        {d.device_mac}
                      </Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                        {KIND_LABEL[d.kind] || d.kind} · {d.busNumber ? `Bus ${d.busNumber}` : "No bus"} · {d.door} · key v{d.key_version}
                      </Text>
                    </View>
                    {d.revoked_at ? <Badge>Revoked</Badge> : d.online ? <Badge tone="green" dot>Online</Badge> : <Badge>Offline</Badge>}
                  </View>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                    {healthText(d)}
                    {d.last_seen_at ? ` · last seen ${formatDateTime(d.last_seen_at)}` : ""}
                    {d.firmware_version ? ` · firmware ${d.firmware_version}` : ""}
                  </Text>
                  {!d.revoked_at ? (
                    <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
                      {d.kind !== "PHONE" && d.bus_id ? (
                        <Button
                          variant="secondary"
                          label="New key"
                          icon={<KeyRound size={16} color={colors.foreground} />}
                          onPress={() =>
                            RNAlert.alert(`Make a new key for ${d.device_mac}?`, "The old key stops working. Put the new key into the device.", [
                              { text: "Cancel", style: "cancel" },
                              { text: "New key", onPress: () => doPair({ mac: d.device_mac, busId: d.bus_id, door: d.door, kind: d.kind }) },
                            ])
                          }
                        />
                      ) : null}
                      <Button
                        variant="danger"
                        label="Revoke"
                        onPress={() =>
                          RNAlert.alert("Revoke this device?", "It will stop being able to send data immediately.", [
                            { text: "Cancel", style: "cancel" },
                            { text: "Revoke device", style: "destructive", onPress: () => revoke.mutate(d.id, { onSuccess: () => show("Device revoked."), onError: (e) => show(errorText(e), "danger") }) },
                          ])
                        }
                      />
                    </View>
                  ) : null}
                </Card>
              ))}
            </>
          )
        }
      </QueryState>
      <FormSheet
        open={form != null}
        title="Pair a device"
        onClose={() => setForm(null)}
        primaryLabel="Pair and show key"
        primaryLoading={pairDev.isPending}
        primaryDisabled={!form?.mac.trim() || !form?.busId}
        onPrimary={() => form && doPair({ mac: form.mac.trim(), busId: Number(form.busId), door: form.door, kind: form.kind })}
      >
        {form ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Field label="MAC address">
              <Input value={form.mac} onChangeText={(mac) => setForm({ ...form, mac })} autoCapitalize="characters" autoCorrect={false} placeholder="AA:BB:CC:DD:EE:FF" />
            </Field>
            <OptionPicker label="Bus" value={form.busId} onChange={(busId) => setForm({ ...form, busId })} searchable options={buses.map((b) => ({ value: String(b.id), label: `Bus ${b.busNumber}`, hint: b.registrationNo }))} />
            <Field label="Kind">
              <Chips label="Kind" value={form.kind} onChange={(kind) => setForm({ ...form, kind })} options={[{ value: "MDVR_STREAM", label: "Recorder stream" }, { value: "PI_GATE", label: "Door camera (Pi)" }, { value: "ESP32_RFID", label: "ESP32 RFID" }]} />
            </Field>
            <Field label="Door">
              <Segmented value={form.door} onChange={(door) => setForm({ ...form, door })} options={[{ value: "CABIN", label: "Cabin" }, { value: "IN", label: "In" }, { value: "OUT", label: "Out" }, { value: "BOTH", label: "Both" }]} />
            </Field>
          </>
        ) : null}
      </FormSheet>
    </>
  );
}

// ── RFID cards ─────────────────────────────────────────────────────────────

export function RfidScreen() {
  const { colors } = useTheme();
  const tap = useLatestTap();
  const cs = useClientState();
  const settings = useFleetSettings();
  const [flash, show] = useFlash();
  const [q, setQ] = useState("");
  const [assign, setAssign] = useState<{ card: string; studentId: string; code: string } | null>(null);
  const [manual, setManual] = useState(false);
  const [manualUid, setManualUid] = useState("");
  const [error, setError] = useState<string | null>(null);
  const map = useAction((b: Record<string, unknown>) => api.post("/api/telematics/rfid/map", b), { invalidate: [taKeys.latestTap], clientState: true });
  const dismiss = useAction((rfidCardId: string) => api.delete("/api/telematics/rfid/latest-tap", { query: { rfidCardId } }), { invalidate: [taKeys.latestTap] });
  const students = cs.data?.students || [];
  const withCards = useMemo(
    () => students.filter((s) => s.rfidCardId).filter((s) => !q.trim() || `${s.fullName} ${s.rfidCardId} ${s.studentIdCode || ""}`.toLowerCase().includes(q.trim().toLowerCase())),
    [students, q]
  );
  const paged = usePaged(withCards, 30);
  const unmapped = tap.data?.unmappedList || [];
  const openAssign = (card: string, studentId?: string) => {
    setError(null);
    const s = studentId ? students.find((x) => x.id === studentId) : students.find((x) => x.rfidCardId === card);
    setAssign({ card: card.trim().toUpperCase(), studentId: s?.id || "", code: s?.studentIdCode || "" });
  };
  return (
    <Screen onRefresh={() => Promise.all([tap.refetch(), cs.refetch()])}>
      {flash}
      {settings.data && !settings.data.validationLocks?.rfid ? <Alert tone="info">RFID boarding is off on your campus. You can still pair cards; they work once your transport engineer turns RFID on.</Alert> : null}
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Tap a new card on any paired reader. It shows up here; then choose the student.</Text>
      <HardwareStatus s={tap.data?.hardwareStatus} />
      <Button variant="secondary" label="Type a card UID" icon={<Radio size={16} color={colors.foreground} />} onPress={() => (setManualUid(""), setManual(true))} />
      <QueryState query={tap}>
        {() => (
          <>
            <SectionHead title={`Cards nobody owns (${unmapped.length})`} />
            {unmapped.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No new card was tapped.</Text> : null}
            {unmapped.map((c) => (
              <Card key={c.rfidCardId}>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} selectable>
                  {c.rfidCardId}
                </Text>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                  Tapped {formatDateTime(c.scannedAt)}
                  {c.busNumber ? ` on Bus ${c.busNumber}` : ""}
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button style={{ flex: 1 }} label="Assign to a student" onPress={() => openAssign(c.rfidCardId)} />
                  <Button variant="secondary" label="Dismiss" onPress={() => dismiss.mutate(c.rfidCardId, { onSuccess: () => show(`Card ${c.rfidCardId} dismissed.`, "info") })} />
                </View>
              </Card>
            ))}
          </>
        )}
      </QueryState>
      <SectionHead title={`Students with a card (${students.filter((s) => s.rfidCardId).length})`} />
      <SearchField value={q} onChange={setQ} placeholder="Name, card or student ID" />
      {withCards.length === 0 ? (
        <Card>
          <EmptyState icon={<Radio size={22} color={colors.mutedForeground} />} title="No cards yet" description="Assign a card to a student after it is tapped on a reader." />
        </Card>
      ) : null}
      {paged.items.map((s) => (
        <Card key={s.id}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{s.fullName}</Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                Card {s.rfidCardId}
                {s.studentIdCode ? ` · ID ${s.studentIdCode}` : ""}
              </Text>
            </View>
            <Button variant="secondary" label="Replace" onPress={() => openAssign("", s.id)} />
            <IconButton
              label={`Unlink card from ${s.fullName}`}
              icon={<Trash2 size={18} color={colors.danger} />}
              onPress={() =>
                RNAlert.alert(`Unlink card ${s.rfidCardId}?`, `${s.fullName} will no longer be able to board with this card.`, [
                  { text: "Cancel", style: "cancel" },
                  { text: "Unlink card", style: "destructive", onPress: () => map.mutate({ studentId: s.id, rfidCardId: null }, { onSuccess: () => show(`Card ${s.rfidCardId} removed from ${s.fullName}.`), onError: (e) => show(errorText(e, "Failed to delete card."), "danger") }) },
                ])
              }
            />
          </View>
        </Card>
      ))}
      {paged.more}

      <FormSheet open={manual} title="Type a card UID" onClose={() => setManual(false)} primaryLabel="Next" primaryDisabled={!manualUid.trim()} onPrimary={() => (setManual(false), openAssign(manualUid))}>
        <Field label="Card UID (hexadecimal)">
          <Input value={manualUid} onChangeText={(t) => setManualUid(t.toUpperCase())} autoCapitalize="characters" autoCorrect={false} placeholder="04A2B3C4" />
        </Field>
      </FormSheet>
      <FormSheet
        open={assign != null}
        title={assign?.card ? `Card ${assign.card}` : "Replace card"}
        onClose={() => setAssign(null)}
        primaryLabel="Assign card"
        primaryLoading={map.isPending}
        primaryDisabled={!assign?.studentId || !assign?.card.trim()}
        onPrimary={() => {
          if (!assign) return;
          const s = students.find((x) => x.id === assign.studentId);
          map.mutate(
            { studentId: assign.studentId, rfidCardId: assign.card.trim().toUpperCase(), studentIdCode: assign.code.trim() || undefined, forceReassign: true },
            { onSuccess: () => (setAssign(null), show(`Card ${assign.card.trim().toUpperCase()} assigned to ${s?.fullName || "the student"}.`)), onError: (e) => setError(errorText(e, "Failed to assign card.")) }
          );
        }}
      >
        {assign ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Field label="Card UID" hint={assign.card ? undefined : "Tap the new card on a reader, or type its UID."}>
              <Input value={assign.card} onChangeText={(card) => setAssign({ ...assign, card: card.toUpperCase() })} autoCapitalize="characters" autoCorrect={false} />
            </Field>
            <OptionPicker
              label="Student"
              value={assign.studentId}
              onChange={(studentId) => setAssign({ ...assign, studentId, code: students.find((x) => x.id === studentId)?.studentIdCode || assign.code })}
              searchable
              options={students.map((s) => ({ value: s.id, label: s.fullName, hint: [s.studentIdCode, s.rfidCardId ? `has card ${s.rfidCardId}` : null].filter(Boolean).join(" · ") || undefined }))}
            />
            <Field label="Student ID on the card (optional)">
              <Input value={assign.code} onChangeText={(code) => setAssign({ ...assign, code })} autoCapitalize="characters" />
            </Field>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>A card that belongs to someone else moves to this student.</Text>
          </>
        ) : null}
      </FormSheet>
    </Screen>
  );
}
