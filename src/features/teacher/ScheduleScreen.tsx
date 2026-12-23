/**
 * Class timetable (web /teacher/schedule): pick a class, use a quick preset or set each weekday's bus to campus
 * and bus home, or mark the day off. "Apply to all my classes" saves the same week for every class.
 * Saved with POST /api/teacher/schedule-shift; student passes and crew lists follow it.
 */
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Check, GraduationCap } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, QueryState, Screen, SectionTitle, Skeleton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { to12h } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import { CardHeader, PickerField, Toggle } from "@/features/shared/ui";
import { useSaveSchedule, useTeacherSchedule, type ScheduleData } from "./api";
import { DAYS, applyPreset, buildScheduleMap, daysMissingBus, incomingShifts, istDayKey, keyOf, outgoingShifts, payloadFor, turnDayOn, type DayKey, type Preset, type ScheduleMap } from "./schedule";

const PRESETS: { key: Preset; title: string; detail: string }[] = [
  { key: "STANDARD", title: "Standard week", detail: "Mon–Fri full day, Sat half day, Sun off" },
  { key: "EXAM_HALFDAY", title: "Exams / half day", detail: "Mon–Sat, early bus home" },
  { key: "FULLDAY", title: "Long week", detail: "Mon–Sat full day" },
  { key: "ALL_OFF", title: "Break", detail: "Every day off" },
];

export function TeacherScheduleScreen() {
  const q = useTeacherSchedule();
  return (
    <QueryState query={q} skeleton={<Screen><Skeleton lines={4} height={120} /></Screen>}>
      {(d) => <Timetable data={d} onRefresh={() => q.refetch()} />}
    </QueryState>
  );
}

function Timetable({ data, onRefresh }: { data: ScheduleData; onRefresh: () => Promise<unknown> }) {
  const { colors } = useTheme();
  const save = useSaveSchedule();
  const [classId, setClassId] = useState(data.classes[0]?.id || "");
  const [map, setMap] = useState<ScheduleMap>(() => buildScheduleMap(data));
  const [allClasses, setAllClasses] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const today = istDayKey();

  // A refetch (pull to refresh, another device) replaces unsaved edits only when nothing was edited.
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) setMap(buildScheduleMap(data));
  }, [data, dirty]);

  const ins = useMemo(() => incomingShifts(data.shifts), [data.shifts]);
  const outs = useMemo(() => outgoingShifts(data.shifts), [data.shifts]);
  const label = (s: { name: string; start_time: string | null }) => (s.start_time ? `${to12h(s.start_time)} · ${s.name}` : s.name);
  const inOpts = [{ value: "", label: "No bus to campus" }, ...ins.map((s) => ({ value: s.id, label: label(s) }))];
  const outOpts = [{ value: "", label: "No bus home" }, ...outs.map((s) => ({ value: s.id, label: label(s) }))];
  const cls = data.classes.find((c) => c.id === classId) || data.classes[0];

  if (data.classes.length === 0) {
    return (
      <Screen onRefresh={onRefresh}>
        <Card>
          <EmptyState icon={<GraduationCap size={24} color={colors.mutedForeground} />} title="No classes yet" description="Ask the transport office to link your classes to your profile." />
        </Card>
      </Screen>
    );
  }

  const change = (day: DayKey, patch: Partial<{ incoming: string | null; outgoing: string | null; off: boolean }>) => {
    setDirty(true);
    setMsg(null);
    setMap((m) => {
      const k = keyOf(classId, day);
      if (patch.off === false) return { ...m, [k]: turnDayOn(m, classId, day, data.shifts) };
      return { ...m, [k]: { ...(m[k] || { incoming: null, outgoing: null, off: false, notes: "" }), ...patch } };
    });
  };

  const preset = (p: Preset) => {
    setDirty(true);
    const ids = allClasses ? data.classes.map((c) => c.id) : [classId];
    setMap((m) => applyPreset(m, ids, p, data.shifts));
    setMsg({ ok: true, text: `Preset applied to ${ids.length === 1 ? "this class" : "all your classes"}. Tap “Save timetable” to keep it.` });
  };

  const submit = () => {
    const missing = daysMissingBus(map, classId);
    if (missing.length) {
      setMsg({ ok: false, text: `Pick a bus to campus or a bus home for ${missing.join(", ")}, or mark ${missing.length === 1 ? "it" : "them"} as a day off.` });
      return;
    }
    const ids = allClasses ? data.classes.map((c) => c.id) : [classId];
    save.mutate(
      { classIds: ids, schedules: payloadFor(map, classId) },
      {
        onSuccess: (r) => {
          setDirty(false);
          setMsg({ ok: true, text: r?.message || `Timetable saved for ${ids.length} ${ids.length === 1 ? "class" : "classes"}.` });
        },
        onError: (e) => setMsg({ ok: false, text: e.message }),
      }
    );
  };

  return (
    <Screen onRefresh={onRefresh}>
      <Field label="Class">
        <PickerField
          title="Class"
          placeholder="Choose class"
          value={classId}
          onChange={(v) => {
            setClassId(v);
            setMsg(null);
          }}
          options={data.classes.map((c) => ({ value: c.id, label: c.name, hint: `${c.studentCount} students · ${c.activeCommuters} by bus` }))}
        />
      </Field>
      {cls ? (
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
          {[cls.course, cls.section && `Section ${cls.section}`].filter(Boolean).join(" · ") || "Course not set"} · {cls.studentCount} students, {cls.activeCommuters} by bus
        </Text>
      ) : null}
      {data.classes.length > 1 ? <Toggle label="Apply changes to all my classes" value={allClasses} onChange={setAllClasses} /> : null}

      <SectionTitle>Quick presets</SectionTitle>
      <View style={styles.presets}>
        {PRESETS.map((p) => (
          <Pressable
            key={p.key}
            accessibilityRole="button"
            accessibilityLabel={`${p.title}. ${p.detail}`}
            onPress={() => preset(p.key)}
            style={({ pressed }) => [styles.preset, { backgroundColor: pressed ? colors.subtle : colors.card, borderColor: colors.border }]}
          >
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{p.title}</Text>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{p.detail}</Text>
          </Pressable>
        ))}
      </View>

      <SectionTitle>Week</SectionTitle>
      {DAYS.map((day) => {
        const s = map[keyOf(classId, day.key)] || { incoming: null, outgoing: null, off: false, notes: "" };
        const missing = !s.off && !s.incoming && !s.outgoing;
        return (
          <Card key={day.key} style={missing ? { borderColor: colors.dangerBorder } : undefined}>
            <CardHeader
              title={day.label}
              subtitle={s.notes || undefined}
              action={
                <View style={styles.badges}>
                  {day.key === today ? <Badge tone="brand">Today</Badge> : null}
                  {s.off ? <Badge>Day off</Badge> : missing ? <Badge tone="red">No bus</Badge> : <Badge tone="green" icon={<Check size={12} color={colors.success} />}>On</Badge>}
                </View>
              }
            />
            {!s.off ? (
              <>
                <Field label="Bus to campus">
                  <PickerField title={`${day.label}: bus to campus`} placeholder="No bus to campus" value={s.incoming || ""} onChange={(v) => change(day.key, { incoming: v || null })} options={inOpts} />
                </Field>
                <Field label="Bus home">
                  <PickerField title={`${day.label}: bus home`} placeholder="No bus home" value={s.outgoing || ""} onChange={(v) => change(day.key, { outgoing: v || null })} options={outOpts} />
                </Field>
              </>
            ) : null}
            <Button variant={s.off ? "secondary" : "ghost"} label={s.off ? "Classes this day" : "Mark day off"} onPress={() => change(day.key, { off: !s.off })} />
          </Card>
        );
      })}
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      <Button size="lg" label="Save timetable" loading={save.isPending} onPress={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  presets: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  preset: { flexGrow: 1, flexBasis: "45%", minHeight: 64, padding: SPACING.md, borderRadius: RADII.control, borderWidth: 1, gap: 2 },
  badges: { flexDirection: "row", gap: 4 },
});
