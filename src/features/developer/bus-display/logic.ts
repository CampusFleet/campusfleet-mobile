/**
 * Door display screens: words and pure rules (no React Native imports, unit-tested). Same copy and rules as the
 * website's components/engineer/bus-displays/display-status.ts and wiring-layout.ts.
 */
import type { BusDisplayInfo, CheckResponse } from "@/core/bus-display/api-types";
import { SETUP_ERROR_TEXT, SETUP_STEP_LABEL, type SetupErrorCode, type SetupStep } from "@/core/bus-display/setup-flow";
import { usbChipName } from "@/core/bus-display/serial";
import type { Wire, WireColor, WiringPart } from "@/core/bus-display/wiring";

export const busLabel = (busNumber: number | string) => `Bus ${busNumber}`;

// ─── List ──────────────────────────────────────────────────────────────────

export type DisplayBadgeLabel = "Not set up" | "Ready" | "Check the clock" | "Finishing setup";
export interface DisplayBadge {
  label: DisplayBadgeLabel;
  tone: "neutral" | "green" | "amber";
}

const DAY_MS = 86_400_000;

/** No clock check (or setup) for `checkAfterDays`: the display's clock should be checked. */
export function needsClockCheck(d: Pick<BusDisplayInfo, "lastCheckedAt" | "setUpAt">, nowMs: number, checkAfterDays: number): boolean {
  const ref = d.lastCheckedAt ?? d.setUpAt;
  if (!ref) return false;
  const t = Date.parse(ref);
  return Number.isFinite(t) && nowMs - t > checkAfterDays * DAY_MS;
}

/** No display → "Not set up"; setup not confirmed yet → "Finishing setup"; no clock check for a while → "Check the clock". */
export function displayBadge(display: BusDisplayInfo | null, nowMs: number, checkAfterDays: number): DisplayBadge {
  if (!display) return { label: "Not set up", tone: "neutral" };
  if (display.status === "PENDING") return { label: "Finishing setup", tone: "amber" };
  if (needsClockCheck(display, nowMs, checkAfterDays)) return { label: "Check the clock", tone: "amber" };
  return { label: "Ready", tone: "green" };
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "12 days ago", "3 months ago"; null when missing or invalid. */
export function displayTimeAgo(iso: string | null | undefined, nowMs: number): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const s = Math.max(0, Math.round((nowMs - t) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.floor((nowMs - t) / DAY_MS);
  if (days <= 1) return "yesterday";
  if (days < 60) return `${days} days ago`;
  return `${Math.round(days / 30)} months ago`;
}

/** "0.4 s off": how far the display's clock is from the server's, either way, to a tenth of a second. */
export function clockOffText(offsetMs: number): string {
  return `${(Math.round(Math.abs(offsetMs) / 100) / 10).toFixed(1)} s off`;
}

/** "3 Jan 2027" (India time); null when missing or invalid. */
export function formatDay(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Date(t).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
}

/** "Set up 3 Jan 2027 by Ravi Kumar · key v2" (a setup still running: "Setup started by Ravi Kumar · key v2"). */
export function setUpLine(d: BusDisplayInfo): string {
  const by = d.setUpBy ? ` by ${d.setUpBy}` : "";
  const day = formatDay(d.setUpAt);
  const head = d.status === "PENDING" || !day ? `Setup started${by}` : `Set up ${day}${by}`;
  return `${head} · key v${d.keyVersion}`;
}

/** "Last checked 3 days ago · clock 0.4 s off", or "Not checked yet". */
export function checkedLine(d: BusDisplayInfo, nowMs: number): string {
  const ago = displayTimeAgo(d.lastCheckedAt, nowMs);
  return ago ? `Last checked ${ago} · clock ${clockOffText(d.clockOffsetMs)}` : "Not checked yet";
}

export const FIRMWARE_MISSING_TEXT = "The display firmware is not published yet. Boards that already run it can still be set up.";
export const TRANSIT_LINK_TEXT = "Choose which buses use the door display in Transit settings.";
export const removeTitle = (busNumber: number | string) => `Remove ${busLabel(busNumber)}'s door display?`;
export const REMOVE_BODY = "Its codes stop working at once. Students use the other boarding checks until you set up a display again.";
export const removedText = (busNumber: number | string) => `${busLabel(busNumber)}'s door display was removed.`;

// ─── Checks ────────────────────────────────────────────────────────────────

export interface CheckOutcome {
  ok: boolean;
  text: string;
  /** Set when the code came from another bus's display than the one being checked. */
  note?: string;
}

/** Result of a check from the list or the camera: "Display works · clock 0.4 s off", else the server's message. */
export function checkOutcome(r: CheckResponse, expectedBusNumber: number): CheckOutcome {
  if (!r.success) return { ok: false, text: r.message || SETUP_ERROR_TEXT.CHECK_FAILED };
  const note = r.busNumber !== expectedBusNumber ? `This code is from ${busLabel(r.busNumber)}'s display.` : undefined;
  return { ok: true, text: `Display works · clock ${clockOffText(r.clockOffsetMs)}`, note };
}

/** The setup's own check over USB: "Code checked over USB · clock 0.3 s off". */
export const usbCheckedText = (clockOffsetMs: number) => `Code checked over USB · clock ${clockOffText(clockOffsetMs)}`;
export const CHECKING_TEXT = `${SETUP_STEP_LABEL.check}…`;
export const SCAN_HINT = "Hold the camera 20–40 cm from the door screen.";
export const CAMERA_PERMISSION_TEXT = "Allow the camera to scan the door screen.";

// ─── Setup ─────────────────────────────────────────────────────────────────

export const WIZARD_STEPS = ["Wire the board", "Connect", "Install and send the key", "Check the screen"] as const;
export const UNPLUG_TEXT = "Unplug the USB cable while you wire.";
export const CONNECT_TEXT = "Connect the ESP32 to this phone with a USB OTG adapter and a data cable.";
export const NO_BOARD_TEXT =
  "No board found. Check that the cable carries data and the board's power light is on. On some phones you must turn on OTG in Settings first.";
export const CHOOSE_BOARD_TEXT = "More than one USB board is plugged in. Choose the ESP32.";
export const PERMISSION_DENIED_TEXT = "CampusFleet was not allowed to use the board. Tap Connect and choose Allow.";
export const UNPLUGGED_TEXT = "The board was unplugged. Plug it in again, then tap Connect.";
export const OPEN_FAILED_TEXT = "Could not open the board's USB port. Unplug the board, plug it in again, then tap Connect.";
export const IPHONE_TEXT = "iPhones can't connect to ESP32 boards. Use an Android phone, or Chrome or Edge on a computer.";
export const NO_USB_MODULE_TEXT = "This version of the app can't connect to ESP32 boards. Update the CampusFleet Staff app, or use Chrome or Edge on a computer.";
export const KEEP_PLUGGED_TEXT = "Keep the board plugged in until this finishes.";
export const WAIT_FOR_SETUP_TEXT = "Wait until the setup finishes. Keep the board plugged in.";
export const setupDoneTitle = (busNumber: number | string) => `${busLabel(busNumber)}'s key is on the display. Nobody can read it, not even this app.`;
export const REPLACED_TEXT = "This replaced the old display; its codes no longer work.";
export const checkScreenText = (busNumber: number | string) => `The screen should show ${busLabel(busNumber)} and a QR code that changes every 2 seconds.`;
export const readyText = (busNumber: number | string) => `${busLabel(busNumber)}'s door display is ready. Fit it at the door. It works without internet.`;

/** "Connecting to the board…", "Installing the firmware… 43%". */
export function stepText(step: SetupStep, percent: number | null): string {
  const label = `${SETUP_STEP_LABEL[step]}…`;
  return step === "firmware" && percent !== null ? `${label} ${Math.max(0, Math.min(100, Math.round(percent)))}%` : label;
}

/** "CP210x · CP2102 USB to UART Bridge Controller" for the board chooser. */
export function boardLabel(d: { vendorId: number; productId: number; name: string }): string {
  const chip = usbChipName(d.vendorId, d.productId);
  const name = d.name.trim();
  return name && name.toLowerCase() !== chip.toLowerCase() ? `${chip} · ${name}` : chip;
}

/**
 * Text for anything a setup or USB check throws: SetupError messages as they are, USB module errors in plain words.
 * Website: setupFailureText (Web Serial port errors there).
 */
export function setupFailureText(e: unknown): string {
  const err = (e && typeof e === "object" ? e : {}) as { code?: unknown; message?: unknown };
  const code = typeof err.code === "string" ? err.code : "";
  if (code in SETUP_ERROR_TEXT) return typeof err.message === "string" && err.message ? err.message : SETUP_ERROR_TEXT[code as SetupErrorCode];
  if (code === "CLOSED" || code === "NOT_FOUND") return UNPLUGGED_TEXT;
  if (code === "NO_PERMISSION") return PERMISSION_DENIED_TEXT;
  if (code === "OPEN_FAILED" || code === "UNSUPPORTED" || code === "INVALID_STATE") return OPEN_FAILED_TEXT;
  return SETUP_ERROR_TEXT.NO_ANSWER;
}

// ─── Wiring diagram ────────────────────────────────────────────────────────

/** Screen colours of the jumper wires: the physical wire colours, not theme tokens. */
export const WIRE_HEX: Record<WireColor, string> = {
  red: "#dc2626",
  black: "#18181b",
  blue: "#2563eb",
  yellow: "#eab308",
  green: "#16a34a",
  orange: "#ea580c",
  purple: "#9333ea",
  white: "#f4f4f5",
};

export const DIAGRAM = { width: 320, pad: 4, header: 40, row: 34, boxWidth: 116 } as const;

export interface PinSpot {
  label: string;
  x: number;
  y: number;
}
export interface WireSpot {
  index: number;
  wire: Wire;
  from: PinSpot;
  to: PinSpot;
  /** SVG path from the module pin to the board pin (one cubic curve). */
  d: string;
  /** Length of `d` in user units (for drawing the wire with a dash animation). */
  length: number;
}
export interface WiringBox {
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  pins: PinSpot[];
}
export interface WiringLayout {
  width: number;
  height: number;
  module: WiringBox;
  board: WiringBox;
  wires: WireSpot[];
}

/** "SDA → GPIO 21". */
export const wireLabel = (w: Pick<Wire, "modulePin" | "boardPin">) => `${w.modulePin} → ${w.boardPin}`;

/** Length of a cubic Bézier curve, measured along 48 straight pieces (plenty for these gentle curves). */
function cubicLength(p: number[]): number {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = p;
  let len = 0;
  let px = x0;
  let py = y0;
  for (let i = 1; i <= 48; i++) {
    const t = i / 48;
    const u = 1 - t;
    const x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
    const y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
    len += Math.hypot(x - px, y - py);
    px = x;
    py = y;
  }
  return len;
}

/**
 * Geometry of one wiring diagram: the module's pins on the left, the ESP32's pins on the right, one curved wire per
 * entry of WIRING. Board pins are listed once, in the order the wires first use them, so most wires run straight across.
 */
export function wiringLayout(part: WiringPart): WiringLayout {
  const { width, pad, header, row, boxWidth } = DIAGRAM;
  const boardLabels = Array.from(new Set(part.wires.map((w) => w.boardPin)));
  const rows = Math.max(part.wires.length, boardLabels.length);
  const boxHeight = header + rows * row + 8;
  // The shorter column is centred against the longer one.
  const rowY = (i: number, count: number) => pad + header + ((rows - count) * row) / 2 + row / 2 + i * row;
  const moduleX = pad;
  const boardX = width - pad - boxWidth;
  const modulePins = part.wires.map((w, i) => ({ label: w.modulePin, x: moduleX + boxWidth, y: rowY(i, part.wires.length) }));
  const boardPins = boardLabels.map((label, i) => ({ label, x: boardX, y: rowY(i, boardLabels.length) }));
  const bend = (boardX - (moduleX + boxWidth)) * 0.45;
  const wires = part.wires.map((wire, index) => {
    const from = modulePins[index];
    const to = boardPins[boardLabels.indexOf(wire.boardPin)];
    const pts = [from.x, from.y, from.x + bend, from.y, to.x - bend, to.y, to.x, to.y];
    const d = `M ${pts[0]} ${pts[1]} C ${pts[2]} ${pts[3]}, ${pts[4]} ${pts[5]}, ${pts[6]} ${pts[7]}`;
    return { index, wire, from, to, d, length: cubicLength(pts) };
  });
  return {
    width,
    height: boxHeight + pad * 2,
    module: { title: part.title, x: moduleX, y: pad, w: boxWidth, h: boxHeight, pins: modulePins },
    board: { title: "ESP32", x: boardX, y: pad, w: boxWidth, h: boxHeight, pins: boardPins },
    wires,
  };
}
