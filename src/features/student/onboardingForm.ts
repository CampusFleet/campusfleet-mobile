/**
 * Onboarding form state and checks (pure; web: components/portal/onboarding/form.ts). No placeholder values:
 * old sample data ("+91 0000000000", "Campus Desk") is never put in a field.
 */
import type { Academic } from "./schemas";

export interface OnboardingForm {
  fullName: string;
  phone: string;
  studentIdCode: string;
  campusId: string;
  courseId: string;
  branchId: string;
  specializationId: string;
  semester: string;
  classId: string;
  emergencyName: string;
  emergencyPhone: string;
  home: { latitude: number; longitude: number; address: string } | null;
  stopId: string;
}

export const EMPTY_FORM: OnboardingForm = {
  fullName: "",
  phone: "",
  studentIdCode: "",
  campusId: "",
  courseId: "",
  branchId: "",
  specializationId: "",
  semester: "",
  classId: "",
  emergencyName: "",
  emergencyPhone: "",
  home: null,
  stopId: "",
};

const PHONE = /^\+?[0-9][0-9\s-]{8,14}$/;

export function isFakePhone(v: string | null | undefined): boolean {
  const digits = String(v || "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
  return digits.length > 0 && /^0+$/.test(digits);
}

export function phoneError(v: string): string | null {
  if (!v.trim()) return "Required";
  if (isFakePhone(v)) return "Enter a real phone number";
  return PHONE.test(v.trim()) ? null : "Enter a valid phone number";
}

const FAKE_TEXT = /^(not set|n\/?a|none|null|undefined|campus desk|parent \/ guardian|parent|guardian|student|user|test|-+|0+)$/i;

export function realText(v: string | null | undefined): string {
  const t = String(v ?? "").trim();
  return !t || FAKE_TEXT.test(t) ? "" : t;
}

export function realPhone(v: string | null | undefined): string {
  const t = realText(v);
  return t && !isFakePhone(t) ? t : "";
}

export function semesterOf(c: { semester_num: number | null; semester: string | null }): number | null {
  if (c.semester_num) return c.semester_num;
  const n = parseInt(String(c.semester || "").replace(/\D/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th";
  return `${n}${s}`;
}

/** Student id code from a college email when it carries one ("2301234567@..."). */
export function emailStudentId(email?: string | null): string {
  const local = (email || "").split("@")[0] || "";
  const m = local.match(/\b\d{7,10}\b/) || local.match(/([a-zA-Z]{1,4}-\d{6,10})/i);
  return m ? m[0].toUpperCase() : "";
}

/** Sections offered for the chosen specialization, semester and campus (only real class rows). */
export function sectionsFor(academic: Academic, f: Pick<OnboardingForm, "specializationId" | "semester" | "campusId">) {
  return academic.classes
    .filter(
      (c) =>
        c.specialization_id === f.specializationId &&
        String(semesterOf(c)) === f.semester &&
        c.is_active !== false &&
        (!f.campusId || !c.campus_id || c.campus_id === f.campusId)
    )
    .sort((a, b) => String(a.section).localeCompare(String(b.section)));
}

/** Problems that block saving, by section. Empty arrays mean the section is complete. */
export function formProblems(f: OnboardingForm) {
  const details: string[] = [];
  if (f.fullName.trim().length < 2) details.push("full name");
  if (phoneError(f.phone)) details.push("phone");
  if (!f.campusId) details.push("campus");
  if (!f.courseId) details.push("course");
  if (!f.branchId) details.push("branch");
  if (!f.specializationId) details.push("specialization");
  if (!f.semester) details.push("semester");
  if (!f.classId) details.push("section");
  if (f.emergencyName.trim().length < 2) details.push("emergency contact name");
  if (phoneError(f.emergencyPhone)) details.push("emergency contact phone");
  const home: string[] = [];
  if (!f.home) home.push("home location");
  else if (f.home.address.trim().length < 3) home.push("home address");
  if (!f.stopId) home.push("pickup stop");
  return { details, home };
}
