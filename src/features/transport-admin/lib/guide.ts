/**
 * "How it works" for the transport admin desk, from platform src/lib/guides/transport-admin.ts (v9).
 * Steps are worded for the phone screens (tap instead of drag, screen names as they appear in this app);
 * steps that depend on boarding checks are built from the live validation locks, never hard-coded.
 */
import type { ValidationLocks } from "../types";
import { boardingCheckNames, boardingWays, joinWays } from "./locks";

export interface GuideTask {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  /** Screen inside this portal ("Try it"). */
  tryScreen?: string;
  tryLabel?: string;
}

export interface GuideFaq {
  q: string;
  a: string;
}

export interface Guide {
  title: string;
  intro: string;
  welcome: Array<{ title: string; body: string; screen?: string }>;
  tasks: GuideTask[];
  faqs: GuideFaq[];
}

export function transportAdminGuide(locks: ValidationLocks | null): Guide {
  const ways = locks ? boardingWays(locks) : [];
  const staffNames = boardingCheckNames(locks);
  const tasks: GuideTask[] = [
    {
      id: "assign-crew",
      title: "Assign a driver and conductor to a bus",
      summary: "The regular crew of a bus is used for all its runs.",
      steps: [
        "Open Bus crew. Use “Missing crew” to see buses that need people.",
        "Tap the bus.",
        "Choose the “Driver” and the “Conductor”.",
        "Turn on “Also change today's runs” if the change should start today.",
        "Read “What else changes” if a person moves from another bus.",
        "Tap “Save crew”.",
      ],
      tryScreen: "crew",
      tryLabel: "Open Bus crew",
    },
    {
      id: "bus-cameras",
      title: "Set what each bus camera does",
      summary: "Turn on face attendance, head count or seat check per recorder camera.",
      steps: [
        "Open Bus fleet and tap the bus.",
        "Tap “Cameras”.",
        "For each camera, switch on “Face attendance”, “Head count”, “Seat check” or a mix.",
        "Pick how often it takes a picture and how many crew it sees.",
        "Set the head count tolerance and tap “Save cameras”.",
        "Watching live video, testing a camera and marking seats are done on the website for now.",
      ],
      tryScreen: "buses",
      tryLabel: "Open Bus fleet",
    },
    {
      id: "fee-check",
      title: "A student paid but the pass is locked",
      summary: "Razorpay payments activate the pass by themselves. Rarely one needs a check.",
      steps: [
        "Open Fees and payments.",
        "Under “Needs attention”, find the student's payment.",
        "Tap “Check with Razorpay”. If Razorpay confirms it, the pass activates.",
      ],
      tryScreen: "billing",
      tryLabel: "Open Fees and payments",
    },
    {
      id: "fares",
      title: "Offer pay per trip",
      summary: "Let students pay for each ride from a wallet instead of a semester pass.",
      steps: [
        "Open Fees and payments → Fares and pick the campus.",
        "Turn on “Pay per trip” (keep the semester pass on if both should be offered).",
        "Set the base fare, the fare per km, the minimum and the rounding. Check the fare from each stop.",
        "If a stop shows no distance, tap “Work out distances”.",
        "Students choose on their Plan page. A ride not paid by the booking cutoff is released, with no charge.",
      ],
      tryScreen: "billing",
      tryLabel: "Open Fees and payments",
    },
    {
      id: "refunds",
      title: "Refund wallet money",
      summary: "Approve or reject students' requests to get wallet money back.",
      steps: [
        "Open Fees and payments → Wallet.",
        "Approve: Razorpay sends the money back to the student's own payments, newest first. It cannot be undone.",
        "Reject: give a reason. The money goes back into the student's wallet.",
        "Wallet report: pick the days and tap “Share CSV” for every top-up, ride charge and refund.",
      ],
      tryScreen: "billing",
      tryLabel: "Open Fees and payments",
    },
    {
      id: "fuel-bill",
      title: "Add a fuel bill",
      summary: "Record a refuel with a live photo of the pump bill, taken next to the bus.",
      steps: [
        "On Home tap “Add fuel bill” (or Fuel → Refuels → “Add fuel bill”).",
        "Choose the bus. Stand next to it and tap “Take a photo of the fuel bill”. Only a live photo works; there is no gallery.",
        "Type “Litres”, “Amount (₹)” and “Odometer (km)”. The odometer is filled in when the bus recorder knows it.",
        "Tap “Save bill” within 2 minutes of the photo. The app shows the ₹/L and where the bill was taken.",
        "Drivers add bills for their own bus of the day the same way.",
      ],
      tryScreen: "fuel-bill",
      tryLabel: "Add fuel bill",
    },
    {
      id: "fuel-refuels",
      title: "Check refuels and their warnings",
      summary: "Every fuel bill with its place, litres, ₹/L, km since the last bill and warnings.",
      steps: [
        "Open Fuel and tap “Refuels”. Turn on “Flagged only” to see bills with warnings.",
        "Warnings: Bill and sensor differ · More than the tank holds · Away from approved pumps · Bus GPS was offline · Price above the list · Refuelled too soon · Late-night refuel · Photo used before · Odometer went back · Low km/L since last refuel.",
        "Open the bill photo, mark bills reviewed, set the approved pumps and see the monthly expenses on the website.",
      ],
      tryScreen: "fuel",
      tryLabel: "Open fuel",
    },
    {
      id: "add-bus",
      title: "Add a bus and its seat layout",
      summary: "Each bus needs a number, registration, GPS device and seat layout.",
      steps: [
        "Open Bus fleet and tap “Add bus”.",
        "Fill in “Bus number”, “Registration number” and “GPS device IMEI / ID”.",
        "Under “Seat map”, set the rows and the seats on each side, or tap a preset such as “2+2”.",
        "Turn on “Back bench” if the back row has a middle seat.",
        "Tap each seat the bus does not have (door, driver) to remove it.",
        "Check “Total seats”, then tap “Add bus”. Riders on removed seats get a new seat automatically.",
      ],
      tryScreen: "buses",
      tryLabel: "Open Bus fleet",
    },
    {
      id: "build-route",
      title: "Build a route with stops",
      summary: "A route is an ordered list of stops from the far end to your campus.",
      steps: [
        "Open Setup → Routes and stops and tap “Create route”.",
        "Step 1: enter the “Route name” and “Code”, and pick the depot where its buses sleep.",
        "Step 2: tap “Add stop” to pick an existing stop, or “New stop on the map” to tap or drag a pin.",
        "Use the up and down buttons to fix the order. The campus is always the last stop.",
        "Step 3: check the map and the distance, then tap “Create route”.",
      ],
      tryScreen: "routes/corridors/create",
      tryLabel: "Create a route",
    },
    {
      id: "allocate-bus",
      title: "Put buses on routes",
      summary: "Each route shows one slot per bus its riders need. Fill the slots from the buses not on a route.",
      steps: [
        "Open Setup → Bus routes board.",
        "Red “Needs more buses” routes are short of buses.",
        "Tap a bus under “Not on a route”, then tap “Place here” on the route.",
        "To take a bus off, tap it and choose “Take off the route”.",
        "Tap “Publish”, check the list and tap “Publish” again. It starts with the next run.",
      ],
      tryScreen: "bus-routes",
      tryLabel: "Open Bus routes board",
    },
    {
      id: "replace-bus",
      title: "Replace a bus that is not working",
      summary: "Another bus takes its place for good, starting with its next run.",
      steps: [
        "Open Bus routes board and find the route of the bus.",
        "Tap the new bus, then tap the old bus on the route and choose “Replace”.",
        "The new bus needs the same or more seats.",
        "The old bus goes to the new bus's old place: “Not on a route” or its route.",
        "Tap “Publish”. The list shows “Bus … replaces Bus …”. Tap “Publish” again.",
        "Riders and crew of the moved runs are told, and My Commute shows the new bus.",
      ],
      tryScreen: "bus-routes",
      tryLabel: "Open Bus routes board",
    },
    {
      id: "create-shift",
      title: "Create a shift",
      summary: "A shift is a departure window, such as a morning pick-up, with a booking cutoff.",
      steps: [
        "Open Shifts and tap “Create shift”.",
        "Enter the “Shift name” and choose the “Direction”.",
        "Set the “Start time” and “End time”, or tap one of the quick times.",
        "Set “Final boarding chart (minutes before departure)”, then tap “Create shift”.",
        "On the shift, tap “Schedule trip” to put a bus and route on it.",
      ],
      tryScreen: "shifts",
      tryLabel: "Open Shifts",
    },
    {
      id: "suspend-student",
      title: "Suspend or restore a student's transport",
      summary: "A suspended student cannot board until you restore access.",
      steps: [
        "Open Students and passes and search for the student.",
        "Tap the student, then “Suspend transport”, then “Suspend access”.",
        staffNames.length
          ? `The student can no longer board: ${joinWays(staffNames)} ${staffNames.length === 1 ? "stops" : "stop"} working for them.`
          : "The student can no longer board.",
        "To undo it, open the student again and tap “Restore transport”.",
      ],
      tryScreen: "academics/students",
      tryLabel: "Open students",
    },
    {
      id: "invite-user",
      title: "Invite a user",
      summary: "Give a new staff member, driver, conductor or teacher an account.",
      steps: [
        "Open Setup → User accounts and tap “Add user”.",
        "Enter the “Full name” and “Institution email”.",
        "Choose the “Role”. The account gets your campus.",
        "Tap “Add user”. The account is created for that email.",
        "To change a role later, tap the person and choose a new role.",
      ],
      tryScreen: "system/users",
      tryLabel: "Open user accounts",
    },
    {
      id: "student-trust",
      title: "Call students who keep tripping the boarding checks",
      summary: "Student trust lists students whose boarding checks went wrong, lowest score first. Only staff see it.",
      steps: [
        "Open Student trust from Home. Only students with an incident in the period you set (90 days by default) are listed.",
        "Incidents: card tapped twice, wrong bus, fake GPS, door code scanned away from the bus, ID mismatch, face spoof.",
        "Each starts at 100 and loses points per incident. Badges: Good (80+), Watch (50–79), Contact (under 50).",
        "You get a notification when a student drops to Contact. Nothing happens to the student by itself.",
        "Tap “Call” to phone the student. Tap the student to see every incident with bus and time.",
        "After the call, tap “Contacted” on an incident: “Excused” gives the points back, “Confirmed” keeps them.",
        "Write a “Note” with what the student said, then “Save”. The student never sees the score or incidents.",
      ],
      tryScreen: "student-trust",
      tryLabel: "Open Student trust",
    },
    {
      id: "trust-settings",
      title: "Set the student trust score",
      summary: "Choose how long incidents count and how many points each one costs.",
      steps: [
        "Open Setup → Student trust score.",
        "“Period (days)” is how long incidents count. Default 90 days (7–365).",
        "Points per incident by default: card tapped twice 5, wrong bus 5, fake GPS 15, door code far 15.",
        "ID mismatch 20, face spoof 25. Each can be 0–100.",
        "“Watch below” is 80 and “Contact below” 50 by default. Contact must be lower than Watch.",
        "New points apply to new incidents only. A new period applies at once. “Reset to defaults” undoes changes.",
      ],
      tryScreen: "trust-settings",
      tryLabel: "Open trust score settings",
    },
  ];
  return {
    title: "Welcome to the transport admin desk",
    intro: "Set up buses and routes, see bus fees, manage student access and accounts, and see how students board.",
    welcome: [
      { title: "Fees and payments", body: "Students pay by Razorpay and their pass activates by itself. Set zone fees and see every payment.", screen: "billing" },
      { title: "Buses and seat layouts", body: "Add each bus with its registration, GPS device and seat layout.", screen: "buses" },
      { title: "Routes and stops", body: "Build a route from its stops in order, ending at your campus.", screen: "routes" },
      { title: "Bus routes board", body: "Put buses on routes by rider demand, or replace a bus that is not working. Publish tells riders.", screen: "bus-routes" },
      {
        title: "Boarding checks",
        body: ways.length
          ? `Right now students ${joinWays(ways).replace(/\byour\b/g, "their")}. Your transport engineer sets this.`
          : "Your transport engineer chooses how students check in at the bus door.",
      },
    ],
    tasks,
    faqs: [
      { q: "I moved buses on Bus routes by mistake.", a: "Nothing is saved until “Publish”. Tap “Undo” for the last move or “Discard” for all of them." },
      { q: "Publish says a bus is already on a run at that time.", a: "The new bus has its own run then. Pick a bus from “Not on a route”, or change that run on the dispatch board." },
      { q: "A run had already left when I replaced the bus.", a: "A run under way keeps its bus. The new bus takes the next runs that have not left." },
      { q: "Does the roll call need a bus camera or recorder?", a: "No. It starts from the shift time for every scheduled run. Cameras only add the head-count check." },
      {
        q: "Do I approve Razorpay payments?",
        a: "No. The app asks Razorpay itself when the student comes back, when they open the app, and every 10 minutes. Use “Check with Razorpay” only for a payment under “Needs attention”.",
      },
      { q: "A refund was only partly done.", a: "Razorpay refused part of it (for example an old payment). That part is back in the student's wallet; they can ask again." },
      { q: "A per-trip student says they paid but the bus is not shown.", a: "The ride shows once its fare is paid. Ask them to open the app again; the payment is checked with Razorpay then and every 10 minutes." },
      { q: "The seat count is wrong after picking a preset.", a: "Edit the bus and tap the seats it does not have (door, driver) in the seat map. “Total seats” follows the map." },
      { q: "The “Create route” button stays grey.", a: "A route needs a name, a code and at least one stop before the campus." },
      { q: "A boarding check is off that should be on.", a: "Boarding checks are set by your transport engineer in their Transit settings. Ask them to switch it back on." },
      { q: "Can a student see their trust score?", a: "No. Only transport managers and transport admins see it. A low score never blocks boarding; it only tells you to call." },
      { q: "A student was suspended by mistake.", a: "Open the student in Students and passes and tap “Restore transport”. No confirm is needed." },
    ],
  };
}
