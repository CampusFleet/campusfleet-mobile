/** Maintenance register export (pure; unit-tested). */
import type { MaintenanceRequest } from "../schemas";

/** CSV of the filtered register (same columns as the web's Excel export). */
export function maintenanceCsv(rows: MaintenanceRequest[]): string {
  const head = ["S.No", "Date", "Vehicle No.", "Item / Spare Part", "Qty", "Rate (₹)", "Total Amount (₹)", "Status", "Defect Description", "Reported By", "Work Done", "Payment Txn", "Remarks"];
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = rows.map((r) =>
    [r.serialNo, r.date, r.vehicleNo, r.item, r.quantity, r.rate, r.amount, r.status, r.defectDescription, r.requestedByName, r.workDoneDescription, r.paymentTransactionId || "N/A", r.remarks]
      .map(cell)
      .join(",")
  );
  return [head.map(cell).join(","), ...lines].join("\n");
}
