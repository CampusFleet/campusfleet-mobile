/** Payroll labels (pure; unit-tested). Copy from platform components/transport-admin/salary/shared.tsx. */
import type { PayrollStaff } from "../schemas";

const ROLE_LABELS: Record<string, string> = {
  driver: "Driver",
  conductor: "Conductor",
  transport_manager: "Transport manager",
  transport_admin: "Transport admin",
};
export function payRoleLabel(role?: string | null): string {
  if (!role) return "Not set";
  const key = role.toLowerCase();
  if (ROLE_LABELS[key]) return ROLE_LABELS[key];
  const s = key.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const FREQ: Record<string, string> = { MONTHLY: "Monthly", WEEKLY: "Weekly", DAILY: "Daily" };
export const freqLabel = (f?: string | null) => (f ? FREQ[f] ?? f : "Not set");

/** Masked payout destination, or what is missing. */
export function payoutDestination(s: Pick<PayrollStaff, "payoutMethod" | "upiIdMasked" | "bankAccountMasked" | "bankName" | "bankIfsc">, withIfsc = false): string {
  if (s.payoutMethod === "UPI") return s.upiIdMasked || "UPI ID not set";
  if (!s.bankAccountMasked && !s.bankName) return "Bank account not set";
  const ifsc = withIfsc && s.bankIfsc ? ` (IFSC ${s.bankIfsc})` : "";
  return `${s.bankName || "Bank not set"}${ifsc}: ${s.bankAccountMasked || "account not set"}`;
}
