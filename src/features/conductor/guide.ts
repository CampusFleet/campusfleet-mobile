/**
 * Conductor "How it works", from platform src/lib/guides/conductor.ts (version 7). Wording follows the app's
 * screens (tabs instead of the web header, phone settings instead of browser settings, offline marks).
 */
import { joinWays, normalizeLocks } from "@/lib/boarding-locks";
import type { Locks } from "@/features/crew/schemas";
import type { Guide } from "@/features/crew/help/types";

/**
 * How students mark themselves on board without the conductor, one phrase per switchable method that is on
 * (platform docs/BOARDING_LAYERS.md layers 1, 2 and the ESP32 display, plus RFID).
 */
export function selfBoardingWays(locks: Locks): string {
  const l = normalizeLocks(locks);
  const ways: string[] = [];
  if (l.gps) ways.push("“Mark me on the bus” (phone GPS)");
  if (l.faceId) ways.push(l.faceIdBusIds.length ? "the cabin camera (Face ID buses only)" : "the cabin camera");
  if (l.dynamicQr) ways.push(l.dynamicQrBusIds.length ? "the bus door screen (door display buses only)" : "the bus door screen");
  if (l.rfid) ways.push("their RFID card");
  return joinWays(ways);
}
/** Conductor · Bus QR (spec "Screen copy"). Always on: a backup layer, not a setting. */
export const LIVE_QR_TITLE = "Live check-in QR";
export const liveQrDescription = (busNumber: string | number, stepSeconds = 2) =>
  `Students of Bus ${busNumber} scan this if GPS or Face ID does not work. New code every ${stepSeconds} s.`;
export const liveQrNote = (busNumber: string | number) => `Only students booked on Bus ${busNumber} today can use it.`;
/** The server refused the code (403): this user is not crew of the bus today. */
export const notCrewText = (busNumber: string | number) =>
  `You are not crew of Bus ${busNumber} today, so its live QR cannot be shown here. Only the conductor or driver of this bus today can show it. Call the transport office if your duty is wrong.`;
/** Conductor hub card for students without a phone (layer 6, always on). */
export const BUS_CARD_CHECK_TITLE = "No phone? Check bus cards";
export const BUS_CARD_CHECK_BODY =
  "Ask two or more students to show their bus pass together. Same colour at the same second, clock running, photo matches the face, and your bus number.";

/** Scanning the bus pass is always on as a backup (never a setting), so the scanner is the backup tool. */
export const SCAN_BUTTON_LABEL = "Scan a pass (backup)";

export function conductorScanSteps(locks: Locks): string[] {
  const self = selfBoardingWays(locks);
  return [
    ...(self ? [`Students board by themselves with ${self}. Use the scanner only as a backup.`] : []),
    `Tap “${SCAN_BUTTON_LABEL}” on the hub, or the Scan tab.`,
    "Tap “Start camera” and point it at the student's bus pass (“Show my bus pass” on their phone).",
    "Quick check: the pass colour changes every second and must match the colour bar on your scanner.",
    "No phone? Choose “Type code”, enter the student ID or name, and pick the student or tap “Check pass”.",
    "You can only board students booked on your bus. Others are told which bus they are on.",
    "Check the face against the photo, then tap “Matches, board”.",
    "No connection? Students on your list can still be boarded after the face check. The app saves it and sends it when the phone is back online.",
  ];
}

export const conductorGuide: Guide = {
  role: "conductor",
  title: "How the conductor app works",
  intro: "Check passes at the door, keep the passenger list right, and call riders back before the bus leaves.",
  welcome: [
    { title: "Your run is set for you", body: "The transport manager assigns your bus. The hub shows today's run, who is on the chart and who has boarded.", href: "/conductor" },
    {
      title: "Check passes at the door",
      body: (ctx) =>
        `${selfBoardingWays(ctx.locks) ? "Students mark themselves on board. " : ""}Use “${SCAN_BUTTON_LABEL}” to scan a student's bus pass or check them by ID or name.`,
      href: "/conductor/scanner",
    },
    { title: "Keep the passenger list right", body: "In Manifest, tap “Board” or “Absent” for each rider. Filter by stop or status to find people fast.", href: "/conductor/manifest" },
    { title: "See every seat", body: "The seat map shows taken and free seats. Tap a seat to see who sits there or to board a student.", href: "/conductor/seat-map" },
    { title: "Call riders back before you leave", body: "The roll call asks every student “Are you in the bus?” before you leave. Answers come in live.", href: "/conductor/manifest" },
  ],
  tasks: [
    {
      id: "conductor-hub",
      title: "Check today's run",
      summary: "See your bus, shift and how many riders have boarded.",
      steps: [
        "Open the hub (Duty tab). The title shows your bus, with the shift, times and route under it.",
        "The badge says “Not started”, “On the road” or “Completed”.",
        "The tiles count riders: On chart, Boarded, Not boarded and No seat yet.",
        "If you work more than one run today, the strip on top shows them. The current run is picked for you.",
      ],
      tryHref: "/conductor",
      tryLabel: "Open the hub",
    },
    { id: "conductor-scan", title: "Scan a pass", summary: "Check that each student may ride this bus before they board.", steps: [], dynamicSteps: (ctx) => conductorScanSteps(ctx.locks), tryHref: "/conductor/scanner", tryLabel: "Open the scanner" },
    {
      id: "conductor-identity",
      title: "Check the face before boarding",
      summary: "After a valid pass, make sure the person is the pass owner.",
      steps: [
        "The panel “Check the face against the photo” shows the photo on file, seat and department.",
        "Tap “Matches, board” only if the person matches the photo.",
        "Tap “Not a match” if it is someone else. They are not allowed to board on that pass.",
        "No photo on file: ask for the college ID card, check the face, then tap “ID checked, board”.",
        "Tap “Hold seat” for a student who wants to walk around campus. Their phone rings before the bus leaves.",
      ],
      tryHref: "/conductor/scanner",
      tryLabel: "Open the scanner",
    },
    {
      id: "conductor-manifest",
      title: "Use the passenger manifest",
      summary: "The list of every rider on this run, with photo, stop and status.",
      steps: [
        "Open Manifest from the hub.",
        "Filter by stop, or by status: Awaiting, Boarded or Roaming.",
        "Search by name, ID, seat or stop.",
        "Tap “Board” when a rider gets on. Tap “Absent” for a rider who did not come.",
        "Made a mistake? Tap the undo button next to “Boarded”.",
        "Tap the phone button to call a rider.",
        "No connection? Marks are saved on the phone (“Saved offline”) and sent when you are back online.",
      ],
      tryHref: "/conductor/manifest",
      tryLabel: "Open Manifest",
    },
    {
      id: "conductor-rfid-warning",
      title: "A card was tapped twice",
      summary: "An amber card “Card already used on this trip” shows at the top of Manifest.",
      steps: [
        "The reader beeps three times when a college ID card is tapped again on the same trip.",
        "The student is not marked twice. Manifest shows their photo, name, student ID, seat and both tap times.",
        "Ask the student for their college ID card. Check the photo and name against the person.",
        "Tap “ID card matches” if it is the card owner. The warning goes away.",
        "Tap “Doesn't match” if it is someone else's card, then confirm. It is noted for the transport office.",
        "No photo on file? Compare the name and student ID on the ID card instead.",
      ],
      when: (c) => normalizeLocks(c.locks).rfid,
      tryHref: "/conductor/manifest",
      tryLabel: "Open Manifest",
    },
    {
      id: "conductor-seat-map",
      title: "Use the seat map",
      summary: "See which seats are taken and put students without a seat on a free one.",
      steps: [
        "Open the Seats tab. Colours, icons and words show Boarded, Awaiting, Teacher and Free seats.",
        "Tap a taken seat to see the rider. Tap “Mark boarded” if they are on the bus.",
        "Tap a free seat to scan a pass for it.",
        "Under “No seat yet”, tap a student, then tap a free seat to board them there.",
      ],
      tryHref: "/conductor/seat-map",
      tryLabel: "Open Seat Map",
    },
    {
      id: "conductor-roll-call",
      title: "Run the roll call before leaving",
      summary: "Find out who is really in the bus and who is still walking around campus.",
      steps: [
        "The roll call starts by itself a few minutes before departure. You can also tap “Start roll call”.",
        "Every student on the list is asked “Are you in the bus?”. Face scans on the bus count as “In bus”.",
        "The card shows In bus, Coming, Not coming and No reply. Open a group to see names; tap the phone to call.",
        "“Says in bus, far away” means their phone was not near the bus. Check them.",
        "A red head-count warning means the cameras saw fewer people than “In bus” answers.",
        "Tap “Remind” to ask No reply and Coming once more. Tap “Close” when the bus leaves.",
        "The “Alarm” button in Manifest and the scanner also starts the roll call, or sends the reminder.",
      ],
      tryHref: "/conductor",
      tryLabel: "Open the hub",
    },
    {
      id: "conductor-wait-requests",
      title: "Answer wait requests",
      summary: "Late students can ask the bus to wait for them.",
      steps: [
        "Open “Wait requests” from the hub.",
        "Each request shows the student, when they asked and how far they are from the bus.",
        "Tap “Wait” to hold the bus, or “Can't wait”.",
        "Tap “Done” when the student is on board.",
        "Tap “Map” to see where they are, or the phone button to call them.",
        "Use “SOS · Report a problem” at the bottom to tell the transport office about a breakdown, traffic or an emergency.",
      ],
      tryHref: "/conductor/late-requests",
      tryLabel: "Open wait requests",
    },
    {
      id: "conductor-live-qr",
      title: "Show the live check-in QR",
      summary: "A backup for students whose GPS or Face ID check does not work.",
      steps: [
        `Open “${LIVE_QR_TITLE}” from the hub.`,
        "Tap “Full screen” and hold the phone up for the student to scan with the CampusFleet app.",
        "The code changes every 2 seconds, so a photo or screenshot of it does not work.",
        "Only students booked on your bus for this shift can use it. Others are told which bus they are on.",
        "It says you are not crew of this bus today? Only the conductor or driver of the bus today can show its QR. Call the transport office.",
      ],
      tryHref: "/conductor/bus-qr",
      tryLabel: "Open the live QR",
    },
    {
      id: "conductor-bus-cards",
      title: "Check bus cards (no phone)",
      summary: "Board a student whose phone is dead or who has no phone with them.",
      steps: [
        "Ask two or more students to show their bus pass together.",
        "The colour changes every second and is the same on every card at the same second.",
        "The clock must be running. A still picture is a screenshot.",
        "The photo must match the face, and the card must show your bus number.",
        `Then board the student with “${SCAN_BUTTON_LABEL}” → “Type code”, or in Manifest.`,
      ],
      tryHref: "/conductor/manifest",
      tryLabel: "Open Manifest",
    },
    {
      id: "conductor-audit",
      title: "Check the attendance audit",
      summary: "Every scan, card tap and manual mark on this run.",
      steps: ["Open Audit from the hub.", "Filter by method or search for a student.", "Pull down to load the newest records."],
      tryHref: "/conductor/audit",
      tryLabel: "Open Audit",
    },
  ],
  faqs: [
    { q: "Roll call answers and wait requests only show when the app is open", a: "Tap “Turn on” on the hub's alerts card, or allow notifications for CampusFleet Staff in your phone settings." },
    { q: "The roll call says “Reminder sent” and I can't remind again", a: "Each roll call has one reminder. Call the students with no reply using the phone button." },
    { q: "A student said “Not coming today”", a: "They are marked absent for this run only and their seat is free. They can still change the answer until you close it." },
    { q: "I got a “more people than boarded” alert", a: "The bus cameras see more riders than are checked in. Walk the bus and scan anyone not on the boarded list." },
    { q: "The scan says “Not allowed”.", a: "Do not let the student board on that pass. Ask them to open their bus pass again and scan the new code. If it still fails, check Manifest or call the transport office." },
    { q: "The scan says the student is booked on another bus.", a: "You can only board students booked on your bus. Send them to the bus named in the message, or ask a transport manager." },
    { q: "The scan says “Already boarded”.", a: "This pass was used earlier on this shift. Compare the person with the pass owner's photo shown with the message." },
    { q: "It says the student has a class right now.", a: "The student is not allowed to board while their class is on. The message names the class." },
    { q: "The camera does not start.", a: "Allow the camera for CampusFleet Staff in your phone settings. Until then, choose “Type code” and enter the student ID or name." },
    { q: "There is no photo on file for the student.", a: "Ask for the college ID card and check the face. Then tap “ID checked, board”." },
    { q: "There is no connection.", a: "Students on your list can still be boarded: the pass signature cannot be checked offline, so check the face carefully. The mark is saved on the phone and sent when you are back online. Students not on your list cannot be boarded offline." },
    { q: "It says “No trip assigned today”.", a: "The transport manager has not assigned you to a bus for today, or your login is not linked to a conductor profile. Call the transport office." },
  ],
};
