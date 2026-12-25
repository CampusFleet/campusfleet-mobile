/**
 * Shifts (web /transport-admin/shifts, TransportAdminShiftsView): regular campus shifts with their departure
 * window and booking cutoff. Create, edit, switch off / delete, turn back on, drop a time change waiting for
 * tomorrow. The list always comes from GET /api/shifts after a write (no local copy can go stale).
 * Under the cutoff field: the recommended cutoff from GET /api/transport-admin/shifts/cutoff-advice (rule in
 * lib/cutoff.ts) and a non-blocking warning when the value is lower; a save response `warning` is shown too.
 */
import { useMemo, useState } from "react";
import { router } from "expo-router";
import { Alert as RNAlert, Text, View } from "react-native";
import { Building2, Clock, Home, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Segmented, Stat } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction, useClientState, useCutoffAdvice, useShifts } from "../api";
import { Chips, errorText, SearchField, useFlash } from "../components/controls";
import { CutoffAdvice } from "../components/CutoffAdvice";
import { FormSheet } from "../components/FormSheet";
import { DIRECTION_LABEL, formatDate, formatTime, isTime, sentence } from "../lib/format";
import type { Shift } from "../types";

const SHIFT_TYPES = ["MORNING", "AFTERNOON", "EVENING", "NIGHT"] as const;
const TIME_PRESETS: Record<string, string[]> = {
  HOME_TO_CAMPUS: ["06:45", "07:00", "07:20", "07:45", "08:15", "09:00"],
  CAMPUS_TO_HOME: ["13:30", "15:00", "16:15", "17:00", "17:45", "18:30"],
};

interface ShiftForm {
  id?: string;
  name: string;
  shiftType: string;
  direction: "HOME_TO_CAMPUS" | "CAMPUS_TO_HOME";
  startTime: string;
  endTime: string;
  cutoff: string;
  campusId?: string | null;
}

const NEW_SHIFT: ShiftForm = { name: "", shiftType: "MORNING", direction: "HOME_TO_CAMPUS", startTime: "07:30", endTime: "08:45", cutoff: "30" };

type DirFilter = "ALL" | "HOME_TO_CAMPUS" | "CAMPUS_TO_HOME";

export function ShiftsScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const shiftsQ = useShifts();
  const cs = useClientState();
  const [flash, show] = useFlash();
  const [q, setQ] = useState("");
  const [dir, setDir] = useState<DirFilter>("ALL");
  const [showRetired, setShowRetired] = useState(false);
  const [form, setForm] = useState<ShiftForm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const { user } = useAuth();
  const adviceCampusId = form?.campusId || user?.campusId || cs.data?.campuses?.[0]?.id || null;
  const advice = useCutoffAdvice(adviceCampusId, form != null);

  const tripCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of cs.data?.trips || []) if (t.shiftId) m.set(t.shiftId, (m.get(t.shiftId) || 0) + 1);
    return m;
  }, [cs.data]);

  const writes = { invalidate: [taKeys.shifts], clientState: true };
  const save = useAction(async (f: ShiftForm) => {
    const body = {
      name: f.name.trim(),
      shiftType: f.shiftType,
      direction: f.direction,
      startTime: f.startTime.trim(),
      endTime: f.endTime.trim(),
      bookingCutoffMins: Number(f.cutoff),
      isSpecial: false as const,
    };
    return f.id ? api.put<any>("/api/shifts", { id: f.id, ...body }) : api.post<any>("/api/shifts", body);
  }, writes);
  const remove = useAction((s: Shift) => api.delete<any>("/api/shifts", { query: { id: s.id } }), writes);
  const patch = useAction((v: { id: string; body: Record<string, unknown> }) => api.put<any>("/api/shifts", { id: v.id, ...v.body }), writes);

  const submit = () => {
    if (!form) return;
    if (!form.name.trim()) return setFormError("Enter the shift name.");
    if (!isTime(form.startTime) || !isTime(form.endTime)) return setFormError("Enter times as HH:MM, for example 07:30.");
    const cut = Number(form.cutoff);
    if (!Number.isInteger(cut) || cut < 5 || cut > 240) return setFormError("The final boarding chart must be 5 to 240 minutes before departure.");
    setFormError(null);
    save.mutate(form, {
      onSuccess: (d) => {
        setForm(null);
        const done =
          form.id && d?.scheduledFrom
            ? `Today's runs of "${form.name}" have already started, so the new time applies from ${formatDate(d.scheduledFrom)}.`
            : form.id
              ? `Shift "${form.name}" updated.`
              : `Shift "${form.name}" created.`;
        const warning = typeof d?.warning === "string" && d.warning.trim() ? d.warning.trim() : null;
        show(warning ? `${done} ${warning}` : done, warning ? "warning" : "success");
      },
      onError: (e) => setFormError(errorText(e)),
    });
  };

  const askDelete = (s: Shift) => {
    const n = tripCount.get(s.id) || 0;
    const retire = n > 0;
    RNAlert.alert(
      retire ? `Switch off shift "${s.name}"?` : `Delete shift "${s.name}"?`,
      retire ? `It has ${n} trip(s), so it will be switched off instead of deleted to keep trip history.` : "This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: retire ? "Switch off" : "Delete shift",
          style: "destructive",
          onPress: () =>
            remove.mutate(s, {
              onSuccess: (d) => show(d?.message || (d?.retired ? `Shift "${s.name}" has past trips, so it was switched off.` : `Shift "${s.name}" deleted.`)),
              onError: (e) => show(errorText(e), "danger"),
            }),
        },
      ]
    );
  };

  const dropPending = (s: Shift) =>
    RNAlert.alert(`Drop the new time for "${s.name}"?`, "The shift keeps its current time tomorrow and after.", [
      { text: "Keep it", style: "cancel" },
      {
        text: "Drop the change",
        style: "destructive",
        onPress: () =>
          patch.mutate(
            { id: s.id, body: { cancelPending: true } },
            { onSuccess: () => show("The change waiting for tomorrow was dropped."), onError: (e) => show(errorText(e), "danger") }
          ),
      },
    ]);

  const turnOn = (s: Shift) =>
    patch.mutate({ id: s.id, body: { isActive: true } }, { onSuccess: () => show(`Shift "${s.name}" turned back on.`), onError: (e) => show(errorText(e), "danger") });

  return (
    <Screen onRefresh={() => Promise.all([shiftsQ.refetch(), cs.refetch()])}>
      {flash}
      <Button label="Create shift" icon={<Plus size={18} color={colors.primaryForeground} />} onPress={() => (setFormError(null), setForm({ ...NEW_SHIFT }))} />
      <QueryState query={shiftsQ}>
        {(all) => {
          const commuter = all.filter((s) => !s.isSpecial && s.direction !== "CAMPUS_TO_CAMPUS");
          const active = commuter.filter((s) => s.isActive !== false);
          const retired = commuter.length - active.length;
          const needle = q.trim().toLowerCase();
          const shown = commuter.filter(
            (s) =>
              (showRetired || s.isActive !== false) &&
              (dir === "ALL" || s.direction === dir) &&
              (!needle || `${s.name} ${s.shiftType} ${s.startTime} ${s.endTime}`.toLowerCase().includes(needle))
          );
          return (
            <>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Stat label="Shifts" value={active.length} />
                <Stat label="Home → Campus" value={active.filter((s) => s.direction === "HOME_TO_CAMPUS").length} />
                <Stat label="Campus → Home" value={active.filter((s) => s.direction === "CAMPUS_TO_HOME").length} />
              </View>
              <SearchField value={q} onChange={setQ} placeholder="Name or time" label="Search shifts" />
              <Chips<DirFilter>
                label="Filter by direction"
                value={dir}
                onChange={setDir}
                options={[
                  { value: "ALL", label: "All", count: active.length },
                  { value: "HOME_TO_CAMPUS", label: "Home → Campus" },
                  { value: "CAMPUS_TO_HOME", label: "Campus → Home" },
                ]}
              />
              {retired > 0 ? (
                <Button variant={showRetired ? "primary" : "secondary"} label={`${showRetired ? "Hide" : "Show"} switched off (${retired})`} onPress={() => setShowRetired((v) => !v)} />
              ) : null}
              {shown.length === 0 ? (
                <Card>
                  <EmptyState
                    icon={<Clock size={22} color={colors.mutedForeground} />}
                    title={all.length === 0 ? "No shifts yet" : "No shifts match"}
                    description={all.length === 0 ? "Create a shift to schedule departures." : "Change the search or the direction filter."}
                  />
                </Card>
              ) : (
                shown.map((s) => {
                  const off = s.isActive === false;
                  const DirIcon = s.direction === "HOME_TO_CAMPUS" ? Home : Building2;
                  return (
                    <Card key={s.id}>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                        <Badge tone={s.direction === "HOME_TO_CAMPUS" ? "green" : "blue"} icon={<DirIcon size={12} color={s.direction === "HOME_TO_CAMPUS" ? colors.success : colors.info} />}>
                          {DIRECTION_LABEL[s.direction] || sentence(s.direction)}
                        </Badge>
                        <Badge>{sentence(s.shiftType)}</Badge>
                        {off ? <Badge tone="amber">Switched off</Badge> : null}
                      </View>
                      <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{s.name}</Text>
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
                        {formatTime(s.startTime)} to {formatTime(s.endTime)}
                      </Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                        Booking cutoff {s.bookingCutoffMins} min before · {tripCount.get(s.id) || 0} trips
                      </Text>
                      {s.pendingChange ? (
                        <Alert tone="info" title={`New time from ${formatDate(s.pendingChange.from)}`}>
                          {[
                            s.pendingChange.startTime || s.pendingChange.endTime
                              ? `${formatTime(s.pendingChange.startTime || s.startTime)} to ${formatTime(s.pendingChange.endTime || s.endTime)}`
                              : null,
                            s.pendingChange.bookingCutoffMins != null ? `cutoff ${s.pendingChange.bookingCutoffMins} min before` : null,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </Alert>
                      ) : null}
                      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                        {off ? (
                          <Button style={{ flex: 1 }} variant="secondary" label="Turn back on" icon={<RotateCcw size={16} color={colors.foreground} />} onPress={() => turnOn(s)} />
                        ) : (
                          <Button style={{ flex: 1 }} variant="secondary" label="Schedule trip" onPress={() => router.push(to("trips", { shiftId: s.id }))} />
                        )}
                        {s.pendingChange ? <Button variant="secondary" label="Drop change" onPress={() => dropPending(s)} /> : null}
                        <IconButton
                          label={`Edit shift ${s.name}`}
                          icon={<Pencil size={18} color={colors.foreground} />}
                          onPress={() => {
                            setFormError(null);
                            setForm({
                              id: s.id,
                              name: s.name,
                              shiftType: s.shiftType || "MORNING",
                              direction: s.direction === "CAMPUS_TO_HOME" ? "CAMPUS_TO_HOME" : "HOME_TO_CAMPUS",
                              startTime: s.startTime,
                              endTime: s.endTime,
                              cutoff: String(s.bookingCutoffMins || 30),
                              campusId: s.campusId ?? null,
                            });
                          }}
                        />
                        {!off ? <IconButton label={`Switch off or delete shift ${s.name}`} icon={<Trash2 size={18} color={colors.danger} />} onPress={() => askDelete(s)} /> : null}
                      </View>
                    </Card>
                  );
                })
              )}
            </>
          );
        }}
      </QueryState>

      <FormSheet
        open={form != null}
        title={form?.id ? "Edit shift" : "Create shift"}
        onClose={() => setForm(null)}
        primaryLabel={form?.id ? "Save changes" : "Create shift"}
        onPrimary={submit}
        primaryLoading={save.isPending}
        primaryDisabled={!form?.name.trim()}
      >
        {form ? (
          <>
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Set the departure window and when bookings close.</Text>
            {formError ? <Alert tone="danger">{formError}</Alert> : null}
            <Field label="Shift name">
              <Input value={form.name} onChangeText={(name) => setForm({ ...form, name })} placeholder="Incoming pick-up" />
            </Field>
            <Field label="Direction">
              <Segmented
                value={form.direction}
                onChange={(d) => setForm({ ...form, direction: d, shiftType: d === "HOME_TO_CAMPUS" ? "MORNING" : "EVENING" })}
                options={[
                  { value: "HOME_TO_CAMPUS", label: "Home → Campus" },
                  { value: "CAMPUS_TO_HOME", label: "Campus → Home" },
                ]}
              />
            </Field>
            <Field label="Category">
              <Chips label="Category" value={form.shiftType} onChange={(t) => setForm({ ...form, shiftType: t })} options={SHIFT_TYPES.map((t) => ({ value: t, label: sentence(t) }))} />
            </Field>
            <Field label="Quick times" hint="Sets the start, and the end one hour later.">
              <Chips
                label="Quick times"
                value={form.startTime}
                onChange={(t) => setForm({ ...form, startTime: t, endTime: `${String(Number(t.slice(0, 2)) + 1).padStart(2, "0")}:${t.slice(3)}` })}
                options={TIME_PRESETS[form.direction].map((t) => ({ value: t, label: formatTime(t) }))}
              />
            </Field>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Field label="Start time" hint="24-hour, HH:MM">
                  <Input value={form.startTime} onChangeText={(startTime) => setForm({ ...form, startTime })} keyboardType="numbers-and-punctuation" placeholder="07:30" maxLength={5} />
                </Field>
              </View>
              <View style={{ flex: 1 }}>
                <Field label="End time" hint="24-hour, HH:MM">
                  <Input value={form.endTime} onChangeText={(endTime) => setForm({ ...form, endTime })} keyboardType="numbers-and-punctuation" placeholder="08:45" maxLength={5} />
                </Field>
              </View>
            </View>
            <Field
              label="Final boarding chart (minutes before departure)"
              hint="The chart locks this many minutes before departure. Unconfirmed seats (students absent on the morning bus) are released then."
            >
              <Input value={form.cutoff} onChangeText={(cutoff) => setForm({ ...form, cutoff: cutoff.replace(/[^0-9]/g, "") })} keyboardType="number-pad" maxLength={3} />
            </Field>
            <CutoffAdvice advice={advice.data} value={form.cutoff} />
          </>
        ) : null}
      </FormSheet>
    </Screen>
  );
}
