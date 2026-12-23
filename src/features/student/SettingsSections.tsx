/**
 * Student sections of Account (web: SettingsView for students → ProfileSection, HomeStopSettings,
 * BiometricPrivacyCard, SeatPreferencesSettings, ShiftPreferencesSettings).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert as NativeAlert, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Armchair, ArrowUpRight, Clock, Lock, ScanFace, Trash2, UserRound, Users } from "lucide-react-native";
import { Alert, Badge, Button, Card, Field, Input, QueryState, Segmented, Skeleton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { formatRupees, to12h } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useUpdateProfile } from "@/features/shared/api";
import { CardHeader, InfoRows, PickerField } from "@/features/shared/ui";
import {
  studentKeys,
  useAcademic,
  useConsent,
  useHomeLocation,
  usePickupOptions,
  useSaveHomeLocation,
  useSaveSeatPrefs,
  useSaveShiftPrefs,
  useSeatPartnerAction,
  useSeatPartners,
  useSeatPrefs,
  useShiftPrefs,
  useStudentMe,
  upgradeZone,
  useUpgradeQuote,
  useWithdrawConsent,
} from "./api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AcademicFields, type AcademicValue } from "./components/AcademicFields";
import { HomePickup, type HomeValue } from "./components/HomePickup";
import { ordinal, phoneError, realPhone, realText, semesterOf } from "./onboardingForm";
import { topupPrefillRupees } from "./payments";
import type { PartnerRequest } from "./schemas";

export function StudentProfileCard() {
  const { colors } = useTheme();
  const me = useStudentMe();
  const academic = useAcademic();
  const save = useUpdateProfile();
  const qc = useQueryClient();
  const [f, setF] = useState({ fullName: "", phone: "", studentIdCode: "", emergencyName: "", emergencyPhone: "" });
  const [ac, setAc] = useState<AcademicValue>({ campusId: "", courseId: "", branchId: "", specializationId: "", semester: "", classId: "" });
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const setAcademic = useCallback((p: Partial<AcademicValue>) => setAc((a) => ({ ...a, ...p })), []);

  useEffect(() => {
    if (ready || !me.data || !academic.data) return;
    const s = me.data;
    const cls = academic.data.classes.find((c) => c.id === s.classId);
    setF({
      fullName: realText(s.fullName),
      phone: realPhone(s.phone),
      studentIdCode: realText(s.studentIdCode),
      emergencyName: realText(s.emergencyContact.name),
      emergencyPhone: realPhone(s.emergencyContact.phone),
    });
    setAc({
      campusId: s.campusId || cls?.campus_id || "",
      courseId: cls?.course_id || "",
      branchId: cls?.branch_id || "",
      specializationId: cls?.specialization_id || "",
      semester: cls ? String(semesterOf(cls) ?? "") : "",
      classId: cls?.id || "",
    });
    setReady(true);
  }, [me.data, academic.data, ready]);

  if (me.isError && !me.data) return <Alert tone="warning">{me.error.message}</Alert>;
  if (!ready || !academic.data) return <Skeleton lines={1} height={220} />;
  const cls = academic.data.classes.find((c) => c.id === ac.classId);

  const submit = () => {
    setMsg(null);
    if (f.fullName.trim().length < 2) return setMsg({ ok: false, text: "Full name must be at least 2 characters." });
    if (f.phone && phoneError(f.phone)) return setMsg({ ok: false, text: phoneError(f.phone)! });
    if (f.emergencyPhone && phoneError(f.emergencyPhone)) return setMsg({ ok: false, text: `Emergency phone: ${phoneError(f.emergencyPhone)}` });
    save.mutate(
      {
        fullName: f.fullName.trim(),
        phone: f.phone.trim(),
        studentIdCode: f.studentIdCode.trim(),
        emergencyContactName: f.emergencyName.trim(),
        emergencyContactPhone: f.emergencyPhone.trim(),
        ...(cls ? { classId: cls.id, className: cls.name, semester: ac.semester ? `${ordinal(Number(ac.semester))} Sem` : undefined } : {}),
      },
      {
        onSuccess: (d) => {
          setMsg({ ok: true, text: d?.message || "Profile saved." });
          void qc.invalidateQueries({ queryKey: studentKeys.me });
        },
        onError: (e) => setMsg({ ok: false, text: e.message }),
      }
    );
  };

  return (
    <Card>
      <CardHeader icon={<UserRound size={20} color={colors.primary} />} title="Profile details" />
      <Field label="Full name">
        <Input value={f.fullName} onChangeText={(v) => setF((x) => ({ ...x, fullName: v }))} maxLength={100} autoComplete="name" />
      </Field>
      <Field label="Phone number">
        <Input value={f.phone} onChangeText={(v) => setF((x) => ({ ...x, phone: v }))} keyboardType="phone-pad" maxLength={16} />
      </Field>
      <Field label="University student ID">
        <Input value={f.studentIdCode} onChangeText={(v) => setF((x) => ({ ...x, studentIdCode: v.toUpperCase() }))} autoCapitalize="characters" maxLength={30} />
      </Field>
      <AcademicFields academic={academic.data} value={ac} onChange={setAcademic} showErrors={false} />
      <Field label="Emergency contact name">
        <Input value={f.emergencyName} onChangeText={(v) => setF((x) => ({ ...x, emergencyName: v }))} maxLength={100} />
      </Field>
      <Field label="Emergency contact phone">
        <Input value={f.emergencyPhone} onChangeText={(v) => setF((x) => ({ ...x, emergencyPhone: v }))} keyboardType="phone-pad" maxLength={16} />
      </Field>
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      <Button label="Save profile" loading={save.isPending} onPress={submit} />
    </Card>
  );
}

export function HomeStopCard() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const q = useHomeLocation();
  const save = useSaveHomeLocation();
  const qc = useQueryClient();
  const [home, setHome] = useState<HomeValue | null>(null);
  const [stopId, setStopId] = useState("");
  const [savedKey, setSavedKey] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const picked = useRef(true);
  const idem = useRef<{ stopId: string; key: string } | null>(null);

  useEffect(() => {
    if (!q.data) return;
    setHome(q.data.home);
    setStopId(q.data.stopId || "");
    setSavedKey(JSON.stringify([q.data.home, q.data.stopId || ""]));
  }, [q.data]);

  // New stop options only once the home pin moved (the saved home's options come with the settings).
  const homeMoved = Boolean(home && q.data && JSON.stringify(home) !== JSON.stringify(q.data.home));
  const pickup = usePickupOptions(homeMoved ? home : null, q.data?.campusId ?? null);
  const options = (homeMoved ? pickup.data?.options : undefined) ?? q.data?.options ?? [];
  useEffect(() => {
    const d = pickup.data;
    if (!d) return;
    setStopId((cur) => (picked.current && d.options.some((o) => o.stopId === cur && o.routeId) ? cur : d.defaultStopId || ""));
  }, [pickup.data]);

  const zoneState = q.data?.zoneState || (q.data?.zoneLocked ? "ACTIVE_PASS" : "FREE");
  const selected = options.find((o) => o.stopId === stopId) || null;
  const changingZone = Boolean(selected && selected.zoneId !== (q.data?.zoneId ?? null));
  const selectedFee = selected?.semesterFee != null ? Math.round(Number(selected.semesterFee) * 100) : null;
  const curFee = q.data?.currentZoneFeePaise ?? null;
  const higher = zoneState === "ACTIVE_PASS" && changingZone && curFee != null && selectedFee != null && selectedFee > curFee;
  const lower = zoneState === "ACTIVE_PASS" && changingZone && curFee != null && selectedFee != null && selectedFee < curFee;
  const blocked = changingZone && (zoneState === "PENDING_PAYMENT" || (zoneState === "ACTIVE_PASS" && !higher));
  const quote = useUpgradeQuote(higher ? stopId : null);
  const dirty = JSON.stringify([home, stopId]) !== savedKey;
  const expiry = q.data?.subscriptionExpiryDate;

  const upgrade = useMutation({
    mutationFn: () => {
      if (!idem.current || idem.current.stopId !== stopId) idem.current = { stopId, key: `zupg-${Date.now()}-${Math.random().toString(36).slice(2)}` };
      return upgradeZone({ latitude: home!.latitude, longitude: home!.longitude, address: home!.address, stopId }, idem.current.key);
    },
    onSuccess: (d) => {
      idem.current = null;
      setMsg({ ok: true, text: d.message || "Zone upgraded." });
      void qc.invalidateQueries({ queryKey: studentKeys.home });
      void qc.invalidateQueries({ queryKey: studentKeys.wallet });
    },
    onError: (e) => setMsg({ ok: false, text: e.message }),
  });

  return (
    <QueryState query={q} skeleton={<Skeleton lines={1} height={200} />}>
      {(d) => (
        <View style={{ gap: SPACING.md }}>
          {zoneState === "ACTIVE_PASS" ? (
            <View style={styles.row}>
              <Lock size={16} color={colors.mutedForeground} />
              <Text style={[TYPE.label, styles.flex, { color: colors.mutedForeground }]}>
                Same-zone stop changes are free. Moving to a higher-priced zone charges the prorated difference from your wallet for the remaining pass days
                {expiry ? ` (pass valid until ${expiry})` : ""}. Lower zones unlock after your pass ends.
              </Text>
            </View>
          ) : zoneState === "PENDING_PAYMENT" ? (
            <Alert tone="warning">Finish or cancel your pending payment before changing zones. Stops in your current zone can still be updated.</Alert>
          ) : (
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Changing your stop applies to future trips. Any ride already booked keeps its current bus and fare.</Text>
          )}
          <HomePickup
            title="Home and pickup stop"
            home={home}
            stopId={stopId}
            campus={null}
            options={options}
            loadingOptions={pickup.isFetching}
            outOfServiceArea={pickup.data?.outOfServiceArea ?? d.outOfServiceArea}
            onHome={(h) => {
              picked.current = false;
              setHome(h);
            }}
            onStop={(id) => {
              picked.current = true;
              setStopId(id);
            }}
            showErrors={false}
          />
          {lower ? <Alert tone="warning">{`This stop is in a lower-priced zone than your active pass${expiry ? ` (ends ${expiry})` : ""}. You can switch to a lower zone after your pass ends.`}</Alert> : null}
          {blocked && !lower ? (
            <Alert tone="warning">
              {zoneState === "PENDING_PAYMENT"
                ? "Finish or cancel your pending payment before switching to a different zone."
                : "This stop is in a different zone from your active pass. Contact the transport office for help."}
            </Alert>
          ) : null}
          {higher ? (
            <Card style={{ borderColor: colors.brandBorder, backgroundColor: colors.brandSoft }}>
              <CardHeader icon={<ArrowUpRight size={18} color={colors.primary} />} title="Upgrade required for this zone" subtitle="Applies to future trips only. Any ride already booked today keeps its current bus." />
              {quote.isLoading ? <Skeleton lines={1} height={64} /> : null}
              {quote.isError ? <Alert tone="danger">{quote.error.message}</Alert> : null}
              {quote.data ? (
                <>
                  <InfoRows
                    rows={[
                      { label: "Current zone", value: `${quote.data.fromZoneName} (${formatRupees(quote.data.fromFeePaise)})` },
                      { label: "New zone", value: `${quote.data.toZoneName} (${formatRupees(quote.data.toFeePaise)})` },
                      { label: "Remaining days", value: `${quote.data.remainingDays} of ${quote.data.totalDays} days` },
                      { label: "Wallet balance", value: formatRupees(quote.data.availablePaise) },
                      { label: "Upgrade amount", value: formatRupees(quote.data.upgradePaise), strong: true },
                    ]}
                  />
                  {quote.data.shortPaise > 0 ? (
                    <>
                      <Alert tone="warning">{`Add at least ${formatRupees(quote.data.shortPaise)} to your wallet to upgrade (suggested top-up: ₹${topupPrefillRupees(quote.data.shortPaise)}).`}</Alert>
                      <Button label="Add money to wallet" onPress={() => router.push(to("wallet", { amount: String(topupPrefillRupees(quote.data!.shortPaise)) }))} />
                    </>
                  ) : (
                    <Button label={`Pay ${formatRupees(quote.data.upgradePaise)} from wallet & upgrade`} loading={upgrade.isPending} onPress={() => upgrade.mutate()} />
                  )}
                </>
              ) : null}
            </Card>
          ) : null}
          {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
          {!higher ? (
            <Button
              label="Save home and stop"
              loading={save.isPending}
              disabled={!dirty || !home || !stopId || blocked}
              onPress={() =>
                home &&
                save.mutate(
                  { ...home, stopId },
                  {
                    onSuccess: (r) => {
                      setSavedKey(JSON.stringify([home, stopId]));
                      setMsg({ ok: true, text: r?.message || "Saved." });
                    },
                    onError: (e) => setMsg({ ok: false, text: e.message }),
                  }
                )
              }
            />
          ) : null}
        </View>
      )}
    </QueryState>
  );
}

export function FaceIdPrivacyCard() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const q = useConsent();
  const withdraw = useWithdrawConsent();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const s = q.data;
  if (!s) return null;
  const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN") : "");
  return (
    <Card>
      <CardHeader icon={<ScanFace size={20} color={colors.primary} />} title="Face ID and privacy" action={s.enrolled ? <Badge tone="green" dot>Active</Badge> : <Badge>Off</Badge>} />
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
        {s.enrolled
          ? `Face ID is active (consent ${s.consentVersion ?? "version not set"}${s.grantedAt ? `, given ${date(s.grantedAt)}` : ""}).`
          : s.withdrawnAt
            ? `You withdrew consent on ${date(s.withdrawnAt)}. Your face data was deleted.`
            : "Face ID is not set up. You can turn it on from Your details at any time."}
      </Text>
      {s.needsReconsent ? <Alert tone="warning">The privacy notice changed. Please enrol again to accept the new version.</Alert> : null}
      {!s.enrolled ? <Button variant="secondary" label="Open Your details" onPress={() => router.push(to("onboarding"))} /> : null}
      {s.enrolled ? (
        <Button
          variant="danger"
          label="Withdraw consent and delete face data"
          icon={<Trash2 size={16} color={colors.danger} />}
          loading={withdraw.isPending}
          onPress={() =>
            NativeAlert.alert("Withdraw Face ID consent?", "Your face data will be deleted and bus cameras will stop recognising you. You can still board with your pass or RFID card.", [
              { text: "Cancel", style: "cancel" },
              {
                text: "Withdraw and delete",
                style: "destructive",
                onPress: () =>
                  withdraw.mutate(undefined, {
                    onSuccess: (d) => setMsg({ ok: true, text: `Done. Deleted ${d?.templatesDeleted ?? 0} face template(s) and ${d?.evidenceDeleted ?? 0} camera photo(s).` }),
                    onError: (e) => setMsg({ ok: false, text: e.message }),
                  }),
              },
            ])
          }
        />
      ) : null}
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
    </Card>
  );
}

type Row = "FRONT" | "MIDDLE" | "BACK" | "NO_PREFERENCE";
type Pos = "WINDOW" | "AISLE" | "NO_PREFERENCE";

export function SeatPrefsCard() {
  const { colors } = useTheme();
  const prefs = useSeatPrefs();
  const save = useSaveSeatPrefs();
  const partners = useSeatPartners();
  const action = useSeatPartnerAction();
  const me = useStudentMe();
  const [row, setRow] = useState<Row>("NO_PREFERENCE");
  const [pos, setPos] = useState<Pos>("NO_PREFERENCE");
  const [partnerId, setPartnerId] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pmsg, setPmsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!prefs.data) return;
    setRow((prefs.data.rowPreference as Row) || "NO_PREFERENCE");
    setPos((prefs.data.positionPreference as Pos) || "NO_PREFERENCE");
  }, [prefs.data]);

  const myId = me.data?.id ?? null;
  const other = (r: PartnerRequest) => (r.sender_id === myId ? r.receiver_name : r.sender_name) || "your partner";
  const act = (b: Parameters<typeof action.mutate>[0]) =>
    action.mutate(b, {
      onSuccess: (d) => {
        setPmsg({ ok: true, text: d?.message || "Done." });
        setPartnerId("");
      },
      onError: (e) => setPmsg({ ok: false, text: e.message }),
    });
  const p = partners.data;

  return (
    <Card>
      <CardHeader icon={<Armchair size={20} color={colors.primary} />} title="Seat preferences" subtitle="Your seat is assigned by the boarding chart. It uses these when it can." />
      {!prefs.data ? (
        <Skeleton lines={2} height={44} />
      ) : (
        <>
          <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Row</Text>
          <Segmented<Row>
            value={row}
            onChange={setRow}
            options={[
              { value: "NO_PREFERENCE", label: "Any" },
              { value: "FRONT", label: "Front" },
              { value: "MIDDLE", label: "Middle" },
              { value: "BACK", label: "Back" },
            ]}
          />
          <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Seat</Text>
          <Segmented<Pos>
            value={pos}
            onChange={setPos}
            options={[
              { value: "NO_PREFERENCE", label: "Any" },
              { value: "WINDOW", label: "Window" },
              { value: "AISLE", label: "Aisle" },
            ]}
          />
          {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
          <Button
            label="Save preferences"
            loading={save.isPending}
            onPress={() =>
              save.mutate(
                { rowPreference: row, positionPreference: pos },
                { onSuccess: (d) => setMsg({ ok: true, text: d?.message || "Saved." }), onError: (e) => setMsg({ ok: false, text: e.message }) }
              )
            }
          />
        </>
      )}
      <View style={[styles.divider, { backgroundColor: colors.border }]} />
      <View style={styles.row}>
        <Users size={16} color={colors.foreground} />
        <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>Seat partner</Text>
      </View>
      {!p ? (
        <Skeleton lines={1} height={44} />
      ) : p.activePartnership ? (
        <View style={styles.rowBetween}>
          <Text style={[TYPE.body, styles.flex, { color: colors.foreground }]}>
            You sit with <Text style={{ fontWeight: "700" }}>{other(p.activePartnership)}</Text>.
          </Text>
          <Button variant="secondary" label="Remove" loading={action.isPending} onPress={() => act({ action: "UNLINK_PARTNER", requestId: p.activePartnership!.id })} />
        </View>
      ) : (
        <>
          {p.incomingRequests.map((r) => (
            <View key={r.id} style={[styles.invite, { backgroundColor: colors.brandSoft, borderColor: colors.border }]}>
              <Text style={[TYPE.body, { color: colors.foreground }]}>
                <Text style={{ fontWeight: "700" }}>{r.sender_name || "A classmate"}</Text> wants to sit with you.
              </Text>
              <View style={styles.row}>
                <Button label="Accept" loading={action.isPending && action.variables?.action === "ACCEPT_REQUEST"} onPress={() => act({ action: "ACCEPT_REQUEST", requestId: r.id })} />
                <Button variant="ghost" label="Decline" onPress={() => act({ action: "DECLINE_REQUEST", requestId: r.id })} />
              </View>
            </View>
          ))}
          {p.outgoingRequests.map((r) => (
            <View key={r.id} style={styles.rowBetween}>
              <Text style={[TYPE.body, styles.flex, { color: colors.foreground }]}>
                Waiting for <Text style={{ fontWeight: "700" }}>{r.receiver_name || "your classmate"}</Text> to accept.
              </Text>
              <Button variant="ghost" label="Cancel" onPress={() => act({ action: "CANCEL_REQUEST", requestId: r.id })} />
            </View>
          ))}
          {p.outgoingRequests.length === 0 ? (
            p.classmates.length === 0 ? (
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No other students ride your bus yet.</Text>
            ) : (
              <>
                <Field label="Choose someone on your bus">
                  <PickerField
                    title="Seat partner"
                    placeholder="Select a classmate"
                    value={partnerId}
                    onChange={setPartnerId}
                    options={p.classmates.map((c) => ({ value: c.id, label: c.name, hint: c.className ?? undefined }))}
                  />
                </Field>
                <Button label="Invite" disabled={!partnerId} loading={action.isPending && action.variables?.action === "SEND_REQUEST"} onPress={() => act({ action: "SEND_REQUEST", receiverId: partnerId })} />
              </>
            )
          ) : null}
        </>
      )}
      {pmsg ? <Alert tone={pmsg.ok ? "success" : "danger"}>{pmsg.text}</Alert> : null}
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Only students on your bus are listed. You are seated together from the next boarding chart, if two seats side by side are free.</Text>
    </Card>
  );
}

export function ShiftPrefsCard() {
  const { colors } = useTheme();
  const q = useShiftPrefs();
  const save = useSaveShiftPrefs();
  const [inId, setInId] = useState("");
  const [outId, setOutId] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (!q.data) return;
    setInId(q.data.preferences.preferredIncomingShiftId || "");
    setOutId(q.data.preferences.preferredOutgoingShiftId || "");
  }, [q.data]);
  const d = q.data;
  const t = d?.teacherDefaults;
  const opts = useMemo(
    () => ({
      in: [{ value: "", label: "Use class default" }, ...(d?.eligibleIncoming ?? []).map((s) => ({ value: s.id, label: `${s.name} · ${to12h(s.startTime) ?? "Not set"}` }))],
      out: [{ value: "", label: "Use class default" }, ...(d?.eligibleOutgoing ?? []).map((s) => ({ value: s.id, label: `${s.name} · ${to12h(s.startTime) ?? "Not set"}` }))],
    }),
    [d]
  );
  return (
    <Card>
      <CardHeader icon={<Clock size={20} color={colors.primary} />} title="Shift preferences" subtitle="Pick a different bus shift than your class default. The boarding chart uses these when a trip exists." />
      {!d ? (
        q.isError ? <Alert tone="warning">{q.error.message}</Alert> : <Skeleton lines={2} height={44} />
      ) : d.isTodayOff ? (
        <Alert tone="warning">Your class is off today. Shift preferences apply on working days.</Alert>
      ) : (
        <>
          {t?.incomingShiftId || t?.outgoingShiftId ? (
            <Alert tone="info" title="Your class's default shifts (today)">
              {[
                t.incomingShiftId ? `Pick-up: ${t.incomingShiftName ?? "Shift"} at ${to12h(t.incomingStartTime) ?? "Not set"}` : null,
                t.outgoingShiftId ? `Drop-off: ${t.outgoingShiftName ?? "Shift"} at ${to12h(t.outgoingStartTime) ?? "Not set"}` : null,
              ]
                .filter(Boolean)
                .join("\n")}
            </Alert>
          ) : null}
          <Field label="Preferred pick-up (earlier)" hint={d.eligibleIncoming.length === 0 ? "No earlier incoming shift is available." : undefined}>
            <PickerField title="Preferred pick-up" placeholder="Use class default" disabled={d.eligibleIncoming.length === 0} value={inId} onChange={setInId} options={opts.in} />
          </Field>
          <Field label="Preferred drop-off (later)" hint={d.eligibleOutgoing.length === 0 ? "No later outgoing shift is available." : undefined}>
            <PickerField title="Preferred drop-off" placeholder="Use class default" disabled={d.eligibleOutgoing.length === 0} value={outId} onChange={setOutId} options={opts.out} />
          </Field>
          {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
          <View style={styles.row}>
            <Button
              label="Save preferences"
              loading={save.isPending}
              onPress={() =>
                save.mutate(
                  { preferredIncomingShiftId: inId || null, preferredOutgoingShiftId: outId || null },
                  { onSuccess: (r) => setMsg({ ok: true, text: r?.message || "Saved." }), onError: (e) => setMsg({ ok: false, text: e.message }) }
                )
              }
            />
            {inId || outId ? (
              <Button
                variant="ghost"
                label="Reset to default"
                onPress={() => {
                  setInId("");
                  setOutId("");
                }}
              />
            ) : null}
          </View>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
            Your preference only works if a bus runs on your route for that shift. Otherwise you ride your class's default. Pick-up must be earlier than your class shift; drop-off must be later.
          </Text>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, flexWrap: "wrap" },
  rowBetween: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: SPACING.xs },
  invite: { gap: SPACING.sm, padding: SPACING.md, borderRadius: RADII.control, borderWidth: 1 },
});
