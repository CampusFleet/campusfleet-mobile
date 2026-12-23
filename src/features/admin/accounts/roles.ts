/** Role helpers for Accounts and roles (pure; unit-tested). Who may give which role lives in src/core/roles.ts. */
import { ROLE_LABELS, canChangeRole, type AppRole } from "@/core/roles";
import type { Tone } from "@/components/ui";

/** Super admins and developers see every campus; everyone else has one campus. */
export const isAllCampusRole = (role: string) => role === "super_admin" || role === "developer";

export const roleName = (role: string | null | undefined) => ROLE_LABELS[(role || "student") as AppRole] ?? "Student";

export function roleTone(role: string): Tone {
  if (role === "super_admin" || role === "admin") return "red";
  if (role === "transport_engineer" || role === "transport_manager" || role === "transport_admin") return "blue";
  if (role === "teacher") return "green";
  if (role === "driver" || role === "conductor") return "amber";
  return "neutral";
}

/** Why the actor may not change this person's role (the server's own wording from canChangeRole). */
export function firstRefusal(actor: { userId: string; role: string }, target: { userId: string; currentRole: string }, roles: string[]): string {
  for (const r of roles) {
    const res = canChangeRole(actor, target, r);
    if (!res.ok) return res.reason;
  }
  return "You cannot change the role of this person.";
}
