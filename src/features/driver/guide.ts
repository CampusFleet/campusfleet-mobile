/**
 * Driver "How it works", from platform src/lib/guides/driver.ts (version 3). Wording follows the app: the bus
 * position keeps being shared with the screen off (background location), and the cabin camera stays on the website.
 */
import type { Guide } from "@/features/crew/help/types";

export const driverGuide: Guide = {
  role: "driver",
  title: "How the driver app works",
  intro: "Your trip for today, the stops in order, and help when something goes wrong. Everything is on the Duty screen.",
  welcome: [
    { title: "Your trip is ready for you", body: "The transport manager assigns your bus and route. Open Duty to see today's trip. You do not pick a bus.", href: "/driver" },
    { title: "Start the trip to share the bus", body: "Allow location, then tap “Start trip”. Students see where the bus is while the trip runs, even with the screen off.", href: "/driver" },
    { title: "The stops move on as you drive", body: "Near the next stop the app moves on by itself. You can also tap “Arrived at” the stop.", href: "/driver" },
    { title: "Your trip can change on the way", body: "If buses merge at a merge stop or evening runs are combined, you get a notice. Follow the stops shown in Duty.", href: "/driver" },
    { title: "SOS is always one tap away", body: "Tap the red “SOS · Report a problem” button to tell the transport office about a breakdown, traffic or an emergency.", href: "/driver" },
  ],
  tasks: [
    {
      id: "driver-see-trip",
      title: "See today's trip",
      summary: "Check which bus, route and shift you drive before you leave.",
      steps: [
        "Open Duty. The trip card shows your bus number, route and shift times.",
        "The conductor's name is under the route when one is assigned.",
        "If you drive more than one run today, the strip on top shows them. The current run is picked for you.",
        "“No trip assigned today” means the manager has not given you a bus yet. Call the transport office.",
      ],
      tryHref: "/driver",
      tryLabel: "Open Duty",
    },
    {
      id: "driver-start",
      title: "Start a trip",
      summary: "Starting the trip shares the bus position with students and the office.",
      steps: [
        "Open Duty. The first time, the app explains why it needs your location. Tap “Allow location”.",
        "Choose “Allow all the time” (Android) or “Always” (iPhone) so the bus stays on the map with the screen off.",
        "Check the GPS tile. It shows how exact the position is, or “No fix” while it searches.",
        "Tap “Start trip”. The badge changes to “On route” and “Sharing location” shows on the card.",
        "On Android a “Sharing bus location” notification stays while the trip runs. You can lock the phone.",
      ],
      tryHref: "/driver",
      tryLabel: "Open Duty",
    },
    {
      id: "driver-stops",
      title: "Arrive at the next stop",
      summary: "The stop list shows where to go next and how many riders wait there.",
      steps: [
        "The next stop has a “Next” badge and the distance to it.",
        "A number next to a stop is how many riders to pick up there.",
        "Within 150 m of the next stop the app moves on by itself while Duty is open.",
        "Or tap “Arrived at” and the stop name when you stop there.",
        "Tap “Navigate” for driving directions to the next stop in Google Maps.",
      ],
      tryHref: "/driver",
      tryLabel: "Open Duty",
    },
    {
      id: "driver-sos",
      title: "Report a problem (SOS)",
      summary: "Tell the transport office right away about a breakdown, traffic or an emergency.",
      steps: [
        "Tap the red “SOS · Report a problem” button under the trip card.",
        "Pick what happened: “Bus breakdown”, “Traffic jam or road blocked” or “Medical emergency or accident”.",
        "Your bus is sent with the report, and your location when the GPS has a fix.",
        "Wait for “Reported to the transport office.” If it says it was not sent, try again or call the office.",
      ],
      tryHref: "/driver",
      tryLabel: "Open Duty",
    },
    {
      id: "driver-past-stop",
      title: "Students still on board past their stop",
      summary: "The app warns you when a student did not get off at their stop.",
      steps: ["A yellow alert on the trip card lists each student, their drop stop and where the bus is now.", "Tell the conductor so they can check on the student."],
      tryHref: "/driver",
      tryLabel: "Open Duty",
    },
    {
      id: "driver-cabin-camera",
      title: "Use the cabin camera",
      summary: "The cabin camera marks students on and off the bus by face.",
      when: (ctx) => ctx.locks.faceId,
      steps: [
        "The phone cabin camera runs on the website driver console (campusfleet.vercel.app/driver) on a phone or tablet mounted at the door.",
        "The app shows the door camera counts on Duty: on board, stepped out and unregistered.",
      ],
    },
    {
      id: "driver-fuel-bill",
      title: "Add a fuel bill",
      summary: "Every refuel needs the pump bill, photographed live next to the bus.",
      steps: [
        "Open Duty and tap “Add fuel bill”. The bus is today's bus; you cannot pick another.",
        "Stand next to the bus and tap “Take a photo of the fuel bill”. Allow the camera and location the first time.",
        "Take the photo. Only a live photo works; there is no gallery.",
        "Type “Litres”, “Amount (₹)” and “Odometer (km)”. The odometer is filled in when the bus recorder knows it. The price per litre shows as you type.",
        "Tap “Save bill” within 2 minutes of the photo. You see “Bill saved” with the litres, the amount and the ₹/L.",
        "Yellow chips such as “Away from approved pumps” are warnings for the office. The bill is still saved.",
      ],
      tryHref: "/driver/fuel-bill",
      tryLabel: "Add fuel bill",
    },
    {
      id: "driver-end",
      title: "End the trip",
      summary: "End the trip at the last stop so location sharing stops.",
      steps: [
        "Tap “End trip”.",
        "Check the question “End this trip?” and tap “End trip” again.",
        "Location sharing stops and the card shows “Trip completed”.",
        "If you have another run today, it becomes the current trip.",
      ],
      tryHref: "/driver",
      tryLabel: "Open Duty",
    },
  ],
  faqs: [
    { q: "The GPS tile says “No fix”. Can I still drive?", a: "Yes, you can start the trip. The bus position is shared once the phone finds GPS. Move to open sky." },
    { q: "It says location permission is off.", a: "Tap “Open settings” on Duty and allow location for CampusFleet Staff (“Allow all the time” on Android, “Always” on iPhone). Without it students cannot see the bus." },
    { q: "There is no connection on the road.", a: "Keep driving. The app keeps the last positions on the phone and sends them when the signal is back." },
    { q: "It says “No trip assigned today”.", a: "The transport manager has not assigned you a bus for today, or your login is not linked to a driver profile. Call the transport office." },
    { q: "Can I choose a different bus or run?", a: "No. The transport manager assigns your bus and runs. The current run is picked for you and moves on when you end a trip." },
    { q: "It says “End the current run before starting the next one”.", a: "Another of your trips is still running. End it first, then start the next one." },
    { q: "The stop list moved on before I reached the stop.", a: "The app moves on when the bus is within 150 m of the next stop. Keep driving the route; the list now shows the stop after it." },
    { q: "The fuel bill says I am too far from the bus.", a: "The photo must be taken within 300 m of the bus. Walk to the bus and tap “Retake photo”." },
    { q: "The fuel bill says the photo is too old.", a: "Save the bill within 2 minutes of the photo. Tap “Retake photo” and save right away." },
    { q: "Does locking the phone stop sharing the bus?", a: "No. With “Allow all the time” / “Always” the app keeps sharing until you end the trip. If you only allowed location while using the app, keep Duty open." },
  ],
};
