/**
 * "How it works" for the transport engineer portal. Source: platform/src/lib/guides/engineer.ts (version 1),
 * with steps adapted where the app differs (bus list instead of a "Cameras" button, live video in the browser,
 * first seat picture taken on the website).
 */
import type { AppGuide } from "./GuideView";

export const engineerGuide: AppGuide = {
  role: "transport_engineer",
  title: "Welcome, transport engineer",
  intro: "Set up the bus hardware and technical settings of the campuses your administrator gave you.",
  tasks: [
    {
      id: "boarding-methods",
      title: "Change how students board",
      summary: "Turn boarding checks on or off for your campus.",
      steps: [
        "Open Transit settings and pick the campus under “Settings for”.",
        "Under “Boarding checks”, switch GPS check-in, Face ID, RFID smart card or ESP32 door display on or off. GPS check-in is the default.",
        "For GPS check-in, set the “Check-in distance (metres)”: how close the student's phone must be to their bus (30–300 m).",
        "For Face ID, choose “All buses” or “Only these buses” and tap the pilot buses. Face ID is optional at onboarding while it runs on some buses.",
        "At least one check must stay on. Always on as backup: conductor's QR, transport manager's QR, bus pass scan, bus card check.",
        "Tap “Save settings”. Every bus and student app uses the new checks.",
      ],
      tryScreen: "transit",
      tryLabel: "Open Transit settings",
    },
    {
      id: "roll-call-setting",
      title: "Set when the roll call starts",
      summary: "The roll call asks every student on a bus “Are you in the bus?” before it leaves.",
      steps: [
        "Open Transit settings.",
        "Under “Roll call before departure”, choose how many minutes before the shift start it begins (1–30).",
        "A reminder goes out 2 minutes before departure to students who have not answered or are coming.",
        "Tap “Save settings”. Conductors can also start the roll call themselves.",
      ],
      tryScreen: "transit",
      tryLabel: "Open Transit settings",
    },
    {
      id: "camera-functions",
      title: "Set what a bus camera does",
      summary: "Each recorder camera can do face attendance, head count or seat check.",
      steps: [
        "Open Bus cameras and tap the bus.",
        "For each camera, switch on the functions it should do.",
        "Tap “Watch live” to check where the camera points. It opens in your browser.",
        "Tap “Save”.",
      ],
      tryScreen: "cameras",
      tryLabel: "Open Bus cameras",
    },
    {
      id: "mark-seats",
      title: "Mark the seats for seat check",
      summary: "Seat check needs one box per seat on a picture of the empty bus.",
      steps: [
        "Open Bus cameras, tap the bus, then “Mark seats” on the camera.",
        "The first picture of the empty bus is taken on the website. After that you can mark seats here.",
        "Pick a seat, then drag one box over its seat back. Draw one “Cabin” box.",
        "Tap “Save seats”.",
      ],
      tryScreen: "cameras",
      tryLabel: "Open Bus cameras",
    },
    {
      id: "data-source",
      title: "Choose where a bus's position comes from",
      summary: "Recorder, GPS unit or the driver's phone; “Auto” takes the first one that reports.",
      steps: ["Open Bus data sources.", "Find the bus and pick its “Live position” source.", "Link the bus's recorder if it is missing."],
      tryScreen: "data-sources",
      tryLabel: "Open Bus data sources",
    },
    {
      id: "pair-reader",
      title: "Pair a reader or door camera",
      summary: "A device only sends data for a bus after it is paired.",
      steps: ["Open ESP32 readers and door cameras.", "Pick the bus and enter the device's MAC address.", "Pair it. The device key is shown once: put it in the device."],
      tryScreen: "esp32",
      tryLabel: "Open ESP32 readers",
    },
    {
      id: "rfid-card",
      title: "Give a student an RFID card",
      summary: "The card lets the student board with the bus reader.",
      steps: ["Open RFID cards and find the student.", "Tap the card on a reader, or type the card number.", "Save. The last tap shows on the screen."],
      tryScreen: "rfid",
      tryLabel: "Open RFID cards",
    },
  ],
  faqs: [
    { q: "I see no buses.", a: "You only see buses on your assigned campus. Ask your administrator to check your account on Accounts and roles." },
    { q: "An admin changed a setting I set.", a: "Admins can change technical setup only while their campus has no transport engineer. Once you are assigned, only engineers can." },
    { q: "A camera shows nothing in “Watch live”.", a: "Check that the recorder is online in Bus data sources. The live picture needs the recorder to be on." },
  ],
};
