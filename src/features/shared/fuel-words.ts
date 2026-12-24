/**
 * Fuel level words shared by the transport admin Fuel screen and the manager bus page (pure). Same texts as the
 * website (platform src/lib/fuel/labels.ts): no reading → "No fuel sensor fitted", never a made-up number.
 */
export const NO_SENSOR_TEXT = "No fuel sensor fitted";
export const kmText = (v: number | null | undefined) => (v != null && Number.isFinite(v) ? `${Math.round(v).toLocaleString("en-IN")} km` : "Not known");
/** "Fuel: 104.4 L · odometer 161,446 km" or "Fuel: No fuel sensor fitted". */
export function fuelLine(fuel: { fuelL: number | null; odometerKm: number | null } | null | undefined): string {
  const level = fuel?.fuelL != null ? `${fuel.fuelL.toFixed(1)} L` : NO_SENSOR_TEXT;
  return `Fuel: ${level}${fuel?.odometerKm != null ? ` · odometer ${kmText(fuel.odometerKm)}` : ""}`;
}
