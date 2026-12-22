import type { ValidationLocks } from "./types";

export function formatSavedAgo(iso: string | null, nowMs = Date.now()): string | null {
  if (!iso) return null;
  const savedMs = Date.parse(iso);
  if (!Number.isFinite(savedMs)) return null;
  const diffSec = Math.max(0, Math.round((nowMs - savedMs) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(savedMs).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function formatSavedTime(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

/** Human-readable boarding options strictly derived from transport_settings.validation_locks. */
export function describeBoardingMethods(locks: ValidationLocks | null | undefined): string[] {
  if (!locks) return [];
  const methods: string[] = [];
  if (locks.faceId) methods.push("Face check-in at the bus camera");
  if (locks.rfid) methods.push("Tap your RFID card");
  if (locks.staticQr) methods.push("Scan the bus QR code");
  return methods;
}

export function isCrewOrManageRole(role?: string | null): boolean {
  return (
    role === "driver" ||
    role === "conductor" ||
    role === "transport_manager" ||
    role === "transport_admin" ||
    role === "admin"
  );
}

export function isTeacherRole(role?: string | null): boolean {
  return role === "teacher" || role === "faculty";
}

export function canMarkAttendanceRole(role?: string | null): boolean {
  return (
    role === "conductor" ||
    role === "transport_manager" ||
    role === "transport_admin" ||
    role === "admin"
  );
}

export function makeClientEventId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `mob_${Date.now().toString(36)}_${rand}`;
}
