/**
 * /engineer/rfid: RFID cards. New taps from the bus reader appear first; assign a card to a student, unlink it,
 * enter a UID by hand, pair the reader to a bus, and check the last tap (web: RfidCardIssuanceView). Cards a student
 * linked on the bus reader show "Linked by student". Readers on/off per bus: RfidReadersScreen.
 *
 * The student list (who holds which card) is read on the website's server with no API. The app asks for
 * GET /api/telematics/rfid/students; until the server has it, the screen says that assigning needs it and keeps
 * everything else working (detected cards, last tap, reader pairing, dismiss).
 */
import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { Alert as RNAlert, Pressable, Text, View } from "react-native";
import { Check, Cpu, CreditCard, Plus, Power, Radio, Settings, Trash2, UserRound } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Segmented, Skeleton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useDismissDetected, useLatestTap, useMapCard, usePairReader, useRfidStudents, useScreenFocused, useTransitSettings } from "./api";
import { BusChoiceList } from "./components/BusPickerSheet";
import { CardHeader, Lead, Mono, Sheet, kitStyles, timeAgo } from "./components/kit";
import { useCampusBuses } from "./Esp32Screen";
import { isReaderActive } from "./logic";
import type { DeskBus, LatestTap, RfidStudent } from "./schemas";

const UID_RE = /^[0-9A-F]{4,32}$/;
/** The student linked this card themselves on the bus reader (selfLinkedAt from /api/telematics/rfid/students). */
export const SELF_LINKED_TEXT = "Linked by student";

export function RfidScreen() {
  const settings = useTransitSettings(null);
  const focused = useScreenFocused();
  const tap = useLatestTap(focused);
  const students = useRfidStudents();
  const { colors } = useTheme();
  const to = usePortalHref();
  const rfidOn = settings.data?.settings.validationLocks.rfid;

  return (
    <Screen onRefresh={() => Promise.all([settings.refetch(), tap.refetch(), students.refetch()])}>
      <View style={kitStyles.wrap}>
        <Button variant="secondary" label="Readers on or off" icon={<Power size={16} color={colors.foreground} />} onPress={() => router.push(to("rfid-readers"))} />
        <Button variant="secondary" label="ESP32 readers" icon={<Cpu size={16} color={colors.foreground} />} onPress={() => router.push(to("esp32"))} />
      </View>
      {rfidOn === false ? (
        <Card>
          <EmptyState
            icon={<CreditCard size={22} color={colors.mutedForeground} />}
            title="RFID cards are on standby"
            description="Card issuance is active when the RFID smart card boarding check is on in Transit settings."
            action={<Button label="Open Transit settings" onPress={() => router.push(to("transit"))} />}
          />
        </Card>
      ) : (
        <>
          <Lead>New taps from the reader appear at the top. Assign a card to a student or remove it.</Lead>
          <QueryState query={tap} skeleton={<Skeleton lines={3} height={88} />}>
            {(d) => <Desk data={d} students={students} />}
          </QueryState>
        </>
      )}
    </Screen>
  );
}

function Desk({ data, students }: { data: LatestTap; students: ReturnType<typeof useRfidStudents> }) {
  const { colors } = useTheme();
  const buses = useCampusBuses(data.buses);
  const dismiss = useDismissDetected();
  const map = useMapCard();
  const [tab, setTab] = useState<"ALL" | "DETECTED" | "ASSIGNED">("ALL");
  const [filter, setFilter] = useState("");
  const [assignCard, setAssignCard] = useState<{ uid: string; studentId?: string } | null>(null);
  const [readerOpen, setReaderOpen] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger" | "info"; text: string } | null>(null);

  const hw = data.hardwareStatus ?? null;
  const active = isReaderActive(hw);
  const cards = data.unmappedList;
  const assigned = useMemo(() => {
    const seen = new Set<string>();
    return (students.data?.students ?? []).filter((s) => {
      if (!s.rfidCardId || seen.has(s.rfidCardId)) return false;
      seen.add(s.rfidCardId);
      return true;
    });
  }, [students.data]);
  const q = filter.trim().toLowerCase();
  const shownCards = cards.filter((c) => !q || c.rfidCardId.toLowerCase().includes(q) || String(c.busNumber ?? c.busId ?? "").includes(q));
  const shownAssigned = assigned.filter(
    (s) => !q || [s.rfidCardId, s.fullName, s.email, s.studentIdCode, s.className, s.department].some((v) => (v ?? "").toLowerCase().includes(q))
  );

  const mapped = Boolean(hw?.isMapped && hw.busNumber && (hw.busId ?? 0) > 0);
  const readerLabel = active ? (mapped ? `Reader online · Bus ${hw!.busNumber}` : `Reader online (${hw?.deviceId || "connected"})`) : mapped ? `Reader offline · Bus ${hw!.busNumber}` : "Reader offline";
  const readerSub = hw?.deviceId ? `${hw.deviceId} · ${active ? "active now" : `last seen ${timeAgo(hw.lastSeen) || "not known"}`}` : "Tap to pair readers";

  const unlink = (s: RfidStudent) =>
    RNAlert.alert(`Unlink card ${s.rfidCardId}?`, `${s.fullName} will no longer be able to board with this card.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Unlink card",
        style: "destructive",
        onPress: () =>
          map.mutate(
            { studentId: s.id, rfidCardId: null },
            { onSuccess: () => setMessage({ tone: "success", text: `Card ${s.rfidCardId} removed from ${s.fullName}.` }), onError: (e) => setMessage({ tone: "danger", text: e.message }) }
          ),
      },
    ]);

  const last = data.latestTap;
  const lastStudent = data.mappedStudent;

  return (
    <>
      <Pressable
        onPress={() => setReaderOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${readerLabel}. ${readerSub}`}
        accessibilityHint="Opens reader to bus pairing"
        style={({ pressed }) => [{ borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card, borderRadius: RADII.card, padding: SPACING.lg, gap: 4 }]}
      >
        <View style={kitStyles.between}>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{readerLabel}</Text>
          <Badge tone={active ? "green" : "neutral"} dot={active}>
            {active ? "Online" : "Offline"}
          </Badge>
          <Settings size={18} color={colors.mutedForeground} />
        </View>
        <Mono>{readerSub}</Mono>
      </Pressable>

      {last?.rfidCardId ? (
        <Card>
          <CardHeader icon={<Radio size={18} color={colors.primary} />} title="Last tap" subtitle={timeAgo(last.scannedAt as string | null | undefined) || undefined} />
          <Text style={[TYPE.body, { color: colors.foreground }]}>
            Card <Mono strong>{last.rfidCardId}</Mono>
          </Text>
          <Text style={[TYPE.body, { color: lastStudent ? colors.foreground : colors.mutedForeground }]}>
            {lastStudent
              ? `${lastStudent.full_name ?? "Name not set"}${lastStudent.student_id_code ? ` (${lastStudent.student_id_code})` : ""}${lastStudent.class_name ? ` · ${lastStudent.class_name}` : ""}`
              : "Not assigned to a student"}
          </Text>
        </Card>
      ) : null}

      <Button label="Enter UID" icon={<Plus size={16} color={colors.primaryForeground} />} onPress={() => setAssignCard({ uid: "" })} />
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {students.missing ? (
        <Alert tone="warning" title="Student list not available yet">
          Assigning cards and the list of issued cards need a server update (the student list has no API yet). New taps, the last tap and reader pairing work.
        </Alert>
      ) : students.isError ? (
        <Alert tone="danger" title="Could not load students">
          {students.error?.message ?? "Something went wrong."}
        </Alert>
      ) : null}

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "ALL", label: `All (${cards.length + assigned.length})` },
          { value: "DETECTED", label: `New (${cards.length})` },
          { value: "ASSIGNED", label: `Assigned (${assigned.length})` },
        ]}
      />
      <Input value={filter} onChangeText={setFilter} placeholder="UID, name, email, student ID" accessibilityLabel="Search cards" autoCapitalize="none" autoCorrect={false} />

      {(tab === "ASSIGNED" || shownCards.length === 0) && (tab === "DETECTED" || shownAssigned.length === 0) ? (
        <Card>
          <EmptyState icon={<Radio size={22} color={colors.mutedForeground} />} title="No cards to show" description="Tap a card on a paired reader, or enter its UID." />
        </Card>
      ) : null}

      {tab !== "ASSIGNED"
        ? shownCards.map((c) => (
            <Card key={c.rfidCardId} style={{ borderColor: colors.warningBorder, backgroundColor: colors.warningSoft }}>
              <View style={kitStyles.between}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Mono strong>{c.rfidCardId}</Mono>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                    {timeAgo(c.scannedAt) || "Recently"}
                    {c.busNumber || c.busId ? ` · Bus ${c.busNumber ?? c.busId}` : ""}
                  </Text>
                </View>
                <Badge tone="amber">New tap</Badge>
              </View>
              <View style={kitStyles.row}>
                <Button style={{ flex: 1 }} label="Assign student" icon={<UserRound size={16} color={colors.primaryForeground} />} onPress={() => setAssignCard({ uid: c.rfidCardId })} />
                <IconButton
                  label={`Dismiss tap ${c.rfidCardId}`}
                  icon={<Trash2 size={18} color={colors.danger} />}
                  onPress={() => dismiss.mutate({ rfidCardId: c.rfidCardId }, { onSuccess: () => setMessage({ tone: "info", text: `Card ${c.rfidCardId} removed from the list.` }) })}
                />
              </View>
            </Card>
          ))
        : null}

      {tab !== "DETECTED"
        ? shownAssigned.map((s) => (
            <Card key={`${s.id}:${s.rfidCardId}`}>
              <View style={kitStyles.between}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                    {s.fullName}
                  </Text>
                  <Mono>{s.rfidCardId}</Mono>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                    {[s.studentIdCode, s.className || s.department].filter(Boolean).join(" · ") || "Student ID not set"}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <Badge tone={s.transportAccessSuspended ? "red" : "green"}>{s.transportAccessSuspended ? "Suspended" : "Active"}</Badge>
                  {s.selfLinkedAt ? <Badge tone="blue">{SELF_LINKED_TEXT}</Badge> : null}
                </View>
              </View>
              <View style={kitStyles.row}>
                <Button style={{ flex: 1 }} variant="secondary" label="Reassign" onPress={() => setAssignCard({ uid: s.rfidCardId!, studentId: s.id })} />
                <IconButton label={`Unlink card from ${s.fullName}`} icon={<Trash2 size={18} color={colors.danger} />} onPress={() => unlink(s)} />
              </View>
            </Card>
          ))
        : null}

      <AssignSheet
        card={assignCard}
        students={students.data?.students ?? []}
        missing={students.missing}
        onClose={() => setAssignCard(null)}
        onDone={(text) => {
          setAssignCard(null);
          setMessage({ tone: "success", text });
        }}
      />
      <ReaderSheet
        open={readerOpen}
        buses={buses}
        hwBusId={hw?.busId ?? null}
        hwDeviceId={hw?.deviceId ?? null}
        onClose={() => setReaderOpen(false)}
        onDone={(text) => {
          setReaderOpen(false);
          setMessage({ tone: "success", text });
        }}
      />
    </>
  );
}

function AssignSheet({
  card,
  students,
  missing,
  onClose,
  onDone,
}: {
  card: { uid: string; studentId?: string } | null;
  students: RfidStudent[];
  missing: boolean;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const { colors } = useTheme();
  const map = useMapCard();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<RfidStudent | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Card typed by hand (uid ""): ask for the UID first, in the same sheet.
  const [typedUid, setTypedUid] = useState<string | null>(null);
  const [uidInput, setUidInput] = useState("");
  const uid = card?.uid || typedUid || "";

  useEffect(() => {
    if (!card) return;
    setTypedUid(null);
    setUidInput("");
    const existing = card.studentId ? students.find((s) => s.id === card.studentId) : students.find((s) => s.rfidCardId === card.uid);
    setSelected(existing ?? null);
    setSearch(existing?.fullName ?? "");
    setCode(existing?.studentIdCode ?? "");
    setError(null);
  }, [card]); // eslint-disable-line react-hooks/exhaustive-deps

  const results = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q ? students.filter((s) => [s.fullName, s.studentIdCode, s.email, s.className, s.department].some((v) => (v ?? "").toLowerCase().includes(q))) : students;
    return list.slice(0, 10);
  }, [students, search]);

  const nextUid = () => {
    const clean = uidInput.trim().toUpperCase().replace(/[\s:-]/g, "");
    if (!UID_RE.test(clean)) return setError("Enter the card UID in hexadecimal, for example 23BDEB2C.");
    setError(null);
    setTypedUid(clean);
    const holder = students.find((s) => s.rfidCardId === clean);
    if (holder) {
      setSelected(holder);
      setSearch(holder.fullName);
      setCode(holder.studentIdCode ?? "");
    }
  };

  const confirm = () => {
    if (!card || !uid || !selected) return setError("Choose the student to give this card to.");
    setError(null);
    const clean = uid.trim().toUpperCase();
    map.mutate(
      { studentId: selected.id, rfidCardId: clean, studentIdCode: code.trim() || undefined, forceReassign: true },
      { onSuccess: () => onDone(`Card ${clean} assigned to ${selected.fullName}.`), onError: (e) => setError(e.message) }
    );
  };

  return (
    <Sheet
      open={Boolean(card)}
      onClose={onClose}
      title={uid ? `Assign card ${uid}` : card ? "Enter card UID" : "Assign card"}
      footer={
        card && !uid ? (
          <>
            <Button label="Next: choose student" onPress={nextUid} />
            <Button variant="secondary" label="Cancel" onPress={onClose} />
          </>
        ) : missing ? (
          <Button variant="secondary" label="Close" onPress={onClose} />
        ) : (
          <>
            <Button label="Assign card" icon={map.isPending ? undefined : <Check size={16} color={colors.primaryForeground} />} loading={map.isPending} disabled={!selected} onPress={confirm} />
            <Button variant="secondary" label="Cancel" onPress={onClose} />
          </>
        )
      }
    >
      {card && !uid ? (
        <Field label="Card UID (hexadecimal)" error={error}>
          <Input value={uidInput} onChangeText={setUidInput} placeholder="23BDEB2C" autoCapitalize="characters" autoCorrect={false} onSubmitEditing={nextUid} returnKeyType="next" />
        </Field>
      ) : missing ? (
        <Alert tone="warning" title="Needs a server update">
          The app cannot list students yet, so it cannot pick who gets this card. The card stays in the New list until it is assigned.
        </Alert>
      ) : (
        <>
          <Field label="Search students" hint="Name, email, student ID or course">
            <Input value={search} onChangeText={setSearch} placeholder="Type to search" autoCorrect={false} />
          </Field>
          <View style={{ gap: 6 }}>
            {results.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground, textAlign: "center", padding: SPACING.lg }]}>No students match.</Text> : null}
            {results.map((s) => {
              const on = selected?.id === s.id;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => {
                    setSelected(s);
                    setCode(s.studentIdCode ?? "");
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={{
                    minHeight: 56,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACING.md,
                    padding: SPACING.md,
                    borderRadius: RADII.control,
                    borderWidth: 1,
                    borderColor: on ? colors.primary : colors.border,
                    backgroundColor: on ? colors.brandSoft : colors.card,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                      {s.fullName}
                    </Text>
                    <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                      {[s.studentIdCode, s.className || s.department].filter(Boolean).join(" · ") || s.email || "Student ID not set"}
                    </Text>
                  </View>
                  {s.rfidCardId && s.rfidCardId !== uid ? <Badge tone="amber">{`Has ${s.rfidCardId}`}</Badge> : on ? <Badge tone="blue">Selected</Badge> : null}
                </Pressable>
              );
            })}
          </View>
          {selected ? (
            <Field label="Student ID">
              <Input value={code} onChangeText={setCode} placeholder="230111075" autoCapitalize="characters" autoCorrect={false} />
            </Field>
          ) : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
        </>
      )}
    </Sheet>
  );
}

/** Reader to bus pairing (web: RfidDeviceSheet). Empty device id unpairs the bus. */
function ReaderSheet({
  open,
  buses,
  hwBusId,
  hwDeviceId,
  onClose,
  onDone,
}: {
  open: boolean;
  buses: DeskBus[];
  hwBusId: number | null;
  hwDeviceId: string | null;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const { colors } = useTheme();
  const pair = usePairReader();
  const [bus, setBus] = useState<DeskBus | null>(null);
  const [deviceId, setDeviceId] = useState("");
  const [pick, setPick] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const start = buses.find((b) => b.id === hwBusId) ?? buses[0] ?? null;
    setBus(start);
    setDeviceId(start?.rfidDeviceId || hwDeviceId || "");
    setError(null);
    setPick(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    if (!bus) return setError("Choose a bus.");
    const clean = deviceId.trim();
    setError(null);
    pair.mutate(
      { busId: bus.id, deviceId: clean || null },
      { onSuccess: () => onDone(clean ? `Reader ${clean} paired with Bus ${bus.busNumber}.` : `Reader removed from Bus ${bus.busNumber}.`), onError: (e) => setError(e.message) }
    );
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={pick ? "Choose a bus" : "Reader to bus pairing"}
      footer={
        pick ? (
          <Button variant="secondary" label="Back" onPress={() => setPick(false)} />
        ) : (
          <>
            <Button label="Save pairing" loading={pair.isPending} disabled={!bus} onPress={save} />
            <Button variant="secondary" label="Cancel" onPress={onClose} />
          </>
        )
      }
    >
      {pick ? (
        <BusChoiceList
          buses={buses}
          selected={bus?.id ?? null}
          onSelect={(b) => {
            setBus(b);
            setDeviceId(b.rfidDeviceId || "");
            setPick(false);
          }}
        />
      ) : (
        <>
          <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
            Pair ESP32 readers with buses without reflashing the firmware. Leave the device ID empty to remove the reader from the bus.
          </Text>
          <Field label="Bus">
            <Button variant="secondary" label={bus ? `Bus ${bus.busNumber}` : "Choose a bus"} onPress={() => setPick(true)} />
          </Field>
          <Field label="ESP32 device ID / MAC">
            <Input value={deviceId} onChangeText={setDeviceId} placeholder="24:6F:28:AB:12:CD" autoCapitalize="characters" autoCorrect={false} />
          </Field>
          {error ? <Alert tone="danger">{error}</Alert> : null}
        </>
      )}
    </Sheet>
  );
}
