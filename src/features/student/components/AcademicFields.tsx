/**
 * Class picker cascade (course → branch → specialization → semester → section) over real class rows
 * (GET /api/academic/cascade). A section is only offered when a class exists for that specialization, semester
 * and campus. Shared by onboarding and the student profile in Account.
 */
import { useEffect, useMemo } from "react";
import { Field } from "@/components/ui";
import { PickerField } from "@/features/shared/ui";
import { ordinal, sectionsFor } from "../onboardingForm";
import type { Academic } from "../schemas";

export interface AcademicValue {
  campusId: string;
  courseId: string;
  branchId: string;
  specializationId: string;
  semester: string;
  classId: string;
}

export function AcademicFields({
  academic,
  value,
  onChange,
  showErrors,
}: {
  academic: Academic;
  value: AcademicValue;
  onChange: (patch: Partial<AcademicValue>) => void;
  showErrors: boolean;
}) {
  const branches = useMemo(() => academic.branches.filter((b) => b.course_id === value.courseId), [academic.branches, value.courseId]);
  const specs = useMemo(() => academic.specializations.filter((s) => s.branch_id === value.branchId), [academic.specializations, value.branchId]);
  const course = academic.courses.find((c) => c.id === value.courseId);
  const semesters = Array.from({ length: course?.total_semesters || 8 }, (_, i) => i + 1);
  const sections = useMemo(() => sectionsFor(academic, value), [academic, value]);

  // The specialization is only pre-filled when the branch has exactly one; the student still sees it.
  useEffect(() => {
    if (value.branchId && !value.specializationId && specs.length === 1) onChange({ specializationId: specs[0].id });
  }, [value.branchId, value.specializationId, specs, onChange]);
  // Drop a class that no longer matches the cascade (e.g. after changing campus).
  useEffect(() => {
    if (value.classId && academic.classes.length > 0 && !sections.some((c) => c.id === value.classId)) onChange({ classId: "" });
  }, [value.classId, sections, academic.classes.length, onChange]);

  const err = (bad: boolean) => (showErrors && bad ? "Required" : null);
  return (
    <>
      <Field label="Course" error={err(!value.courseId)}>
        <PickerField
          title="Course"
          placeholder="Choose course"
          value={value.courseId}
          onChange={(v) => onChange({ courseId: v, branchId: "", specializationId: "", semester: "", classId: "" })}
          options={academic.courses.map((c) => ({ value: c.id, label: c.short_name ? `${c.short_name} (${c.name})` : c.name }))}
        />
      </Field>
      <Field label="Branch" error={err(!value.branchId)}>
        <PickerField
          title="Branch"
          placeholder={value.courseId ? "Choose branch" : "Choose a course first"}
          disabled={!value.courseId}
          value={value.branchId}
          onChange={(v) => onChange({ branchId: v, specializationId: "", semester: "", classId: "" })}
          options={branches.map((b) => ({ value: b.id, label: b.code ? `${b.code} (${b.name})` : b.name }))}
        />
      </Field>
      <Field
        label="Specialization"
        error={err(!value.specializationId)}
        hint={value.branchId && specs.length === 0 ? "No specializations are set up for this branch yet. Ask your department." : undefined}
      >
        <PickerField
          title="Specialization"
          placeholder={value.branchId ? "Choose specialization" : "Choose a branch first"}
          disabled={!value.branchId || specs.length === 0}
          value={value.specializationId}
          onChange={(v) => onChange({ specializationId: v, semester: "", classId: "" })}
          options={specs.map((s) => ({ value: s.id, label: s.short_label ? `${s.short_label} (${s.name})` : s.name }))}
        />
      </Field>
      <Field label="Semester" error={err(!value.semester)}>
        <PickerField
          title="Semester"
          placeholder={value.specializationId ? "Choose semester" : "Choose a specialization first"}
          disabled={!value.specializationId}
          value={value.semester}
          onChange={(v) => onChange({ semester: v, classId: "" })}
          options={semesters.map((n) => ({ value: String(n), label: `${ordinal(n)} semester` }))}
        />
      </Field>
      <Field
        label="Section"
        error={err(!value.classId)}
        hint={value.specializationId && value.semester && sections.length === 0 ? "No sections are set up for this semester yet. Ask your department." : undefined}
      >
        <PickerField
          title="Section"
          placeholder="Choose section"
          disabled={sections.length === 0}
          value={value.classId}
          onChange={(v) => onChange({ classId: v })}
          options={sections.map((c) => ({ value: c.id, label: c.section_name || `Section ${c.section}` }))}
        />
      </Field>
    </>
  );
}
