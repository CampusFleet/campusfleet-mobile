/**
 * /engineer/transit: boarding checks (validation locks), walking distance, ride time, roll call timing and bus
 * switch auto-approval, per campus or shared. Same rules as the web (StaffTransportSettingsView) and spec
 * platform docs/BOARDING_LAYERS.md: GPS check-in (default, with its check-in distance), Face ID (all buses or a
 * pilot on chosen buses of the campus), RFID smart card and ESP32 door display (all buses or chosen buses of the
 * campus, `dynamicQrBusIds`); at least one stays on. Conductor's QR, transport manager's QR, bus pass scan and bus
 * card check are always-on backups, not switches.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Alert as RNAlert, Text, View } from "react-native";
import { ArrowRightLeft, BellRing, CheckCircle2, CreditCard, Info, LocateFixed, MapPin, MonitorSmartphone, Route, Save, ScanFace, Shield, TriangleAlert } from "lucide-react-native";
import { Alert, Badge, Button, Card, QueryState, Screen, Skeleton } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useResetCampusSettings, useSaveTransitSettings, useTransitSettings } from "./api";
import { ALWAYS_ON_BACKUPS, DEFAULT_LOCKS, GPS_RADIUS_MAX_M, GPS_RADIUS_MIN_M } from "@/lib/boarding-locks";
import { CardHeader, Choices, Lead, Stepper, SwitchRow, ToggleChips, kitStyles } from "./components/kit";
import {
  DOOR_SCOPE_HINT,
  DOOR_SCOPE_SHARED,
  activeLockCount as activeCount,
  attendanceModeFor as modeFor,
  doorScopeError,
  doorScopeOf,
  faceIdScopeError,
  faceIdScopeOf,
  formatHoursMins,
  locksForSave,
  setDoorScope,
  setFaceIdScope,
  toggleDoorBus,
  toggleLock as toggleLockIn,
  togglePilotBus,
  type BusScope,
  type DoorScope,
  type FaceIdScope,
  type LockKey,
} from "./logic";
import type { TransportSettings, ValidationLocks } from "./schemas";

const LOCK_ROWS: { key: LockKey; title: string; description: string; Icon: typeof ScanFace }[] = [
  { key: "gps", title: "GPS check-in", description: "Students tap “Mark me on the bus” near their own bus.", Icon: LocateFixed },
  { key: "faceId", title: "Face ID", description: "The bus camera checks the student's face.", Icon: ScanFace },
  { key: "rfid", title: "RFID smart card", description: "Students tap a card on the door reader (ESP32/RC522). Works offline and syncs later.", Icon: CreditCard },
  { key: "dynamicQr", title: "ESP32 door display", description: "Rolling QR on a screen at the bus door.", Icon: MonitorSmartphone },
];

const DEFAULTS: TransportSettings = {
  id: null,
  maxWalkDistanceKm: 3,
  autoAssignmentEnabled: true,
  seatSelectionMode: "AT_ATTENDANCE",
  attendanceMode: "ALL",
  validationLocks: DEFAULT_LOCKS,
  minFillPercent: 60,
  maxRideTimeMins: 90,
  capacityBufferPercent: 10,
  switchAutoApproveBelowPct: 90,
  rollCallMinutesBefore: 5,
};

export function TransitSettingsScreen() {
  const { colors } = useTheme();
  // null = first load: the server answers for the caller's campus and lists the campuses they may edit.
  const [target, setTarget] = useState<string | null>(null);
  const query = useTransitSettings(target);
  const first = useTransitSettings(null);
  const targets = first.data?.targets ?? null;
  const save = useSaveTransitSettings();
  const reset = useResetCampusSettings();
  const [draft, setDraft] = useState<TransportSettings | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  // "Only these buses" with no bus picked yet is a draft state: an empty bus list would mean every bus.
  const [faceScope, setFaceScope] = useState<FaceIdScope>("all");
  const [doorScope, setDoorScopeState] = useState<DoorScope>("all");

  // First load: global roles start on the shared settings, engineers on their first campus (as on the web).
  useEffect(() => {
    if (target !== null || !targets) return;
    const start = targets.canEditDefault ? "default" : targets.campuses[0]?.id;
    if (start) setTarget(start);
  }, [targets, target]);

  const loaded = query.data?.settings ?? null;
  const original = useMemo(() => (loaded ? JSON.stringify(loaded) : ""), [loaded]);
  useEffect(() => {
    if (!loaded) return;
    setDraft(loaded);
    setFaceScope(faceIdScopeOf(loaded.validationLocks));
    setDoorScopeState(doorScopeOf(loaded.validationLocks));
  }, [original]); // eslint-disable-line react-hooks/exhaustive-deps

  const settings = draft ?? loaded;
  const hasChanges = Boolean(draft && loaded && JSON.stringify(draft) !== original);

  const noTarget = Boolean(targets && !targets.canEditDefault && targets.campuses.length === 0);
  const readOnly = noTarget;
  const editingCampus = Boolean(target && target !== "default");
  const campusName = targets?.campuses.find((c) => c.id === target)?.name ?? null;
  const source = query.data?.source ?? "default";

  const update = <K extends keyof TransportSettings>(key: K, value: TransportSettings[K]) => setDraft((d) => {
    const base = d ?? loaded;
    return base ? { ...base, [key]: value } : base;
  });

  const buses = query.data?.buses ?? [];
  const setLocks = (next: ValidationLocks) => {
    if (!settings) return;
    setMessage(null);
    setDraft({ ...settings, validationLocks: next, attendanceMode: modeFor(next) });
  };
  const toggleLock = (key: LockKey) => {
    if (!settings) return;
    const r = toggleLockIn(settings.validationLocks, key);
    if ("error" in r) return setMessage({ tone: "danger", text: r.error });
    setLocks(r.locks);
  };
  const pickFaceScope = (scope: FaceIdScope) => {
    if (!settings) return;
    setFaceScope(scope);
    setLocks(setFaceIdScope(settings.validationLocks, scope));
  };
  const scopeError = settings ? faceIdScopeError(settings.validationLocks, faceScope) : null;
  const pickDoorScope = (scope: DoorScope) => {
    if (!settings) return;
    setDoorScopeState(scope);
    setLocks(setDoorScope(settings.validationLocks, scope));
  };
  const doorError = settings ? doorScopeError(settings.validationLocks, doorScope) : null;

  const pick = (which: string) => {
    if (which === target) return;
    const go = () => {
      setDraft(null);
      setMessage(null);
      setTarget(which);
    };
    if (!hasChanges) return go();
    RNAlert.alert("Leave without saving?", "Your changes to these settings are not saved.", [
      { text: "Stay", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: go },
    ]);
  };

  const onSave = () => {
    if (!settings) return;
    if (scopeError || doorError) return setMessage({ tone: "danger", text: (scopeError || doorError)! });
    setMessage(null);
    const locks = locksForSave(settings.validationLocks);
    save.mutate(
      { ...settings, attendanceMode: modeFor(locks), validationLocks: locks, campusId: target ?? "default" },
      {
        onSuccess: (d) => {
          setDraft(d.settings);
          setFaceScope(faceIdScopeOf(d.settings.validationLocks));
          setDoorScopeState(doorScopeOf(d.settings.validationLocks));
          setMessage({ tone: "success", text: editingCampus ? `Saved for ${campusName ?? "this campus"}.` : "Shared settings saved for every campus without its own." });
        },
        onError: (e) => setMessage({ tone: "danger", text: e.message }),
      }
    );
  };

  const onUseShared = () => {
    if (!editingCampus || !target) return;
    RNAlert.alert("Use the shared settings?", `${campusName ?? "This campus"} stops using its own settings.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Use shared",
        style: "destructive",
        onPress: () =>
          reset.mutate(target, {
            onSuccess: () => {
              setDraft(null);
              setMessage({ tone: "success", text: `${campusName ?? "This campus"} uses the shared settings again.` });
            },
            onError: (e) => setMessage({ tone: "danger", text: e.message }),
          }),
      },
    ]);
  };

  const onDefaults = () =>
    RNAlert.alert("Reset to defaults?", "This fills in the default values. Nothing changes until you save.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Reset",
        onPress: () => {
          setFaceScope("all");
          setDoorScopeState("all");
          setDraft((d) => ({ ...DEFAULTS, id: d?.id ?? null }));
        },
      },
    ]);

  const showPicker = Boolean(targets && (targets.campuses.length > 1 || (targets.canEditDefault && targets.campuses.length > 0)));
  const waitingForTarget = target === null && Boolean(targets) && !noTarget;

  return (
    <Screen onRefresh={() => Promise.all([first.refetch(), query.refetch()])}>
      <Lead>Boarding checks, walking distance, ride time, roll call timing and bus switch rules.</Lead>
      <QueryState query={query} skeleton={<Skeleton lines={4} height={120} />}>
        {() =>
          !settings || waitingForTarget ? (
            <Skeleton lines={4} height={120} />
          ) : (
            <>
              {showPicker && targets ? (
                <Choices
                  label="Settings for"
                  value={target ?? "default"}
                  onChange={pick}
                  options={[
                    ...(targets.canEditDefault ? [{ value: "default", label: "Shared (every campus without its own)" }] : []),
                    ...targets.campuses.map((c) => ({ value: c.id, label: `${c.name}${c.hasOwn ? " · own settings" : ""}` })),
                  ]}
                />
              ) : null}

              {editingCampus ? (
                <View style={{ gap: SPACING.sm }}>
                  <Alert tone={source === "campus" ? "success" : "info"} title={source === "campus" ? `${campusName ?? "This campus"} uses its own settings` : `${campusName ?? "This campus"} uses the shared settings`}>
                    {source === "campus" ? "Changes here apply only to this campus's buses and students." : "Using the shared settings until you save. Saving gives this campus its own settings."}
                  </Alert>
                  {source === "campus" && !readOnly ? <Button variant="secondary" label="Use the shared settings again" loading={reset.isPending} onPress={onUseShared} /> : null}
                </View>
              ) : null}

              {noTarget ? (
                <Alert tone="info" title="View only">
                  You have no campus yet. Ask your administrator to assign your campus on Accounts and roles.
                </Alert>
              ) : null}
              {hasChanges ? (
                <Alert tone="info" title="Unsaved changes">
                  Save to apply these settings to all buses.
                </Alert>
              ) : null}
              {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}

              <Card>
                <CardHeader
                  icon={<ScanFace size={18} color={colors.primary} />}
                  title="Boarding checks"
                  subtitle="Turn on the ways students can check in at the bus. All checks that are on work at the same time; a student is only counted once."
                />
                <View style={[kitStyles.between, { alignItems: "center" }]}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{activeCount(settings.validationLocks)} of 4 checks on</Text>
                  <Badge tone={activeCount(settings.validationLocks) > 1 ? "green" : "blue"}>{activeCount(settings.validationLocks) > 1 ? "Any check works" : "Single check"}</Badge>
                </View>
                {LOCK_ROWS.map((l) => {
                  const locks = settings.validationLocks;
                  const on = locks[l.key];
                  return (
                    <View key={l.key} style={{ gap: SPACING.sm }}>
                      <SwitchRow
                        label={l.title}
                        badge={l.key === "gps" ? <Badge tone="brand">Default</Badge> : undefined}
                        description={l.description}
                        value={on}
                        disabled={readOnly}
                        onChange={() => toggleLock(l.key)}
                        icon={<l.Icon size={18} color={on ? colors.primaryForeground : colors.mutedForeground} />}
                      />
                      {l.key === "gps" && on ? (
                        <Stepper
                          label="Check-in distance (metres)"
                          min={GPS_RADIUS_MIN_M}
                          max={GPS_RADIUS_MAX_M}
                          step={10}
                          unit="m"
                          value={locks.gpsRadiusM}
                          disabled={readOnly}
                          onChange={(v) => setLocks({ ...locks, gpsRadiusM: v })}
                          hint={`The phone must be within ${locks.gpsRadiusM} m of the bus's live GPS position (${GPS_RADIUS_MIN_M}–${GPS_RADIUS_MAX_M} m).`}
                        />
                      ) : null}
                      {l.key === "faceId" && on ? (
                        <BusScopePicker
                          label="Face ID runs on"
                          chipsLabel="Pilot buses"
                          sharedText="The shared settings cannot have a Face ID pilot. Pick a campus to choose its buses."
                          hint="Face ID is optional at onboarding while it runs on some buses."
                          selected={locks.faceIdBusIds}
                          scope={faceScope}
                          editingCampus={editingCampus}
                          buses={buses}
                          disabled={readOnly}
                          error={scopeError}
                          onScope={pickFaceScope}
                          onToggleBus={(id) => setLocks(togglePilotBus(locks, id))}
                        />
                      ) : null}
                      {l.key === "dynamicQr" && on ? (
                        <BusScopePicker
                          label="Buses that use the door display"
                          chipsLabel="Door display buses"
                          sharedText={DOOR_SCOPE_SHARED}
                          hint={DOOR_SCOPE_HINT}
                          selected={locks.dynamicQrBusIds}
                          scope={doorScope}
                          editingCampus={editingCampus}
                          buses={buses}
                          disabled={readOnly}
                          error={doorError}
                          onScope={pickDoorScope}
                          onToggleBus={(id) => setLocks(toggleDoorBus(locks, id))}
                        />
                      ) : null}
                    </View>
                  );
                })}
                <View style={kitStyles.row}>
                  <Info size={16} color={colors.mutedForeground} />
                  <Text style={[TYPE.label, { color: colors.mutedForeground, flex: 1 }]}>{ALWAYS_ON_BACKUPS}</Text>
                </View>
              </Card>

              <Card>
                <CardHeader icon={<MapPin size={18} color={colors.primary} />} title="Walking distance" subtitle="How far a student may walk from home to their bus stop." />
                <Stepper
                  label="Max walking distance"
                  min={0.5}
                  max={10}
                  step={0.5}
                  unit="km"
                  value={settings.maxWalkDistanceKm}
                  disabled={readOnly}
                  onChange={(v) => update("maxWalkDistanceKm", v)}
                  hint={`Students farther than this are flagged for review. At 5 km/h that is about ${Math.round((settings.maxWalkDistanceKm / 5) * 60)} minutes.`}
                />
                <Alert tone="info">When a student saves their home location, the nearest stop within this distance is assigned. Bus switch requests also use this value.</Alert>
              </Card>

              <Card>
                <CardHeader icon={<Route size={18} color={colors.primary} />} title="Ride time" subtitle="Longest ride allowed on one route." />
                <Stepper
                  label="Max ride time per route"
                  min={30}
                  max={1440}
                  step={15}
                  unit="min"
                  value={settings.maxRideTimeMins}
                  disabled={readOnly}
                  onChange={(v) => update("maxRideTimeMins", v)}
                  hint={`The route generator won't create routes longer than this (${formatHoursMins(settings.maxRideTimeMins)}). Up to 24 hours.`}
                />
              </Card>

              <Card>
                <CardHeader icon={<BellRing size={18} color={colors.primary} />} title="Roll call before departure" subtitle="Asks every student on the bus list: are you in the bus?" />
                <Stepper
                  label="Start the roll call this long before the bus leaves"
                  min={1}
                  max={30}
                  step={1}
                  unit="min"
                  value={settings.rollCallMinutesBefore ?? 5}
                  disabled={readOnly}
                  onChange={(v) => update("rollCallMinutesBefore", v)}
                  hint={`Students get a notification ${settings.rollCallMinutesBefore ?? 5} min before the shift starts, and one reminder 2 min before. The conductor can also start it.`}
                />
              </Card>

              <Card>
                <CardHeader icon={<ArrowRightLeft size={18} color={colors.primary} />} title="Bus switch requests" subtitle="When a student's request to change bus is approved automatically." />
                <Stepper
                  label="Auto-approve when the new bus is less full than"
                  min={50}
                  max={100}
                  step={5}
                  unit="%"
                  value={settings.switchAutoApproveBelowPct}
                  disabled={readOnly}
                  onChange={(v) => update("switchAutoApproveBelowPct", v)}
                  hint="Requests above this go to the transport manager for review."
                />
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>What happens to a request</Text>
                <Decision
                  icon={<CheckCircle2 size={16} color={colors.success} />}
                  title="Approved automatically"
                  text={`All checks pass. New bus under ${settings.switchAutoApproveBelowPct}% full and walk under ${settings.maxWalkDistanceKm} km.`}
                />
                <Decision
                  icon={<TriangleAlert size={16} color={colors.warning} />}
                  title="Manager review"
                  text={`Some concerns, e.g. bus ${settings.switchAutoApproveBelowPct}–100% full or walk ${settings.maxWalkDistanceKm}–${settings.maxWalkDistanceKm + 1} km.`}
                />
                <Decision
                  icon={<Shield size={16} color={colors.danger} />}
                  title="Denied automatically"
                  text={`Bus full, walk over ${settings.maxWalkDistanceKm + 1} km, or a compliance problem. The manager can override.`}
                />
              </Card>

              <View style={{ gap: SPACING.sm }}>
                <Button
                  size="lg"
                  label={save.isPending ? "Saving…" : "Save settings"}
                  icon={save.isPending ? undefined : <Save size={18} color={colors.primaryForeground} />}
                  loading={save.isPending}
                  disabled={!hasChanges || readOnly || Boolean(scopeError || doorError)}
                  onPress={onSave}
                />
                <Button variant="secondary" label="Reset to defaults" disabled={readOnly} onPress={onDefaults} />
              </View>
            </>
          )
        }
      </QueryState>
    </Screen>
  );
}

function Decision({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 4, padding: SPACING.md, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.subtle }}>
      <View style={kitStyles.row}>
        {icon}
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{title}</Text>
      </View>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{text}</Text>
    </View>
  );
}

/**
 * "All buses" / "Only these buses" + bus chips for a check that can run on some buses only of the campus: the Face ID
 * pilot (`faceIdBusIds`) and the ESP32 door display (`dynamicQrBusIds`). The shared settings cannot have a bus list.
 * Web: components/transport-admin/BusScopePicker.tsx.
 */
function BusScopePicker({
  label,
  chipsLabel,
  sharedText,
  hint,
  selected,
  scope,
  editingCampus,
  buses,
  disabled,
  error,
  onScope,
  onToggleBus,
}: {
  label: string;
  chipsLabel: string;
  sharedText: string;
  hint: string;
  selected: number[];
  scope: BusScope;
  editingCampus: boolean;
  buses: { id: number; busNumber: string }[];
  disabled: boolean;
  error: string | null;
  onScope: (s: BusScope) => void;
  onToggleBus: (busId: number) => void;
}) {
  const { colors } = useTheme();
  if (!editingCampus) {
    return <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{sharedText}</Text>;
  }
  return (
    <View style={{ gap: SPACING.sm }}>
      <Choices<BusScope>
        label={label}
        value={scope}
        onChange={onScope}
        disabled={disabled}
        options={[
          { value: "all", label: "All buses" },
          { value: "some", label: "Only these buses" },
        ]}
      />
      {scope === "some" ? (
        <>
          {buses.length ? (
            <ToggleChips
              label={chipsLabel}
              options={buses.map((b) => ({ value: b.id, label: `Bus ${b.busNumber}` }))}
              selected={selected}
              onToggle={onToggleBus}
              disabled={disabled}
            />
          ) : (
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>This campus has no buses yet.</Text>
          )}
          {error ? (
            <Text accessibilityRole="alert" style={[TYPE.label, { color: colors.danger }]}>
              {error}
            </Text>
          ) : null}
          <Alert tone="info">{hint}</Alert>
        </>
      ) : null}
    </View>
  );
}
