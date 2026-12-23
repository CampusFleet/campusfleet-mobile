/// <reference types="jest" />
import { botScript, callInfoFromData, callLanguage, callerLine, formatCallTimer } from "@/lib/bus-call";

describe("bus call bot", () => {
  it("speaks Hindi only on a Hindi phone", () => {
    expect(callLanguage("hi-IN")).toBe("hi-IN");
    expect(callLanguage("en-IN")).toBe("en-IN");
    expect(callLanguage(undefined)).toBe("en-IN");
  });
  it("reads push data safely", () => {
    const c = callInfoFromData("BUS_STOP", { busNumber: "4", stopName: "Sector 21", minutes: "5", tripId: "secret" });
    expect(c).toMatchObject({ kind: "BUS_STOP", busNumber: "4", stopName: "Sector 21", minutes: 5 });
    expect(JSON.stringify(c)).not.toContain("secret");
    expect(callInfoFromData("ROLL_CALL", { busNumber: 7 }).busNumber).toBeNull();
  });
  it("says the boarding call with the conductor and bus", () => {
    const c = { kind: "ROLL_CALL" as const, busNumber: "4", callerName: "Ramesh", departs: "8:10 AM" };
    expect(callerLine(c)).toBe("Ramesh (conductor) · Bus 4");
    const en = botScript(c, "en-IN");
    expect(en).toContain("Conductor Ramesh is calling you");
    expect(en).toContain("Bus number 4 is boarding now and leaves at 8:10 AM");
    expect(botScript(c, "hi-IN")).toContain("बस नंबर 4");
  });
  it("says the arrival reminder with minutes and stop", () => {
    const c = { kind: "BUS_STOP" as const, busNumber: "4", stopName: "Sector 21", minutes: 1 };
    expect(botScript(c, "en-IN")).toContain("will reach Sector 21 stop in about 1 minute.");
    expect(botScript({ kind: "BUS_STOP" }, "en-IN")).toContain("Your bus will reach your stop soon");
  });
  it("formats the call timer", () => {
    expect(formatCallTimer(0)).toBe("00:00");
    expect(formatCallTimer(75)).toBe("01:15");
  });
});
