/**
 * One portal per role, same URL prefix as the website (`PORTAL_OF_ROLE` in src/core/roles.ts), so a push
 * notification or link that carries a web path (e.g. `/portal/qr`) opens the same screen in the app.
 *
 * Each portal has up to 5 bottom tabs (system tab bar: Liquid Glass on iOS 26, Material on Android, sidebar on
 * iPad). A tab is a route group `(name)` with its own Stack, so screens pushed from a tab keep the tab bar and
 * keep web paths: `/portal/(home)/wallet.tsx` is `/portal/wallet`.
 */
import type { AppRole } from "@/core/roles";

export interface PortalTab {
  /** Route group folder, e.g. "(home)". */
  group: string;
  label: string;
  /** SF Symbol (iOS) and Material Symbol (Android) names, default and selected. */
  sf: { default: string; selected: string };
  md: string;
}

const T = {
  home: { label: "Home", sf: { default: "house", selected: "house.fill" }, md: "home" },
  pass: { label: "Pass", sf: { default: "qrcode", selected: "qrcode" }, md: "qr_code_2" },
  map: { label: "Map", sf: { default: "map", selected: "map.fill" }, md: "map" },
  chat: { label: "Chat", sf: { default: "bubble.left.and.bubble.right", selected: "bubble.left.and.bubble.right.fill" }, md: "chat" },
  account: { label: "Account", sf: { default: "person.crop.circle", selected: "person.crop.circle.fill" }, md: "account_circle" },
  scan: { label: "Scan", sf: { default: "qrcode.viewfinder", selected: "qrcode.viewfinder" }, md: "qr_code_scanner" },
  seats: { label: "Seats", sf: { default: "square.grid.3x3", selected: "square.grid.3x3.fill" }, md: "event_seat" },
  commute: { label: "Commute", sf: { default: "bus", selected: "bus.fill" }, md: "directions_bus" },
  schedule: { label: "Schedule", sf: { default: "calendar", selected: "calendar" }, md: "calendar_month" },
  live: { label: "Live", sf: { default: "location", selected: "location.fill" }, md: "my_location" },
  security: { label: "Security", sf: { default: "shield", selected: "shield.fill" }, md: "shield" },
} as const;

const tab = (group: string, base: (typeof T)[keyof typeof T], label?: string): PortalTab => ({ group, ...base, label: label ?? base.label });

export const PORTAL_TABS: Record<AppRole, PortalTab[]> = {
  student: [tab("(home)", T.home, "My Commute"), tab("(pass)", T.pass, "Boarding"), tab("(radar)", T.map, "Radar"), tab("(chat)", T.chat), tab("(account)", T.account)],
  teacher: [tab("(home)", T.home, "Classes"), tab("(commute)", T.commute), tab("(schedule)", T.schedule), tab("(chat)", T.chat), tab("(account)", T.account)],
  conductor: [tab("(home)", T.home, "Duty"), tab("(scan)", T.scan), tab("(seats)", T.seats), tab("(chat)", T.chat), tab("(account)", T.account)],
  driver: [tab("(home)", T.home, "Duty"), tab("(map)", T.map), tab("(chat)", T.chat), tab("(account)", T.account)],
  transport_manager: [tab("(home)", T.home), tab("(live)", T.live), tab("(security)", T.security), tab("(chat)", T.chat), tab("(account)", T.account)],
  transport_admin: [
    tab("(home)", T.home),
    tab("(live)", T.live),
    { group: "(setup)", label: "Setup", sf: { default: "slider.horizontal.3", selected: "slider.horizontal.3" }, md: "tune" },
    tab("(chat)", T.chat),
    tab("(account)", T.account),
  ],
  admin: [
    tab("(home)", T.home),
    { group: "(users)", label: "People", sf: { default: "person.2", selected: "person.2.fill" }, md: "group" },
    { group: "(maintenance)", label: "Repairs", sf: { default: "wrench.and.screwdriver", selected: "wrench.and.screwdriver.fill" }, md: "build" },
    tab("(chat)", T.chat),
    tab("(account)", T.account),
  ],
  super_admin: [
    tab("(home)", T.home),
    { group: "(campuses)", label: "Campuses", sf: { default: "building.2", selected: "building.2.fill" }, md: "apartment" },
    { group: "(trips)", label: "Trips", sf: { default: "arrow.left.arrow.right", selected: "arrow.left.arrow.right" }, md: "swap_horiz" },
    tab("(chat)", T.chat),
    tab("(account)", T.account),
  ],
  transport_engineer: [
    tab("(home)", T.home),
    { group: "(cameras)", label: "Cameras", sf: { default: "video", selected: "video.fill" }, md: "videocam" },
    { group: "(devices)", label: "Devices", sf: { default: "cpu", selected: "cpu.fill" }, md: "memory" },
    tab("(chat)", T.chat),
    tab("(account)", T.account),
  ],
  developer: [
    tab("(home)", T.home, "Errors"),
    // Bus device setup (RFID readers, door displays over USB). platform docs/DEVICE_SETUP_SPLIT.md.
    { group: "(devices)", label: "Devices", sf: { default: "cpu", selected: "cpu.fill" }, md: "memory" },
    tab("(account)", T.account),
  ],
};
