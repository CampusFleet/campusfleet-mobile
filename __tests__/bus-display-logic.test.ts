/// <reference types="jest" />
/// <reference types="node" />
/**
 * Door display screens: words and rules (src/features/developer/bus-display/logic.ts, same as the website's
 * display-status.ts and wiring-layout.ts) and the JitPack config plugin (plugins/withJitpack.js).
 */
import type { BusDisplayInfo } from "@/core/bus-display/api-types";
import { SETUP_ERROR_TEXT, setupError } from "@/core/bus-display/setup-flow";
import { WIRING } from "@/core/bus-display/wiring";
import {
  NO_BOARD_TEXT,
  OPEN_FAILED_TEXT,
  PERMISSION_DENIED_TEXT,
  UNPLUGGED_TEXT,
  boardLabel,
  checkOutcome,
  checkedLine,
  clockOffText,
  displayBadge,
  displayTimeAgo,
  removeTitle,
  setUpLine,
  setupDoneTitle,
  setupFailureText,
  stepText,
  usbCheckedText,
  wireLabel,
  wiringLayout,
} from "@/features/developer/bus-display/logic";

const NOW = Date.parse("2027-01-30T10:00:00.000Z");
const DAY = 86_400_000;
const display = (over: Partial<BusDisplayInfo> = {}): BusDisplayInfo => ({
  id: "d1",
  status: "ACTIVE",
  keyVersion: 2,
  deviceId: "24:6F:28:AA:BB:CC",
  firmwareVersion: "1.0.0",
  setUpAt: "2027-01-03T06:00:00.000Z",
  setUpBy: "Ravi Kumar",
  lastCheckedAt: new Date(NOW - 3 * DAY).toISOString(),
  lastScanAt: null,
  clockOffsetMs: -420,
  ...over,
});

describe("list badge", () => {
  it("Not set up / Finishing setup / Ready / Check the clock", () => {
    expect(displayBadge(null, NOW, 30)).toEqual({ label: "Not set up", tone: "neutral" });
    expect(displayBadge(display({ status: "PENDING" }), NOW, 30)).toEqual({ label: "Finishing setup", tone: "amber" });
    expect(displayBadge(display(), NOW, 30)).toEqual({ label: "Ready", tone: "green" });
    expect(displayBadge(display({ lastCheckedAt: new Date(NOW - 31 * DAY).toISOString() }), NOW, 30)).toEqual({ label: "Check the clock", tone: "amber" });
  });
  it("uses the setup time when the display was never checked, and the server's day limit", () => {
    expect(displayBadge(display({ lastCheckedAt: null, setUpAt: new Date(NOW - 40 * DAY).toISOString() }), NOW, 30).label).toBe("Check the clock");
    expect(displayBadge(display({ lastCheckedAt: null, setUpAt: new Date(NOW - 40 * DAY).toISOString() }), NOW, 60).label).toBe("Ready");
    expect(displayBadge(display({ lastCheckedAt: null, setUpAt: null }), NOW, 30).label).toBe("Ready");
  });
});

describe("meta lines", () => {
  it("setup line with date, name and key version", () => {
    expect(setUpLine(display())).toBe("Set up 3 Jan 2027 by Ravi Kumar · key v2");
    expect(setUpLine(display({ status: "PENDING" }))).toBe("Setup started by Ravi Kumar · key v2");
    expect(setUpLine(display({ setUpBy: null }))).toBe("Set up 3 Jan 2027 · key v2");
  });
  it("last check with time ago and the clock offset either way", () => {
    expect(checkedLine(display(), NOW)).toBe("Last checked 3 days ago · clock 0.4 s off");
    expect(checkedLine(display({ lastCheckedAt: null }), NOW)).toBe("Not checked yet");
    expect(clockOffText(380)).toBe("0.4 s off");
    expect(clockOffText(-1250)).toBe("1.3 s off");
    expect(clockOffText(0)).toBe("0.0 s off");
  });
  it("time ago", () => {
    expect(displayTimeAgo(new Date(NOW - 20_000).toISOString(), NOW)).toBe("just now");
    expect(displayTimeAgo(new Date(NOW - 5 * 60_000).toISOString(), NOW)).toBe("5 min ago");
    expect(displayTimeAgo(new Date(NOW - 3 * 3_600_000).toISOString(), NOW)).toBe("3 h ago");
    expect(displayTimeAgo(new Date(NOW - 30 * 3_600_000).toISOString(), NOW)).toBe("yesterday");
    expect(displayTimeAgo(new Date(NOW - 12 * DAY).toISOString(), NOW)).toBe("12 days ago");
    expect(displayTimeAgo(new Date(NOW - 95 * DAY).toISOString(), NOW)).toBe("3 months ago");
    expect(displayTimeAgo("not a date", NOW)).toBeNull();
  });
  it("remove confirmation title", () => {
    expect(removeTitle(44)).toBe("Remove Bus 44's door display?");
  });
});

describe("check results", () => {
  it("success, success from another bus's display, and the server's refusal", () => {
    const ok = { success: true as const, busNumber: 44, clockOffsetMs: 410, display: display() };
    expect(checkOutcome(ok, 44)).toEqual({ ok: true, text: "Display works · clock 0.4 s off", note: undefined });
    expect(checkOutcome({ ...ok, busNumber: 37 }, 44).note).toBe("This code is from Bus 37's display.");
    expect(checkOutcome({ success: false, code: "WRONG_KEY", message: "This screen does not have Bus 44's current key. Set it up again." }, 44)).toEqual({
      ok: false,
      text: "This screen does not have Bus 44's current key. Set it up again.",
    });
    expect(usbCheckedText(-300)).toBe("Code checked over USB · clock 0.3 s off");
  });
});

describe("setup words", () => {
  it("step and progress text", () => {
    expect(stepText("connect", null)).toBe("Connecting to the board…");
    expect(stepText("firmware", 43.4)).toBe("Installing the firmware… 43%");
    expect(stepText("firmware", null)).toBe("Installing the firmware…");
    expect(stepText("key", 10)).toBe("Sending the bus key…");
    expect(setupDoneTitle(44)).toBe("Bus 44's key is on the display. Nobody can read it, not even this app.");
  });
  it("failure text: setup errors as they are, USB module errors in plain words", () => {
    expect(setupFailureText(setupError("CLOCK_MISSING", SETUP_ERROR_TEXT.CLOCK_MISSING))).toBe(SETUP_ERROR_TEXT.CLOCK_MISSING);
    expect(setupFailureText(setupError("SERVER", "Door displays are not configured on the server yet."))).toBe("Door displays are not configured on the server yet.");
    expect(setupFailureText({ code: "CLOSED", message: "x" })).toBe(UNPLUGGED_TEXT);
    expect(setupFailureText({ code: "NOT_FOUND" })).toBe(UNPLUGGED_TEXT);
    expect(setupFailureText({ code: "NO_PERMISSION" })).toBe(PERMISSION_DENIED_TEXT);
    expect(setupFailureText({ code: "OPEN_FAILED" })).toBe(OPEN_FAILED_TEXT);
    expect(setupFailureText(new Error("weird"))).toBe(SETUP_ERROR_TEXT.NO_ANSWER);
    expect(NO_BOARD_TEXT).toBe(
      "No board found. Check that the cable carries data and the board's power light is on. On some phones you must turn on OTG in Settings first."
    );
  });
  it("board names for the chooser", () => {
    expect(boardLabel({ vendorId: 0x10c4, productId: 0xea60, name: "CP2102 USB to UART Bridge Controller" })).toBe("CP210x · CP2102 USB to UART Bridge Controller");
    expect(boardLabel({ vendorId: 0x1a86, productId: 0x55d4, name: "" })).toBe("CH9102");
  });
});

describe("wiring diagram layout", () => {
  it("one wire per pin map entry, each board pin once, straight labels", () => {
    const clock = WIRING.find((p) => p.id === "clock")!;
    const layout = wiringLayout(clock);
    expect(layout.wires.map((w) => wireLabel(w.wire))).toEqual(["VCC → 3V3", "GND → GND", "SDA → GPIO 21", "SCL → GPIO 22"]);
    expect(layout.board.pins.map((p) => p.label)).toEqual(["3V3", "GND", "GPIO 21", "GPIO 22"]);
    for (const w of layout.wires) {
      expect(w.d.startsWith(`M ${w.from.x} ${w.from.y} C`)).toBe(true);
      expect(w.length).toBeGreaterThanOrEqual(w.to.x - w.from.x);
    }
    const screen = wiringLayout(WIRING.find((p) => p.id === "screen")!);
    expect(screen.wires).toHaveLength(8);
    expect(screen.board.pins.filter((p) => p.label === "3V3")).toHaveLength(1); // VCC and LED share the 3V3 pin
  });
});

describe("JitPack config plugin", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { addJitpack } = require("../plugins/withJitpack");
  const template = `allprojects {\n  repositories {\n    google()\n    mavenCentral()\n  }\n}\napply plugin: "expo-root-project"\n`;
  it("adds JitPack after the other repositories, once", () => {
    const once = addJitpack(template);
    expect(once).toContain("    mavenCentral()\n    // CampusFleet: JitPack for usb-serial-for-android (plugins/withJitpack.js)\n    maven { url 'https://www.jitpack.io' }\n  }\n}");
    expect(addJitpack(once)).toBe(once);
  });
  it("leaves a build file that already lists JitPack alone (Expo's template does)", () => {
    const withIt = template.replace("mavenCentral()", "mavenCentral()\n    maven { url 'https://www.jitpack.io' }");
    expect(addJitpack(withIt)).toBe(withIt);
  });
});
