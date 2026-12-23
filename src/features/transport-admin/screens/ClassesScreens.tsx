/**
 * Classes and batches (web /transport-admin/classes, StaffClassesView): list with search; create; class detail
 * with edit, switch on/off, delete, advisors (add with "primary", remove), the shifts the section may book per
 * day (toggle, reset to all on) and its students. API /api/classes, /api/classes/:id, /teachers.
 */
import { useMemo, useState } from "react";
import { router, Stack } from "expo-router";
import { Alert as RNAlert, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Plus, Trash2, UserMinus } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, ListRow, QueryState, Screen, Skeleton } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction, useShifts } from "../api";
import { Chips, DayToggles, errorText, KeyValue, OptionPicker, SearchField, SectionHead, ToggleRow, useFlash, usePaged } from "../components/controls";
import { FormSheet } from "../components/FormSheet";
import { formatTime } from "../lib/format";

export interface ClassItem {
  id: string;
  name: string;
  course: string;
  semester?: string;
  year: string;
  section: string;
  specialization?: string;
  isActive: boolean;
  studentCount?: number;
  assignedTeachers?: { id: string; fullName: string; email: string; isPrimary: boolean }[];
  shiftSchedule?: Record<string, { enabled?: boolean; days?: Record<string, boolean> }>;
}
interface TeacherOption {
  id: string;
  full_name?: string;
  fullName?: string;
  email?: string;
  role?: string;
}

const COURSES = [
  { value: "B.Tech CSE", label: "B.Tech Computer Science and Engineering" },
  { value: "Diploma CSE", label: "Diploma in Computer Science and Engineering" },
  { value: "M.Tech CSE", label: "M.Tech Computer Science and Engineering" },
  { value: "B.Tech ECE", label: "B.Tech Electronics and Communication" },
  { value: "BCA", label: "Bachelor of Computer Applications (BCA)" },
  { value: "MCA", label: "Master of Computer Applications (MCA)" },
];
const SEMESTERS = ["1st Sem", "2nd Sem", "3rd Sem", "4th Sem", "5th Sem", "6th Sem", "7th Sem", "8th Sem"];
const TRACKS = [
  { value: "Core", label: "Core" },
  { value: "AIML", label: "AI and Machine Learning (AIML)" },
  { value: "CS", label: "Computer Science (CS)" },
  { value: "Cloud Computing", label: "Cloud Computing (CC)" },
];
export const yearOfSemester = (sem: string) => {
  const y = Math.ceil((parseInt(sem, 10) || 1) / 2);
  return `${y === 1 ? "1st" : y === 2 ? "2nd" : y === 3 ? "3rd" : "4th"} Year`;
};

export function useClasses() {
  return useQuery({ queryKey: taKeys.classes, queryFn: async () => (await api.get<{ classes: ClassItem[] }>("/api/classes")).classes || [] });
}
function useTeacherOptions() {
  return useQuery({
    queryKey: taKeys.classTeachers,
    queryFn: async () => ((await api.get<{ teachers: TeacherOption[] }>("/api/classes/teachers")).teachers || []).filter((t) => !t.role || t.role.toLowerCase() === "teacher"),
  });
}

interface ClassForm {
  id?: string;
  course: string;
  semester: string;
  section: string;
  specialization: string;
  assignedTeacherId: string;
}

function ClassFormSheet({ form, setForm, teachers, onDone }: { form: ClassForm | null; setForm: (f: ClassForm | null) => void; teachers: TeacherOption[]; onDone: (m: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  const save = useAction(
    (f: ClassForm) => {
      const body = { course: f.course, semester: f.semester, year: yearOfSemester(f.semester), section: f.section.trim().toUpperCase(), specialization: f.specialization };
      return f.id ? api.patch<any>(`/api/classes/${encodeURIComponent(f.id)}`, body) : api.post<any>("/api/classes", { ...body, assignedTeacherId: f.assignedTeacherId || undefined });
    },
    { invalidate: [taKeys.classes], clientState: true }
  );
  if (!form) return null;
  return (
    <FormSheet
      open
      title={form.id ? "Edit class" : "Create class"}
      onClose={() => setForm(null)}
      primaryLabel={form.id ? "Save class" : "Create class"}
      primaryLoading={save.isPending}
      onPrimary={() => {
        if (!form.section.trim()) return setError("Enter the section, for example A.");
        setError(null);
        save.mutate(form, {
          onSuccess: (d) => {
            setForm(null);
            onDone(form.id ? "Class updated." : `Class ${d?.class?.name || ""} created.`);
          },
          onError: (e) => setError(errorText(e, "Could not save the class.")),
        });
      }}
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <OptionPicker label="Program" value={form.course} onChange={(course) => setForm({ ...form, course })} options={COURSES} />
      <Field label="Semester">
        <Chips label="Semester" value={form.semester} onChange={(semester) => setForm({ ...form, semester })} options={SEMESTERS.map((s) => ({ value: s, label: s }))} />
      </Field>
      <Field label="Year" hint="Set from the semester.">
        <Input value={yearOfSemester(form.semester)} editable={false} />
      </Field>
      <Field label="Section">
        <Input value={form.section} onChangeText={(section) => setForm({ ...form, section: section.toUpperCase() })} autoCapitalize="characters" placeholder="A, B, C or CC" />
      </Field>
      <OptionPicker label="Track" value={form.specialization} onChange={(specialization) => setForm({ ...form, specialization })} options={TRACKS} />
      {!form.id ? (
        <OptionPicker
          label="Primary advisor (optional)"
          value={form.assignedTeacherId}
          onChange={(assignedTeacherId) => setForm({ ...form, assignedTeacherId })}
          searchable
          options={[{ value: "", label: "No advisor yet" }, ...teachers.map((t) => ({ value: t.id, label: t.full_name || t.fullName || "Name not set", hint: t.email }))]}
        />
      ) : null}
    </FormSheet>
  );
}

export function ClassesScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const q = useClasses();
  const teachers = useTeacherOptions();
  const [flash, show] = useFlash();
  const [s, setS] = useState("");
  const [status, setStatus] = useState<"ALL" | "ACTIVE" | "OFF">("ALL");
  const [form, setForm] = useState<ClassForm | null>(null);
  const shown = useMemo(
    () =>
      (q.data || []).filter(
        (c) =>
          (status === "ALL" || (status === "ACTIVE" ? c.isActive : !c.isActive)) &&
          (!s.trim() || `${c.name} ${c.course} ${c.section} ${c.year} ${c.specialization || ""}`.toLowerCase().includes(s.trim().toLowerCase()))
      ),
    [q.data, s, status]
  );
  const paged = usePaged(shown, 40);
  return (
    <Screen onRefresh={() => Promise.all([q.refetch(), teachers.refetch()])}>
      {flash}
      <Button label="Create class" icon={<Plus size={18} color={colors.primaryForeground} />} onPress={() => setForm({ course: "B.Tech CSE", semester: "3rd Sem", section: "A", specialization: "Core", assignedTeacherId: "" })} />
      <SearchField value={s} onChange={setS} placeholder="Class, program or section" label="Search classes" />
      <Chips
        label="Filter classes"
        value={status}
        onChange={setStatus}
        options={[
          { value: "ALL", label: "All", count: q.data?.length },
          { value: "ACTIVE", label: "Active", count: q.data?.filter((c) => c.isActive).length },
          { value: "OFF", label: "Switched off", count: q.data?.filter((c) => !c.isActive).length },
        ]}
      />
      <QueryState query={q}>
        {() =>
          shown.length === 0 ? (
            <Card>
              <EmptyState icon={<BookOpen size={22} color={colors.mutedForeground} />} title={q.data?.length ? "No classes match" : "No classes yet"} description={q.data?.length ? "Try another search." : "Create a class so students can be enrolled and book their shifts."} />
            </Card>
          ) : (
            <>
              {paged.items.map((c) => (
                <ListRow
                  key={c.id}
                  label={c.name}
                  hint={[c.course, c.year, c.section ? `Sec ${c.section}` : null, `${c.studentCount ?? 0} students`, `${c.assignedTeachers?.length || 0} advisors`].filter(Boolean).join(" · ")}
                  right={c.isActive ? null : <Badge>Off</Badge>}
                  onPress={() => router.push(to(`classes/${encodeURIComponent(c.id)}`))}
                />
              ))}
              {paged.more}
            </>
          )
        }
      </QueryState>
      <ClassFormSheet form={form} setForm={setForm} teachers={teachers.data || []} onDone={(m) => show(m)} />
    </Screen>
  );
}

type Tab = "OVERVIEW" | "SHIFTS" | "STUDENTS";

export function ClassDetailScreen({ classId }: { classId: string }) {
  const { colors } = useTheme();
  const q = useClasses();
  const teachers = useTeacherOptions();
  const shifts = useShifts();
  const students = useQuery({
    queryKey: taKeys.classStudents(classId),
    queryFn: async () => (await api.get<{ students: { id: string; full_name: string; email: string; phone?: string }[] }>(`/api/classes/${encodeURIComponent(classId)}`)).students || [],
  });
  const [flash, show] = useFlash();
  const [tab, setTab] = useState<Tab>("OVERVIEW");
  const [form, setForm] = useState<ClassForm | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [teacherId, setTeacherId] = useState("");
  const [primary, setPrimary] = useState(false);
  const inv = { invalidate: [taKeys.classes, taKeys.classStudents(classId)], clientState: true };
  const patch = useAction((body: Record<string, unknown>) => api.patch<any>(`/api/classes/${encodeURIComponent(classId)}`, body), inv);
  const remove = useAction(() => api.delete<any>(`/api/classes/${encodeURIComponent(classId)}`), inv);
  const addTeacher = useAction((b: { teacherId: string; isPrimary: boolean }) => api.post<any>(`/api/classes/${encodeURIComponent(classId)}/teachers`, b), inv);
  const removeTeacher = useAction((id: string) => api.delete<any>(`/api/classes/${encodeURIComponent(classId)}/teachers`, { query: { teacherId: id } }), inv);
  const cls = q.data?.find((c) => c.id === classId) || null;
  const fleetShifts = (shifts.data || []).filter((s) => s.isActive !== false && !s.isSpecial);
  const toggleShift = (shiftId: string, dayKey?: string) => {
    if (!cls) return;
    const schedule = { ...(cls.shiftSchedule || {}) };
    const rule = { ...(schedule[shiftId] || { enabled: true, days: {} }) };
    if (dayKey) {
      const days = { ...(rule.days || {}) };
      days[dayKey] = !(days[dayKey] !== false);
      schedule[shiftId] = { ...rule, days };
    } else schedule[shiftId] = { ...rule, enabled: !(rule.enabled !== false) };
    patch.mutate({ shiftSchedule: schedule }, { onError: (e) => show(errorText(e, "Could not save the shift schedule."), "danger") });
  };
  return (
    <Screen onRefresh={() => Promise.all([q.refetch(), students.refetch(), shifts.refetch()])}>
      {flash}
      <QueryState query={q}>
        {() =>
          !cls ? (
            <Card>
              <EmptyState icon={<BookOpen size={22} color={colors.mutedForeground} />} title="Class not found" description="It may have been deleted." />
            </Card>
          ) : (
            <>
              <Stack.Screen options={{ title: cls.name }} />
              <Chips<Tab>
                label="Class sections"
                value={tab}
                onChange={setTab}
                options={[
                  { value: "OVERVIEW", label: "Overview and advisors" },
                  { value: "SHIFTS", label: "Shift schedule" },
                  { value: "STUDENTS", label: "Students", count: cls.studentCount ?? 0 },
                ]}
              />
              {tab === "OVERVIEW" ? (
                <>
                  <Card>
                    <KeyValue
                      rows={[
                        ["Program", cls.course],
                        ["Semester", cls.semester || "Not set"],
                        ["Year", cls.year],
                        ["Section", cls.section],
                        ["Track", cls.specialization || "Core"],
                        ["Students", String(cls.studentCount ?? 0)],
                      ]}
                    />
                    <ToggleRow
                      label="Class is active"
                      description="A switched-off class cannot get new students."
                      value={cls.isActive}
                      onChange={(v) => patch.mutate({ isActive: v }, { onSuccess: () => show(v ? "Class switched on." : "Class switched off."), onError: (e) => show(errorText(e), "danger") })}
                    />
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <Button
                        style={{ flex: 1 }}
                        variant="secondary"
                        label="Edit class"
                        onPress={() => setForm({ id: cls.id, course: cls.course, semester: cls.semester || "3rd Sem", section: cls.section, specialization: cls.specialization || "Core", assignedTeacherId: "" })}
                      />
                      <IconButton
                        label={`Delete ${cls.name}`}
                        icon={<Trash2 size={18} color={colors.danger} />}
                        onPress={() =>
                          RNAlert.alert(`Delete ${cls.name}?`, "Every student in this class is unenrolled and its timetable is deleted.", [
                            { text: "Cancel", style: "cancel" },
                            { text: "Delete class", style: "destructive", onPress: () => remove.mutate(undefined, { onSuccess: () => router.back(), onError: (e) => show(errorText(e, "Could not delete the class."), "danger") }) },
                          ])
                        }
                      />
                    </View>
                  </Card>
                  <Card>
                    <SectionHead title="Advisors" action={<Button variant="secondary" label="Add" icon={<Plus size={16} color={colors.foreground} />} onPress={() => (setTeacherId(""), setPrimary(false), setAddOpen(true))} />} />
                    {(cls.assignedTeachers || []).length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No teacher is assigned yet.</Text> : null}
                    {(cls.assignedTeachers || []).map((t) => (
                      <View key={t.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{t.fullName || "Name not set"}</Text>
                          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{t.email || "Email not set"}</Text>
                        </View>
                        {t.isPrimary ? <Badge tone="brand">Primary</Badge> : null}
                        <IconButton
                          label={`Remove ${t.fullName}`}
                          icon={<UserMinus size={18} color={colors.danger} />}
                          onPress={() =>
                            RNAlert.alert(`Remove ${t.fullName}?`, `${t.fullName} will no longer be assigned to ${cls.name}.`, [
                              { text: "Cancel", style: "cancel" },
                              { text: "Remove teacher", style: "destructive", onPress: () => removeTeacher.mutate(t.id, { onSuccess: () => show(`Removed ${t.fullName} from ${cls.name}.`), onError: (e) => show(errorText(e), "danger") }) },
                            ])
                          }
                        />
                      </View>
                    ))}
                  </Card>
                </>
              ) : null}
              {tab === "SHIFTS" ? (
                <>
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Every shift is allowed by default. Turn off a shift or a day to stop this section booking it.</Text>
                  <Button variant="secondary" label="Reset to all on" loading={patch.isPending} onPress={() => patch.mutate({ shiftSchedule: {} }, { onSuccess: () => show("Every shift is allowed again."), onError: (e) => show(errorText(e), "danger") })} />
                  {shifts.isLoading ? <Skeleton /> : null}
                  {fleetShifts.length === 0 && !shifts.isLoading ? <Card><EmptyState icon={<BookOpen size={22} color={colors.mutedForeground} />} title="No shifts set up" description="Create shifts in Shifts to control booking here." /></Card> : null}
                  {fleetShifts.map((sh) => {
                    const rule = cls.shiftSchedule?.[sh.id] || { enabled: true, days: {} };
                    const on = rule.enabled !== false;
                    const days = sh.shiftType === "EVENING" ? ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"] : ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
                    return (
                      <Card key={sh.id}>
                        <ToggleRow label={sh.name} description={`${formatTime(sh.startTime)} to ${formatTime(sh.endTime)} · booking closes ${sh.bookingCutoffMins} min before`} value={on} onChange={() => toggleShift(sh.id)} disabled={patch.isPending} />
                        {on ? (
                          <>
                            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Days for this section</Text>
                            <DayToggles label={`${sh.name} days`} days={days} value={(d) => rule.days?.[d.toLowerCase()] !== false} onToggle={(d) => toggleShift(sh.id, d.toLowerCase())} />
                          </>
                        ) : null}
                      </Card>
                    );
                  })}
                </>
              ) : null}
              {tab === "STUDENTS" ? (
                <QueryState query={students}>
                  {(list) =>
                    list.length === 0 ? (
                      <Card>
                        <EmptyState icon={<BookOpen size={22} color={colors.mutedForeground} />} title="No students yet" description="Students join a class in onboarding, or you move them in Students and passes." />
                      </Card>
                    ) : (
                      <Card>
                        {list.map((st) => (
                          <View key={st.id} style={{ paddingVertical: 6 }}>
                            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{st.full_name}</Text>
                            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{[st.email, st.phone].filter(Boolean).join(" · ")}</Text>
                          </View>
                        ))}
                      </Card>
                    )
                  }
                </QueryState>
              ) : null}
              <FormSheet
                open={addOpen}
                title={`Add a teacher to ${cls.name}`}
                onClose={() => setAddOpen(false)}
                primaryLabel="Add teacher"
                primaryDisabled={!teacherId}
                primaryLoading={addTeacher.isPending}
                onPrimary={() =>
                  addTeacher.mutate(
                    { teacherId, isPrimary: primary },
                    {
                      onSuccess: () => {
                        setAddOpen(false);
                        show("Teacher added to the class.");
                      },
                      onError: (e) => show(errorText(e, "Could not add the teacher."), "danger"),
                    }
                  )
                }
              >
                <OptionPicker
                  label="Teacher"
                  value={teacherId}
                  onChange={setTeacherId}
                  searchable
                  emptyText="Every teacher is already in this class."
                  options={(teachers.data || []).filter((t) => !(cls.assignedTeachers || []).some((a) => a.id === t.id)).map((t) => ({ value: t.id, label: t.full_name || t.fullName || "Name not set", hint: t.email }))}
                />
                <ToggleRow label="Primary advisor" value={primary} onChange={setPrimary} />
              </FormSheet>
            </>
          )
        }
      </QueryState>
      <ClassFormSheet form={form} setForm={setForm} teachers={teachers.data || []} onDone={(m) => show(m)} />
    </Screen>
  );
}
