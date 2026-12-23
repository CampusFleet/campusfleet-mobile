/**
 * "How it works" for the Super Admin portal. Ported from platform/src/lib/guides/super-admin.ts (version 4);
 * button names follow the app's screens where they differ from the web.
 */
import type { Guide } from "@/features/admin/help/GuideScreen";

export const superAdminGuide: Guide = {
  title: "Welcome, Super Admin",
  intro: "Add campuses, schedule occasional inter-campus trips, manage shuttle corridors, and assign administrators.",
  welcome: [
    { title: "Campuses", body: "Add and remove campuses.", href: "/super-admin/campuses" },
    { title: "Inter-campus trips", body: "Schedule occasional campus-to-campus shuttles with automatic route and bus allocation.", href: "/super-admin/trips" },
    { title: "Inter-campus routes", body: "Connect two campuses with road-snapped shuttle corridors.", href: "/super-admin/routes" },
    { title: "Accounts", body: "Make administrators and assign each one their campus.", href: "/super-admin/accounts" },
  ],
  tasks: [
    {
      id: "add-campus",
      title: "Add a campus",
      summary: "A new campus starts empty. Its administrator sets it up.",
      steps: [
        "Open Campuses and tap “Add campus”.",
        "Enter the name and code, then tap the map (or “Use my location”) to drop the campus pin.",
        "Tap “Add campus”.",
        "Tap “Assign administrator” on the campus, or pick their campus on Accounts.",
      ],
      tryHref: "/super-admin/campuses",
      tryLabel: "Open Campuses",
    },
    {
      id: "inter-campus-trips",
      title: "Schedule an inter-campus trip",
      summary: "Assign students and teachers between two campuses; route, bus and crew are picked automatically.",
      steps: [
        "Open Inter-campus trips and tap “Schedule trip”.",
        "Pick the origin campus, destination campus, date and departure time (plus a return trip if needed).",
        "Tap “Choose riders” and select the students and teachers riding the shuttle.",
        "Check the automatic route, bus and crew, then tap “Schedule & allocate”.",
      ],
      tryHref: "/super-admin/trips",
      tryLabel: "Open Inter-campus trips",
    },
    {
      id: "inter-campus-routes",
      title: "Create an inter-campus route",
      summary: "Connect two campuses, or let inter-campus trip scheduling create a direct corridor.",
      steps: [
        "Open Inter-campus routes and tap “Create route”.",
        "Enter the corridor name and code, then choose the origin and destination campuses.",
        "Optionally add stops between the campuses: an existing stop, or a new stop dropped on the map.",
        "Tap “Save corridor”.",
      ],
      tryHref: "/super-admin/routes",
      tryLabel: "Open Inter-campus routes",
    },
    {
      id: "make-admin",
      title: "Make someone an administrator or developer",
      summary: "You give the top roles and pick each administrator's campus.",
      steps: [
        "Open Accounts and find the person. Tap them.",
        "In “Change role”, pick Administrator, Developer or Super Admin.",
        "For an Administrator, pick their campus.",
        "To take a top role away, pick Student. An administrator then gives them another role.",
      ],
      tryHref: "/super-admin/accounts",
      tryLabel: "Open Accounts",
    },
    {
      id: "give-campuses",
      title: "Assign or change a person's campus",
      summary: "Super admins and developers see all campuses. Every other role has one campus.",
      steps: [
        "Open Accounts and tap the administrator or user.",
        "Pick their campus under “Campus”.",
        "A warning lists any campus that has no administrator.",
      ],
      tryHref: "/super-admin/accounts",
      tryLabel: "Open Accounts",
    },
  ],
  faqs: [
    {
      q: "Why can't I open the admin or transport portals?",
      a: "Each role uses only its own portal. Administrators run their campuses; you give them the campuses.",
    },
    { q: "Can I change my own role?", a: "No. Nobody changes their own role. Make another super admin first if you need to hand over." },
  ],
};
