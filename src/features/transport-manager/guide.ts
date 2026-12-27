/**
 * "How it works" for the transport manager, copied from platform src/lib/guides/transport-manager.ts (version 9).
 * Keep the wording in sync with the web. `screen` is the app screen inside this portal (usePortalHref).
 * A shared Help component is being built in parallel; this data can feed it when it lands.
 */
export interface GuideCtx {
  faceId: boolean;
}

export interface ManagerGuideTask {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  screen?: string;
  tryLabel?: string;
  when?: (c: GuideCtx) => boolean;
}

export interface ManagerGuideFaq {
  q: string;
  a: string;
  when?: (c: GuideCtx) => boolean;
}

export const GUIDE_VERSION = 9;
export const GUIDE_TITLE = "Welcome to the transport manager console";
export const GUIDE_INTRO = "Watch the fleet, link bus recorders, check cameras, handle door alerts and set who drives each bus.";

export const GUIDE_WELCOME: { title: string; body: string; screen: string; when?: (c: GuideCtx) => boolean }[] = [
  { title: "Live fleet", body: "See every running bus on one screen: position, speed and delay.", screen: "live" },
  { title: "Bus monitor", body: "Link each bus recorder once, then check its cameras and watch them live.", screen: "buses" },
  { title: "Security alerts", body: "Door cameras flag people who are not on the bus roster. Acknowledge, then resolve with a note.", screen: "security", when: (c) => c.faceId },
];

export const GUIDE_TASKS: ManagerGuideTask[] = [
  {
    id: "fleet-day",
    title: "Buses in the right place",
    summary: "Each bus sleeps at its depot, waits in the campus parking between shifts, and merges when few ride.",
    steps: [
      "Set the campus parking and each depot's size in Routes → Campus locations → Bus areas.",
      "Tap “Work out drive times” so empty drives between campus and depots are planned.",
      "Trips shows each shift as “Every run has a bus” or where a bus is short.",
      "A depot or the parking over capacity shows a fix: tap Approve, or Keep plan.",
      "An hour before a run you get an alert if its bus is not where the run starts.",
      "Incoming: two buses at a merge stop with room merge after 2 minutes. Tap Undo to stop it.",
      "Outgoing: after the chart locks, runs are combined when no rider is over 25% later.",
    ],
  },
  {
    id: "link-recorder",
    title: "Link a Lagaam recorder to a bus",
    summary: "Done once per bus by the transport admin, so its GPS, alarms and cameras show up.",
    steps: [
      "Recorders are linked in Transport admin → Bus Data Sources.",
      "On the bus's card, tap “Link recorder” and pick the recorder. “Name matches this bus” marks the right one.",
      "Ask your transport admin if a bus shows “No recorder linked”.",
    ],
  },
  {
    id: "camera-health",
    title: "Check a bus's cameras",
    summary: "See which cameras send a picture and when the recorder was last checked.",
    steps: [
      "Open Bus monitor and tap the bus.",
      "Stay on the “Overview” tab and find “Cameras (from the recorder)”.",
      "Each camera shows “Signal”, “No signal” or “Not checked”. “Check now” asks the recorder again.",
      "“Not recording” means the camera is not saving video to the recorder.",
      "Pull down to refresh and check again.",
    ],
    screen: "buses",
    tryLabel: "Open Bus monitor",
  },
  {
    id: "roll-call",
    title: "See a bus's roll call",
    summary: "Who said they are in the bus, coming, not coming, or did not answer.",
    steps: [
      "Open Bus monitor and tap the bus.",
      "On the “Overview” tab, the “Roll call” card shows the answers for the run that is on now.",
      "Open a group to see names. “Says in bus, far away” means the phone was not near the bus.",
      "A head-count warning means the cameras counted fewer people than “In bus” answers.",
      "Only the conductor or driver of the bus starts, reminds or closes it. It also starts by itself.",
    ],
    screen: "buses",
    tryLabel: "Open Bus monitor",
  },
  {
    id: "live-view",
    title: "Watch a bus camera live",
    summary: "Look inside a bus when something needs checking.",
    steps: [
      "Open the bus in Bus monitor and go to the “Live camera” tab.",
      "Pick a camera, then tap “Watch live”. The bus must be switched on.",
      "The video opens in the phone's player. Take a screenshot to keep a picture.",
      "Video uses the bus's 4G data.",
    ],
    screen: "buses",
    tryLabel: "Open Bus monitor",
  },
  {
    id: "security-incident",
    title: "Handle a security alert",
    summary: "Door cameras raise an alert when someone not on the roster boards.",
    when: (c) => c.faceId,
    steps: [
      "Open Security, or tap “Open security” on the red alert on Home.",
      "Read the bus, the stop and how many times the person was seen.",
      "Tap “Acknowledge” so others know you are on it.",
      "Check with the crew. Then tap “Resolve”.",
      "Write what happened. Tick “False alert” if it was a rider the camera missed.",
      "Tap “Resolve and close”.",
    ],
    screen: "security",
    tryLabel: "Open Security",
  },
  {
    id: "scan-pass",
    title: "Scan a student's bus pass",
    summary: "Board any student on their own bus today, without picking a bus.",
    steps: [
      "Open Scan a pass from Home.",
      "Ask the student to open “Show my bus pass” on their phone.",
      "Tap “Start camera” and point it at the pass, or choose “Type code” and enter the student ID.",
      "Check the photo, the fee status, and the bus and seat shown for today.",
      "Tap “Matches, board”. The student is boarded on that bus.",
      "If it says no bus is booked today, nobody is boarded. Give the student a bus first.",
    ],
    screen: "scan",
    tryLabel: "Open Scan a pass",
  },
  {
    id: "campus-qr",
    title: "Show the campus check-in QR",
    summary: "Any student of your campus scans it to mark their own bus. Use it when a bus's GPS or camera is down.",
    steps: [
      "Open “Campus check-in QR” from Home. Tap “Full screen” to make it bigger.",
      "The code changes every 2 seconds, so a photo or screenshot of it does not work.",
      "Students scan it in the CampusFleet app. Each one is marked on their own bus and seat for the shift now.",
      "A student with no bus booked right now is not marked. Give the student a bus first.",
      "The list under the code shows who checked in with it today. It updates every 5 seconds.",
    ],
    screen: "campus-qr",
    tryLabel: "Open Campus check-in QR",
  },
  {
    id: "dispatch",
    title: "Change today's runs",
    summary: "Swap the bus or crew of a single run, add a run or cancel one.",
    steps: [
      "Open Today's trips and pick the day and shift.",
      "On a run, change the “Bus”, “Driver” or “Conductor”, then tap “Save”.",
      "A warning shows if a person is already on another run that day.",
      "Tap “Add run” for an extra run, or “Cancel run” to cancel one.",
    ],
    screen: "trips",
    tryLabel: "Open Today's trips",
  },
  {
    id: "live-fleet",
    title: "Watch the fleet",
    summary: "See where every running bus is and whether it is late.",
    steps: ["Open Live fleet.", "Use the filter (Running, Not started, Done) to find a run.", "Tap “Bus monitor” on a run for its recorder, cameras and roster."],
    screen: "live",
    tryLabel: "Open Live fleet",
  },
  {
    id: "recordings",
    title: "Watch a recording",
    summary: "Play video the recorder saved on a day.",
    steps: [
      "Open the bus in Bus monitor and go to the “Recordings” tab.",
      "Pick the day and tap “Search”.",
      "Each camera lists its recorded times. Tap a time to play it on the website (phones cannot play this video format in the app).",
    ],
    screen: "buses",
    tryLabel: "Open Bus monitor",
  },
  {
    id: "combine",
    title: "Combine lightly used buses",
    summary: "Check seat demand and approve or reject suggested merges.",
    steps: ["Open Combine buses and look through the suggestions.", "Approve a merge, or reject it and give a reason."],
    screen: "combine-buses",
    tryLabel: "Open Combine buses",
  },
  {
    id: "fuel-add-bill",
    title: "Add a fuel bill",
    summary: "Take a live photo of the bill next to the bus at the pump, for any bus of your campus.",
    steps: [
      "Open Fuel bills and tap “Add fuel bill”.",
      "Choose the bus and allow the camera and location.",
      "Take the photo, then fill in “Litres”, “Amount (₹)” and “Odometer (km)”.",
      "The odometer is filled in when the bus recorder knows it.",
      "Tap “Save bill”. The photo must be taken next to the bus; if you're too far the app says how far.",
    ],
    screen: "fuel-bill",
    tryLabel: "Add a fuel bill",
  },
  {
    id: "fuel-refuels",
    title: "See the refuels",
    summary: "Every fuel bill of your campus with its photo, place, litres, ₹/L and warnings.",
    steps: [
      "Open Fuel bills from Home.",
      "Tick “Flagged only” to see bills with warnings such as “Away from approved pumps”.",
      "Tap “Show bill photo” to see the bill, or “Open the place on a map”.",
      "A fuel bill alert opens that bill at the top of the list.",
      "The transport admin reviews bills and sets the pumps and the budget.",
    ],
    screen: "fuel",
    tryLabel: "Open Fuel bills",
  },
  {
    id: "student-trust",
    title: "Call students who keep tripping the boarding checks",
    summary: "Student trust lists students whose boarding checks went wrong, lowest score first. Only staff see it.",
    steps: [
      "Open Student trust from Home. Only students with an incident in the last 90 days (your admin sets this) are listed.",
      "Incidents: card tapped twice, wrong bus, fake GPS, door code scanned away from the bus, ID mismatch, face spoof.",
      "Each starts at 100 and loses points per incident. Badges: Good (80+), Watch (50–79), Contact (under 50).",
      "You get a notification when a student drops to Contact. Nothing happens to the student by itself.",
      "Tap “Call” to phone the student. Tap the student to see every incident with bus and time.",
      "After the call, tap “Contacted” on an incident: “Excused” gives the points back, “Confirmed” keeps them.",
      "Write a “Note” with what the student said, then “Save”. The student never sees the score or incidents.",
    ],
    screen: "student-trust",
    tryLabel: "Open Student trust",
  },
];

export const GUIDE_FAQS: ManagerGuideFaq[] = [
  { q: "Can a student see their trust score?", a: "No. Only transport managers and transport admins see it. A low score never blocks boarding; it only tells you to call." },
  { q: "A student's card was tapped twice by mistake.", a: "Open the incident in Student trust, tap “Contacted”, choose “Excused” and add a note. The points come back at once." },
  { q: "A student said “Not coming today” in the roll call", a: "They are marked absent for that run only and their seat is freed. Other days and runs are not changed." },
  { q: "What is a “more people than boarded” alert?", a: "Bus cameras counted more people than students marked on board, 3 pictures in a row while moving. Check who has not scanned." },
  { q: "The recorder is not in the list.", a: "Recorders are linked by the transport admin in Bus Data Sources. If it says “Lagaam is not set up”, the Lagaam sign-in is missing. Ask your admin." },
  { q: "A camera says “No signal”.", a: "The recorder gets no picture from that camera. Pick another camera, and ask the workshop to check the cable on that channel." },
  { q: "Live view does not start.", a: "The bus must be switched on and have 4G. Tap “Check now”: if it says offline, wait until the bus has signal." },
  { q: "The camera flagged a student who has a pass.", a: "Resolve the alert and tick “False alert”. This keeps the Face ID accuracy numbers honest.", when: (c) => c.faceId },
  { q: "Which bus is a scanned student boarded on?", a: "Their own booking today: the run under way, else the next scheduled one. Conductors can only board students booked on their own bus." },
  { q: "The student has no phone for the bus pass.", a: "Choose “Type code” on Scan a pass and enter their student ID, then check the face against the photo." },
  { q: "I gave a driver a new bus. What happens to the old one?", a: "That bus loses that person for the run. Give that bus a new driver too." },
  { q: "A run is already under way. Can I change its crew?", a: "No. A run that has started keeps its crew until it ends. Your change applies to the next runs." },
];
