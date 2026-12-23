/** Pure helpers of the developer inbox (no React Native imports, unit-tested). */
import { ROLE_LABELS, isAppRole } from "@/core/roles";
import type { ErrorDetail, ErrorEvent } from "./schemas";

export const roleName = (r: string) => (isAppRole(r) ? ROLE_LABELS[r] : r === "signed out" ? "Signed out" : r);

/** Date and time in India time, like the web inbox. */
export const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" }) : "Not known";
};

/** Bug report text, same lines as the web's "Copy". */
export function reportText(group: ErrorDetail["group"], ev: ErrorEvent): string {
  return [
    `${group.message}`,
    `${ev.method || ""} ${ev.path || ""}${ev.query ? `?${ev.query}` : ""}  status ${ev.status ?? "not known"}`,
    `role ${ev.role || "signed out"} · request ${ev.requestId || "not known"} · ${ev.deployment || ""} ${ev.region || ""}`,
    `when ${when(ev.createdAt)} · ${ev.userAgent || ""}`,
    "",
    ev.stack || "(no stack)",
    "",
    ...(ev.logs || []),
    ...(ev.extra && "body" in ev.extra ? ["", "body:", JSON.stringify(ev.extra.body, null, 2)] : []),
  ].join("\n");
}
