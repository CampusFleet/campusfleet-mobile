/**
 * What the CampusFleet bot says on a bus call (pure; tests in __tests__/bus-call.test.ts).
 * Speech runs on the phone (expo-speech), so there is no voice service or audio file per bus.
 * Hindi when the phone's language is Hindi, else Indian English. Never mentions trip ids.
 */
export type CallKind = "ROLL_CALL" | "BUS_STOP";

export interface CallInfo {
  kind: CallKind;
  busNumber?: string | null;
  callerName?: string | null;
  stopName?: string | null;
  minutes?: number | null;
  departs?: string | null;
  reminder?: boolean;
}

export type CallLanguage = "en-IN" | "hi-IN";

export function callLanguage(locale?: string | null): CallLanguage {
  return String(locale || "").toLowerCase().startsWith("hi") ? "hi-IN" : "en-IN";
}

export function deviceLocale(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || "en-IN";
  } catch {
    return "en-IN";
  }
}

/** Who is calling, for the call screen header. */
export function callerLine(c: CallInfo): string {
  if (c.kind === "BUS_STOP") return c.busNumber ? `Bus ${c.busNumber}` : "Your bus";
  const who = c.callerName ? `${c.callerName} (conductor)` : "Conductor";
  return c.busNumber ? `${who} · Bus ${c.busNumber}` : who;
}

export function botScript(c: CallInfo, lang: CallLanguage): string {
  const bus = c.busNumber ? c.busNumber : null;
  const mins = c.minutes != null && Number.isFinite(c.minutes) ? Math.max(1, Math.round(c.minutes)) : null;
  if (lang === "hi-IN") {
    if (c.kind === "BUS_STOP") {
      const where = c.stopName ? `${c.stopName} स्टॉप` : "आपके स्टॉप";
      const when = mins ? `लगभग ${mins} मिनट में` : "जल्द ही";
      return `नमस्ते, यह कैंपस फ्लीट है। ${bus ? `बस नंबर ${bus}` : "आपकी बस"} ${when} ${where} पर पहुँचेगी। कृपया स्टॉप पर पहुँच जाइए।`;
    }
    const who = c.callerName ? `कंडक्टर ${c.callerName}` : "आपकी बस के कंडक्टर";
    return `नमस्ते, यह कैंपस फ्लीट है। ${who} आपको बुला रहे हैं। ${bus ? `बस नंबर ${bus}` : "आपकी बस"} में बोर्डिंग चल रही है${c.departs ? `, बस ${c.departs} पर निकलेगी` : ""}। क्या आप आ रहे हैं? नीचे जवाब दीजिए।`;
  }
  if (c.kind === "BUS_STOP") {
    const where = c.stopName ? `${c.stopName} stop` : "your stop";
    const when = mins ? `in about ${mins} minute${mins === 1 ? "" : "s"}` : "soon";
    return `Hello, this is CampusFleet. ${bus ? `Bus number ${bus}` : "Your bus"} will reach ${where} ${when}. Please be at the stop.`;
  }
  const who = c.callerName ? `Conductor ${c.callerName}` : "The conductor of your bus";
  return `Hello, this is CampusFleet. ${who} is calling you. ${bus ? `Bus number ${bus}` : "Your bus"} is boarding now${c.departs ? ` and leaves at ${c.departs}` : ""}. ${c.reminder ? "We still need your answer. " : ""}Are you coming? Please answer below.`;
}

/** Push data → call info (values arrive as strings). */
export function callInfoFromData(kind: CallKind, data: Record<string, unknown>): CallInfo {
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : null);
  const minutes = Number(data.minutes);
  return {
    kind,
    busNumber: str(data.busNumber),
    callerName: str(data.callerName),
    stopName: str(data.stopName),
    minutes: Number.isFinite(minutes) ? minutes : null,
    departs: str(data.departs),
    reminder: data.reminder === "1" || data.reminder === true,
  };
}

export const formatCallTimer = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
