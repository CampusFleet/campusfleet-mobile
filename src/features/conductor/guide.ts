/**
 * Conductor "How it works", from platform src/lib/guides/conductor.ts (version 5). Wording follows the app's
 * screens (tabs instead of the web header, phone settings instead of browser settings, offline marks).
 */
import type { Locks } from "@/features/crew/schemas";
import type { Guide } from "@/features/crew/help/types";

/** How students mark themselves on board without the conductor, one phrase per method that is switched on. */
export function selfBoardingWays(locks: Locks): string {
  const ways: string[] = [];
  if (locks.faceId) ways.push("the cabin camera");
  if (locks.staticQr) ways.push("the bus QR");
  if (locks.rfid) ways.push("their RFID card");
  return ways.length <= 1 ? ways[0] || "" : `${ways.slice(0, -1).join(", ")} or ${ways[ways.length - 1]}`;
}

/** The QR pass is always a backup (dynamicQr is retired on the server), so the scanner is the backup tool. */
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
      id: "conductor-bus-qr",
      title: "Show the bus door QR",
      summary: "Students scan this code with their phone to check in.",
      when: (ctx) => ctx.locks.staticQr,
      steps: [
        "Open Bus QR from the hub.",
        "Choose “Live screen” to show a changing code at the door. Tap “Full screen”.",
        "Or choose “Door poster” or “Seat QRs” and tap “Share” to save or print the image.",
      ],
      tryHref: "/conductor/bus-qr",
      tryLabel: "Open Bus QR",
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
