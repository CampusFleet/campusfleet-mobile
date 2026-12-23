# Phase 4a: Transport admin (CampusFleet Staff app)

Branch `rebuild/phase-4a-transport-admin`. Every web page of `/transport-admin` has an app screen at the same URL.
Code: `src/app/transport-admin/**` (route files only) and `src/features/transport-admin/**` (screens, components,
data hooks, pure helpers). Tabs: Home, Live, **Setup** (new), Chat, Account.

## 1. Pages

| Web page | App route | Status |
|---|---|---|
| /transport-admin | `(home)/index.tsx` | Done. Today's runs, GPS live count, boarding checks (read only), daily operations menu. |
| /transport-admin/live | `(live)/live.tsx`, `(live)/live-run/[tripId].tsx` | Done. Map of buses (live / weak / offline), filter chips, runs; a run opens its live map with stops, bus GPS, counts and riders. Polls 10 s / 8 s while focused. |
| /transport-admin/shifts | `(home)/shifts.tsx` | Done. Create, edit (time change waiting for tomorrow shown), drop the pending change, switch off / delete, turn back on, show switched off, search, direction chips, "Schedule trip". The list always comes from `GET /api/shifts` after a write (web shift-delete fix: no local copy). |
| /transport-admin/trips | `(home)/trips/index.tsx`, `trips/[day]/index.tsx`, `trips/[day]/[shiftId]/index.tsx`, `trips/[day]/[shiftId]/[routeId].tsx`, `trips/run/[tripId].tsx` | Done. Dates (10 per page, Newer / Older) → shifts (readiness text, over-capacity Approve / Keep plan, live merge countdown with Undo) → routes → buses (crew, seats bar, cancel a scheduled run) → riders (list by stop or bus seat layout, rider sheet). Schedule trip (dispatch ADD); `?shiftId=` opens the form like the web link from Shifts. The web keeps the level in `?day=&shift=&route=&run=`; the app uses path segments so each level is a native back step. |
| /transport-admin/buses | `(home)/buses/index.tsx` | Partial. Add, edit with the seat map editor (presets, rows, left/right seats, back bench, tap seats to remove, teacher seats), delete / retire, put on a route, door QR, cameras (face / head count / seat check switches, interval, crew in view, tolerance, check recorder). Missing: camera live video, "Test camera" and seat marking (need a web video player; the screen says to use the website), printing posters. The web form's "Insurance expiry" field is left out because the server drops it (see §3). |
| /transport-admin/buses/[busId]/seat-qrs | `(home)/buses/[busId]/seat-qrs.tsx` | Partial. Every seat QR (same payload as the web) shown on screen; printing stays on the website (no print module in the app). |
| /transport-admin/bus-routes | `(setup)/bus-routes.tsx` | Done. Phone version of the drag board: tap a bus, then "Place here" on a route, or tap a bus on a route to replace it (same seat rule); take off a route; draft with Undo / Discard; Publish review lists "Bus X replaces Bus Y" and the "Tell riders" switch. |
| /transport-admin/routes | `(setup)/routes/index.tsx` | Partial. Campus chips, search, corridor list with stops / km / buses, inter-campus routes read only. Missing from the web Route Studio map: student walking-demand layer, fare-zone overlay, automatic stop-order suggestion and backtrack warning. |
| /transport-admin/routes/corridors/[id] | `(setup)/routes/corridors/[id].tsx` | Done. Map, stops in order (merge / zone badges), buses on the corridor (assign, unassign), today's trips, edit, delete. |
| /transport-admin/routes/corridors/create | `(setup)/routes/corridors/create.tsx` (`?routeId=` edits) | Done. Step by step: 1 name, code, campus, depot (pick, add, edit, delete depot on a map); 2 stops: add an existing stop (nearest first), new stop on the map (tap or drag the pin, name, landmark, fee zone, merge stop), edit a stop, up / down to reorder, remove, reverse; campus always last; 3 review with map and road distance / minutes from `/api/geo/directions`. Saves the same body as the web studio (`lib/corridor.ts`, tested). |
| /transport-admin/routes/locations | `(setup)/routes/locations.tsx` | Done. Campuses (read only, as on the web), gate area, campus parking with a draggable pin that starts about 150 m north of the gate (circle shows the radius, "Use my current position"), depots (area, capacity, name and place, add, delete), work out drive times. |
| /transport-admin/crew | `(home)/crew.tsx` | Done. Stats, search, Missing / Fully crewed chips, crew sheet with "now on Bus N" hints, "Also change today's runs", "What else changes", staff without a bus. |
| /transport-admin/teachers | `(home)/teachers/index.tsx`, `teachers/[userId].tsx` | Done. Search, rides / paused; per teacher route, stop, morning / evening shift, weekdays, on/off. |
| /transport-admin/classes | `(setup)/classes/index.tsx`, `classes/[classId].tsx` | Done. Search, status chips, create, edit, switch on/off, delete, advisors (add with primary, remove), shift schedule per shift and day with reset, students. |
| /transport-admin/academics/students | `(home)/academics/students/index.tsx`, `students/[studentId].tsx` | Partial. Search, chips (active, suspended, no active pass, photo missing), detail with class, stop, route, zone, emergency contact (call), RFID card when RFID boarding is on, suspend / restore, move class, replace pass photo with the phone camera. Missing: the web hides `NOT_A_STUDENT` rows server-side; `/api/client-state` does not expose that flag (see §3). |
| /transport-admin/academics/reservations | `(home)/academics/reservations.tsx` | Done. Search, status chips, cancel a confirmed reservation. |
| /transport-admin/billing | `(home)/billing.tsx` | Done. Ledger, "Needs attention" with "Check with Razorpay", zones and fees per campus (create, edit with stop selection, delete), fares and plans (switches, rates, example fare, per-stop fares, work out distances, confirm before turning the semester pass off), refunds (approve with confirm, reject with reason), wallet report and its CSV (shared through the system share sheet instead of a file download). |
| /transport-admin/salary | `(setup)/salary.tsx` | Done. Staff list (search, role and cycle chips, select several: pay selected, bonus, match role rate), staff sheet (edit pay, bonus, payout details bank / UPI with checks, pay now with the full confirmation, match role rate, recent payouts), role rates (save, apply to staff, apply to everyone), pay a cycle with results, history with payslips. |
| /transport-admin/demand | `(setup)/demand.tsx` | Done. Totals, per-route demand / needed / assigned, riders by stop, "Assign buses". |
| /transport-admin/maintenance | `(setup)/maintenance.tsx` | Done. Stats, chips, search, log a defect (bus, vehicle no., item, quantity × rate, notes, photos taken with the camera and uploaded, remarks), add work proof with photos, photo viewer. |
| /transport-admin/esp32 | `(setup)/esp32.tsx` | Done. Reader status, new readers (pair, dismiss), buses with a reader (change, unlink), pair by device ID; door cameras / gate devices (pair by MAC, key shown once, new key, revoke). Polls every 3 s while open (web 1.5 s). |
| /transport-admin/rfid | `(setup)/rfid.tsx` | Done. Cards nobody owns (assign, dismiss), students with cards (replace, unlink), type a card UID. Bus ↔ reader pairing (also on the web RFID page) is on the ESP32 screen. |
| /transport-admin/audit | `(setup)/audit.tsx` | Done. Search (debounced), role chips, action picker, date range, Load more (cursor), before / after sheet. |
| /transport-admin/system/reports | `(setup)/system/reports.tsx` | Done. Attendance, fleet and seats, fee revenue, repairs; preview and CSV through the share sheet. The repairs report uses the repair tickets (the web passes an empty list there). |
| /transport-admin/system/users | `(setup)/system/users.tsx` | Done. Search, role chips, invite (roles you may give), change role (shared `src/core/roles.ts` rules, never your own), assign a user without a campus to yours. |
| /transport-admin/settings | `(account)/settings.tsx` | Not in this phase. The web page is the common account settings (`SettingsView`), owned by Phase 1's `(account)` group. Transit settings (validation locks) are engineer-only by platform policy (`/engineer/transit`); this portal shows the boarding checks read only on Home and uses them in Help. |
| /transport-admin/help | `(home)/help.tsx` | Done. From `platform/src/lib/guides/transport-admin.ts` v7, steps worded for the phone screens; boarding steps from the live locks; bus QR task only when the bus QR check is on. |

Summary: 27 web pages. 22 Done, 4 Partial (buses, seat QRs, routes list, students), 1 owned by Phase 1 (settings).

## 2. API endpoints per screen

| Screen | Endpoints |
|---|---|
| Home, Setup, Help | `GET /api/transport-manager/fleet-live`, `GET /api/fleet/settings` |
| Live, run map | `GET /api/transport-manager/fleet-live`, `GET /api/crew/duty?tripId=` |
| Shifts | `GET/POST/PUT/DELETE /api/shifts`, `GET /api/client-state` (trip counts) |
| Trips | `GET /api/transport-admin/trips[?before=|?date=]`, `GET/POST /api/transport-admin/fleet-day`, `GET/POST /api/transport-admin/live-merges`, `GET /api/transport-admin/trips/:id/riders`, `POST /api/transport-manager/dispatch` (ADD, CANCEL) |
| Buses, seat QRs | `GET /api/client-state`, `POST/PATCH/DELETE /api/transport-admin/buses`, `PUT /api/transport-admin/buses/:id/seat-map`, `GET/PUT /api/transport-admin/buses/:id/cameras`, `POST /api/transport-manager/buses/:id/mdvr-status` |
| Crew, Bus routes board | `GET/POST /api/transport-manager/fleet-plan` (CREW, ROUTES) |
| Teachers | `GET/PUT /api/transport-manager/teacher-rides[?userId=]` |
| Reservations | `GET /api/client-state`, `POST /api/bookings/cancel` |
| Billing | `GET/POST /api/payments/approvals` (REVERIFY_RAZORPAY), `POST /api/zones`, `PATCH/DELETE /api/zones/:id`, `GET/PUT/POST /api/transport-admin/fares`, `GET/POST /api/transport-admin/wallet-refunds`, `GET /api/transport-admin/wallet-report[&format=csv]` |
| Routes, corridor, editor | `GET /api/client-state`, `PUT/DELETE /api/transport-admin/routes`, `PATCH /api/transport-admin/buses?id=`, `GET/POST/PATCH/DELETE /api/rest-zones`, `GET /api/geo/directions` |
| Locations | `GET/PATCH/POST /api/transport-admin/fleet-areas`, `GET/POST/PATCH/DELETE /api/rest-zones` |
| Demand | `GET /api/staff/route-analytics` |
| Classes | `GET/POST /api/classes`, `GET/PATCH/DELETE /api/classes/:id`, `GET /api/classes/teachers`, `POST/DELETE /api/classes/:id/teachers`, `GET /api/shifts` |
| Students | `GET /api/client-state`, `GET /api/classes`, `PATCH /api/transport-admin/students/:id/access`, `PATCH /api/students/:id/class`, `POST /api/students/:id/portrait`, photos `GET /api/biometrics/portrait/:id` (Bearer) |
| Salary | `GET /api/staff/salary/admin`, `PUT /api/staff/salary/admin/staff-config`, `PUT/POST /api/staff/salary/admin/role-defaults`, `POST /api/staff/salary/admin/disburse` (SINGLE, SELECTED, BATCH), `PUT /api/staff/salary/profile` |
| Maintenance | `GET/POST /api/maintenance/requests`, `PATCH /api/maintenance/requests/:id`, `POST /api/maintenance/upload` |
| ESP32 | `GET/DELETE /api/telematics/rfid/latest-tap`, `POST /api/telematics/devices`, `GET/POST/DELETE /api/gate/devices` |
| RFID | `GET/DELETE /api/telematics/rfid/latest-tap`, `POST /api/telematics/rfid/map` |
| Audit | `GET /api/audit-logs` |
| Reports | `GET /api/client-state`, `GET /api/payments/approvals`, `GET /api/maintenance/requests` |
| Users | `GET /api/admin/users`, `POST /api/admin/update-role`, `POST /api/transport-admin/users` |

## 3. Server changes needed

1. **Students hidden on the web are visible in the app.** `/transport-admin/academics/students` drops `students.suspended_reason = 'NOT_A_STUDENT'` rows on the server (`withoutHiddenStudents`), but `/api/client-state` (manage scope) returns them and does not expose the flag. Add the filter (or a `hidden` field) to `getClientState` for manage roles, or add `GET /api/transport-admin/students`.
2. **Bus insurance / maintenance dates are not saved.** `busInput` in `src/lib/admin/fleet.ts` has no `insuranceExpiry` / `maintenanceDueDate`, so the web form's "Insurance expiry" is silently dropped. The app leaves the field out until the API accepts it.
3. **`/api/client-state` is heavy on a phone.** It sends every student, user, trip and booking of the campus in one response and the app caches it for offline use. A paged students endpoint and a trips-of-today endpoint would cut data and the amount of personal data cached on the device.
4. Optional: `GET /api/transport-admin/wallet-report?format=csv` is shared as text; a signed short-lived download link would let the app save a real file.

## 4. Shared components and helpers others can reuse (`src/features/transport-admin/`)

- `components/FormSheet.tsx`: page-sheet modal for forms (Close, title, scrolling body, primary action, footer).
- `components/controls.tsx`: `Chips` (filter chips with counts), `SearchField`, `ToggleRow` (labelled switch with On/Off text), `KeyValue`, `OptionPicker` (searchable select in a sheet), `useFlash` (result banner, announced to screen readers), `errorText`, `usePaged` ("Show more" paging), `Steps`, `DayToggles`, `SectionHead`, `Row`.
- `components/PinPickerMap.tsx` + `.android.tsx` + `PinField.tsx`: tap / drag one pin with an optional radius circle, reference pin and context pins, typed lat/lng and "Use my current position" (MapLibre on iOS, Google on Android, like `TransitMap`).
- `components/SeatGrid.tsx` + `lib/seat-map.ts`: seat map editor and occupancy view (text labels, 44 pt seats).
- `components/Riders.tsx`: riders of a run by stop or on the seat layout, rider sheet.
- `components/Avatar.tsx`: photo with initials; loads private `/api/...` photo URLs with the Bearer token.
- `components/CameraCapture.tsx`: one photo with expo-camera at a small picture size, base64 + URI.
- `components/TripForm.tsx`, `BusForm.tsx`, `BusCamerasSheet.tsx`, `DepotForm.tsx`.
- `lib/format.ts` (IST dates, times without "Invalid Date", money, GPS freshness, CSV), `lib/fleet-board.ts`, `lib/corridor.ts`, `lib/trip-drill.ts`, `lib/audit-actions.ts`, `lib/locks.ts`.
- `api.ts`: `useClientState` + `refreshClientState` (re-read with `?fresh=1` after writes), `useAction` (mutation that invalidates what it changed). The admin and super admin portals call many of the same endpoints.

## 5. For the integrator

- `PORTAL_TABS.transport_admin` now has 5 tabs: Home, Live, Setup (`(setup)`, anchor `setup`, SF `slider.horizontal.3`, Material `tune`), Chat, Account. The tab entry is written inline because `T` has no setup icon; move it into `T` if other portals add a Setup tab.
- `/transport-admin/settings` stays the Phase 1 `(account)` screen (it is the web's account settings).
- Legacy route files left in `(home)` that are not web transport admin pages: `late-requests`, `map`, `notifications`, `payments`, `scanner`, `seat-map`, `security`. They still render `src/legacy/screens/*`. The rebuilt routes no longer use `tab-index` and `manager-fleet` for this portal. Decide at merge whether to drop those extra routes.
- Update `docs/CODEMAP.md` (rebuild status, Setup tab) and `platform/docs/NATIVE_APPS.md` (transport admin rows) from the table above; this phase may not edit them.
- Export check in the shared worktree layout: `node_modules` is a symlink shared by every worktree, and Metro's default cache (`$TMPDIR/metro-cache`) keyed by the shared paths served another worktree's `src/app` (`Unable to resolve @/features/developer/...`). Run the export with its own temp dir: `TMPDIR=/tmp/<branch>-metro npx expo export --platform android --output-dir /tmp/<branch>-export`. CI checkouts are not affected.
- New tests: `__tests__/phase-4a-transport-admin-lib.test.ts` (corridor save body, bus board, seat map, trip grouping, formatting, guide) and `__tests__/phase-4a-transport-admin-routes.test.tsx` (every web URL opens its screen; tabs ≤ 5 with folders).
