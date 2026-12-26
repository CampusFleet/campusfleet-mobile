/**
 * "How it works" for the developer portal. Source: platform/src/lib/guides/developer.ts (version 2);
 * "Copy" is "Share" in the app (system share sheet).
 */
import type { AppGuide } from "@/features/engineer/guide/GuideView";

export const developerGuide: AppGuide = {
  role: "developer",
  title: "Welcome, developer",
  intro: "See every error any role hits, with the request that caused it, and track the fix. Install the bus card readers and door displays.",
  tasks: [
    {
      id: "read-error",
      title: "Find out what went wrong",
      summary: "Each error keeps its latest requests: who, which page, the stack and the server log.",
      steps: [
        "Open Errors. “Open” shows errors nobody has handled.",
        "Tap an error to see its details.",
        "Pick an occurrence to see its request, user, role, stack and log lines.",
        "Tap “Share” to copy it into a bug report.",
      ],
      tryScreen: "",
      tryLabel: "Open Errors",
    },
    {
      id: "close-error",
      title: "Mark an error fixed or ignored",
      summary: "Fixed errors come back as open if they happen again.",
      steps: ["Open the error.", "Tap “Mark fixed” after the fix is live, or “Ignore” for noise.", "Ignored errors send no more alerts."],
      tryScreen: "",
      tryLabel: "Open Errors",
    },
    {
      id: "install-reader",
      title: "Install a bus card reader",
      summary: "Card readers are set up on the website, in Chrome or Edge on a computer. The app shows their status.",
      steps: [
        "On the website, open Devices, pick the campus, then find the bus.",
        "Wire the ESP32 and the RC522 as the drawing shows, then plug the board in by USB.",
        "Tap “Set up reader”. Install the firmware if asked, then pick the bus Wi-Fi and type its password.",
        "Tap a card to test, then fit the reader at the bus door.",
        "The transport engineer switches the reader on. Until then it marks no one on board.",
      ],
      tryScreen: "devices",
      tryLabel: "Open Devices",
    },
    {
      id: "install-door-display",
      title: "Install a bus door display",
      summary: "A screen at the bus door shows a QR code that changes every 2 seconds. Students scan it when they board.",
      steps: [
        "Open Devices, pick the campus, then find the bus.",
        "Wire the clock and the screen with the wiring guide, with the USB cable unplugged.",
        "Connect the board to this Android phone by USB and tap “Set up display”.",
        "The firmware installs and the bus key goes to the display sealed.",
        "Tap “Check display” and scan its QR to check the clock. Check again when it shows “Check the clock”.",
        "Fit it at the door. It works without internet. The transport engineer switches it on.",
      ],
      tryScreen: "devices",
      tryLabel: "Open Devices",
    },
    {
      id: "remove-device",
      title: "Remove or replace a device",
      summary: "Remove a broken or moved reader or display, or put a new board on the bus.",
      steps: [
        "Open Devices, pick the campus, then find the bus.",
        "To replace, tap “Set up again” on the bus with the new board. The old one stops working.",
        "To remove a display, tap “Remove”. Remove a reader on the website.",
        "A bus with no device is not live: students there do not see “Link RFID card”.",
      ],
      tryScreen: "devices",
      tryLabel: "Open Devices",
    },
  ],
  faqs: [
    { q: "Why are some values “[removed]”?", a: "Passwords, codes, tokens, keys and cookies are removed before an error is saved. Photos show only their size." },
    {
      q: "When am I notified?",
      a: "For a new error, one that comes back after “Mark fixed”, or a spike (10 or more in an hour and five times the hour before). At most once an hour per error.",
    },
    { q: "How long are errors kept?", a: "30 days." },
    {
      q: "I installed a reader but students do not see it.",
      a: "A device works only when it is installed and the transport engineer switched it on for that bus. Ask them to switch it on.",
    },
  ],
};
