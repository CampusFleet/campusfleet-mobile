/**
 * "How it works" for the admin portal. Ported from platform/src/lib/guides/admin.ts (version 6); button names
 * follow the app's screens where they differ from the web (tap a person to change a role, "Share as CSV").
 */
import type { Guide } from "./GuideScreen";

export const adminGuide: Guide = {
  title: "Welcome to admin",
  intro: "Manage accounts on your campus, set fee zones, keep the repair register and pay staff.",
  welcome: [
    { title: "Accounts and roles", body: "Find anyone who can sign in and change what they can open.", href: "/admin/users" },
    { title: "Maintenance", body: "Log repairs and defects, approve them for the workshop and close them with the bill.", href: "/admin/maintenance" },
    { title: "Staff payroll", body: "Set pay for drivers, conductors and staff, and pay a cycle.", href: "/admin/salary" },
  ],
  tasks: [
    {
      id: "change-role",
      title: "Change a user's role",
      summary: "A role decides which portal a person sees.",
      steps: [
        "Open Accounts and roles.",
        "Search by name, email or phone, or filter by role.",
        "Tap the person, then open “Change role” and pick the new role.",
        "Read the message and tap “Change role”.",
        "They get the new access the next time the app or page loads.",
      ],
      tryHref: "/admin/users",
      tryLabel: "Open Accounts and roles",
    },
    {
      id: "add-user",
      title: "Add a user",
      summary: "Create an account for a new staff member, driver, conductor or teacher.",
      steps: [
        "Open Accounts and roles and tap “Add user”.",
        "Enter the “Full name” and “Email”.",
        "Choose the “Role”. They are automatically added to your campus.",
        "Tap “Add user”.",
      ],
      tryHref: "/admin/users",
      tryLabel: "Open Accounts and roles",
    },
    {
      id: "log-maintenance",
      title: "Log a repair or defect",
      summary: "Every repair, spare part or defect goes in the maintenance register.",
      steps: [
        "Open Maintenance and tap “New entry”.",
        "Enter the “Vehicle number” and the “Item, part or task”.",
        "Add “Quantity” and “Rate (₹)”. The amount is worked out for you.",
        "Describe the defect and take photos if you have them.",
        "Tap “Save entry”. It shows as “Open”.",
      ],
      tryHref: "/admin/maintenance",
      tryLabel: "Open Maintenance",
    },
    {
      id: "complete-repair",
      title: "Approve and close a repair",
      summary: "Move a repair from open to the workshop, then mark it done with proof.",
      steps: [
        "Open Maintenance. Tap “Open” to see new entries.",
        "Tap “Approve” to send it to the workshop. It shows as “In workshop”.",
        "When the work is done, tap “Complete”.",
        "Write the “Work done”, take work photos and a photo of the bill.",
        "Tap “Mark completed”.",
      ],
      tryHref: "/admin/maintenance",
      tryLabel: "Open Maintenance",
    },
    {
      id: "fare-zones",
      title: "Set a fare zone",
      summary: "Students pay the semester fee of the zone of their boarding stop.",
      steps: [
        "Open Zones.",
        "Tap “New zone”. Enter the “Zone code”, “Semester pass price (₹)” and “Zone name”.",
        "Tick the stops that belong to the zone.",
        "Tap “Create zone”.",
      ],
      tryHref: "/admin/zones",
      tryLabel: "Open Zones",
    },
    {
      id: "payroll",
      title: "Pay staff",
      summary: "Pay drivers, conductors and staff for a pay cycle.",
      steps: [
        "Open Staff payroll.",
        "Check pay per person in “Staff” and per role in “Rates”.",
        "Open “Pay cycle”, check who is paid and how much, then tap “Send payouts” and confirm.",
        "See past payouts in “History”.",
      ],
      tryHref: "/admin/salary",
      tryLabel: "Open Staff payroll",
    },
  ],
  faqs: [
    {
      q: "Why can't I open the transport admin or manager portal?",
      a: "Each role uses only its own portal. Give the role to a transport admin or manager in Accounts and roles.",
    },
    {
      q: "I changed a role but the person still sees the old portal.",
      a: "The new role applies the next time their app or page loads. Ask them to reopen the app or sign in again.",
    },
    { q: "Can I change my own role?", a: "No. Nobody changes their own role. Ask a super admin." },
    {
      q: "The vehicle number is not in the list.",
      a: "Type the registration number by hand. The app only suggests buses that are already in the register.",
    },
    {
      q: "A repair was logged by mistake.",
      a: "Tap the cancel button on its card, then “Cancel request”. It stays in the register as “Cancelled”.",
    },
    {
      q: "How do I export the register?",
      a: "Tap “Share as CSV” on Maintenance. It shares the entries that match your current filters; open it in a spreadsheet app.",
    },
  ],
};
