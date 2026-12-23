# Phase 2: Conductor + Driver (CampusFleet Staff app)

Branch `rebuild/phase-2-crew`. Feature code: `src/features/crew/` (shared by both roles), `src/features/conductor/`,
`src/features/driver/`. Route files only render a feature screen and set the title.

## 1. Web page → app route → status

| Web page | App route (file) | Status |
|---|---|---|
| `/conductor` hub | `src/app/conductor/(home)/index.tsx` → `HubScreen` | Done. Bus/shift/route title, status + "Chart final" badges, driver name, today's runs strip, 4 rider counts, offline-queue banner, alerts card (existing `CallAlertPermissionCard`, the app's push card), roll call card (start / remind / close, live tally, buckets with call buttons, far-away / not-checked-in / head-count warnings), past-stop alerts, tools list (manifest with "Alarm on", seat map, wait requests with count, audit, Bus QR only when the policy enables it, live map, help), "Scan a pass (backup)" in the pass colour of the second. |
| `/conductor/manifest` | `conductor/(home)/manifest.tsx` → `ManifestScreen` | Done. Door camera counts, past-stop alerts, counts + load bar, departure alarm (sheet with editable message / stop), roll call card, stop and status filters, search, Board / Absent / Undo, call, "Saved offline" per rider. The "Waitlist" filter is left out: the duty payload never has waitlisted riders (web shows it as always 0). |
| `/conductor/scanner` | `conductor/(scan)/scanner.tsx` → `ScannerScreen` | Done. Camera scan (expo-camera, QR only, front/back, torch) of the signed pass; "Type code" with live search of the chart by name / ID and a free-text "Check pass"; server PREVIEW_VERIFY → face check sheet (Matches, board / ID checked, board / Hold seat / Not a match) → CONFIRM_BOARDING; departure alarm bar; pass colour strip; "Not checked in" list (tap to check without a scan); offline queue (see below). No chime sound or mute toggle: the app has no audio library installed; haptics give the feedback instead. |
| `/conductor/seat-map` | `conductor/(seats)/seat-map.tsx` → `SeatMapScreen` | Done. Real seat map (`src/lib/seat-map.ts`), teacher seats, legend with icons + words, "No seat yet" list → tap student, tap free seat to board there; seat sheet (rider, call, Mark boarded; free seat: give to a student without a seat, or open the scanner). The web's "give to a waitlisted student" uses the always-empty waitlist; the app offers the unseated riders instead. |
| `/conductor/late-requests` | `conductor/(home)/late-requests.tsx` → `WaitRequestsScreen` | Done. Wait / Can't wait / Done, hold countdown, distance from the bus, map link, call; haptic buzz on a new request while open; SOS sheet (breakdown / traffic / medical, optional note, phone position). |
| `/conductor/audit` | `conductor/(home)/audit.tsx` → `AuditScreen` | Done. Totals per method, method filter, search, per-record status/method/who/time. Pull to refresh replaces the web's Refresh button. |
| `/conductor/bus-qr` | `conductor/(home)/bus-qr.tsx` → `BusQrScreen` | Done. Only when `validationLocks.staticQr` is on (else an explanation, like the web standby screen). Live rolling code (server-minted, refetched at each step), full-screen mode, door poster and seat stickers. "Print / Download PNG" becomes: iOS share sheet (Print, Save image), Android opens the PNG in the photo viewer (print / share from there). |
| `/conductor/help` | `conductor/(home)/help.tsx` → `HelpScreen` + `features/conductor/guide.ts` | Done (self-contained; see section 5). |
| Crew live map (web header button) | `conductor/(home)/map.tsx`, `driver/(map)/map.tsx` → `CrewMapScreen` | Done. Route, bus GPS, per-stop "to board" / "on" counts, wait-request pins, show bus / whole route. |
| `/driver` | `driver/(home)/index.tsx` → `DriverHomeScreen` | Partial. Done: today's runs, trip card (bus, route, shift, registration, conductor, status), speed / on board / GPS accuracy, permission explanation card, Start trip (56 pt), Arrived at next stop (56 pt), Navigate (Google Maps), End trip with confirmation, SOS (56 pt), stop list with next / passed / distance / pickups / "can skip", past-stop alerts, background GPS broadcast, wait requests link. Missing: the phone **cabin camera** (face check at the door, `DriverGateCameraConsole`): it runs MediaPipe face landmarks in the browser and has no native equivalent in the installed packages. The app says so and shows the door camera counts instead (`/api/gate/occupancy`). |
| `/driver/help` | `driver/(home)/help.tsx` → `HelpScreen` + `features/driver/guide.ts` | Done. |
| (no web page) | `driver/(home)/late-requests.tsx` → `WaitRequestsScreen` | Kept from Phase 0 and rebuilt: the halt-request API allows drivers, and drivers are the ones who wait. |

Totals: 11 done, 1 partial (driver console: cabin camera).

### Driver background GPS (`src/features/driver/location-task.ts`, `gps-core.ts`, `useDriverGps.ts`)
- `TaskManager.defineTask` at module scope; `src/app/driver/_layout.tsx` imports the module first.
- Start on "Start trip", stop on "End trip"; also stops by itself when the duty shows the run is no longer running, and
  resumes after an app restart while the run is still IN_PROGRESS (only from the foreground, as Android requires).
- `Location.startLocationUpdatesAsync` with a foreground service ("Sharing bus location" notification, `killServiceOnDestroy: false`),
  `AutomotiveNavigation`, iOS background indicator. Works with while-in-use permission (started from the foreground);
  "all the time" / "Always" is suggested, not required.
- Explanation card before the system prompt; "Open settings" when refused or when location services are off.
- One ping per 5 s (web: 2.5 s). Offline / 5xx / 401 → queued in SQLite kv-store (max 60, 15 min, one per 5 s window),
  sent oldest first when back online, so the live fix is always the newest. 403 (not your bus) stops sharing.
- Arriving within 150 m of the next stop calls SET_STOP from the task too, so stops move on with the screen off.

### Offline scanning (conductor)
Online, every pass is checked by the server (signature, bus, class time, duplicates). Offline the HMAC cannot be
checked, so a scanned or typed code is accepted only when it points at a rider on this run's cached chart; the face
check sheet says "Offline check", and boarding is saved as a manual mark in the attendance queue
(`/api/crew/attendance` with `clientEventId` + `recordedAt`, replayed on reconnect / app focus). This grants nothing
the manifest's "Board" button does not already allow. Riders not on the chart are refused offline.

## 2. API endpoints per screen

| Screen | Endpoints |
|---|---|
| All crew screens | `GET /api/crew/duty` (poll 8 s conductor, 15 s driver, 10 s map; cached offline) |
| Hub, Manifest | `GET/POST /api/conductor/roll-call`, `GET /api/boarding/pass-colours`, `GET /api/fleet/settings` (boarding methods), `GET /api/gate/occupancy?busId=` (manifest), `POST /api/boarding/roaming` (TRIGGER_DEPARTURE_ALERT / DISMISS_ALERT) |
| Manifest, Seat map, offline scans | `POST /api/crew/attendance` (+ offline queue via `src/lib/offline-store.ts`, `src/lib/sync.ts`) |
| Scanner | `POST /api/boarding/scan` (PREVIEW_VERIFY, CONFIRM_BOARDING), `POST /api/boarding/roaming` (CHECK_IN_ROAMING, TRIGGER/DISMISS), `GET /api/boarding/pass-colours` |
| Wait requests | `PATCH /api/dispatch/halt-requests`, `POST /api/crew/sos` |
| Bus QR | `GET /api/fleet/settings`, `GET /api/boarding/rolling-token?busId=` |
| Driver console | `POST /api/crew/trip` (START / SET_STOP / END), `POST /api/telematics/live`, `POST /api/crew/sos`, `GET /api/gate/occupancy` (when Face ID is on), `GET /api/fleet/settings` |
| Help | `GET /api/fleet/settings` (hides switched-off features) |

## 3. Server changes needed

1. **Boarding methods per bus campus.** The web crew portal reads the policy of today's bus campus
   (`getAttendancePolicy({ busId })`); the app can only call `GET /api/fleet/settings`, which resolves the caller's own
   campus. Crew who drive a bus of another campus may see Bus QR / help steps of the wrong campus. Fix: add the
   resolved `validationLocks` to `GET /api/crew/duty`, or accept `?busId=` on `/api/fleet/settings`.
2. **Driver cabin camera.** To support it natively the server would need to accept a raw JPEG from the phone and do
   face detection/cropping itself (today the browser crops the face with MediaPipe before `POST /api/gate/cabin`).
   Until then it stays on the website.

## 4. Shared components built (reusable by other roles)

- `features/crew/components/Sheet.tsx`: bottom sheet (modal panel, title, scroll body, footer in thumb reach).
- `features/crew/components/Toast.tsx`: `toast(message, tone)` + `<ToastHost />` (icon-free so layouts stay testable).
- `features/crew/components/Chips.tsx`: horizontally scrolling filter chips (many options).
- `features/crew/components/Avatar.tsx`: rider photo with initials / "Check ID" fallback, passport (tall) mode.
- `features/crew/components/CrewCards.tsx`: `TodayRuns`, `PastStopAlerts`, `NoTrip`, `CallButton`, `StatGrid` (2 per row on phones), `LoadBar`.
- `features/crew/components/RollCallCard.tsx`, `SosSheet.tsx`, `CrewMapScreen.tsx`, `WaitRequestsScreen.tsx`: the
  transport manager / admin late-requests, map and seat screens (still legacy) could reuse these.
- `features/crew/help/HelpScreen.tsx` + `help/types.ts`: role guide renderer (same shape as the web guides).

## 5. For the integrator

- `PORTAL_TABS` unchanged (conductor: Duty, Scan, Seats, Chat, Account; driver: Duty, Map, Chat, Account).
- Removed routes `src/app/driver/(home)/scanner.tsx` and `seat-map.tsx`: the web driver has no scanner or seat map and
  `/api/crew/attendance` is conductor-only.
- `conductor/(home)/notifications.tsx` and `driver/(home)/notifications.tsx` still render the legacy notifications
  screen (shared, not a crew web page). `(chat)` / `(account)` untouched (Phase 1).
- Help: swap `features/crew/help/HelpScreen` for Phase 1's shared Help component when it lands; the guide objects in
  `features/conductor/guide.ts` and `features/driver/guide.ts` follow the web guide shape.
- Legacy files no longer used by crew routes: `src/legacy/screens/crew-halts.tsx`, `crew-map.tsx`, `crew-scanner.tsx`,
  `crew-seats.tsx` (still used by transport-manager / transport-admin / admin routes), `src/components/CrewDutyView.tsx`
  (only via `tab-index.tsx`, which other roles still use).
- Background GPS robustness: (a) also `import "@/features/driver/location-task"` from `src/app/_layout.tsx` so the task
  is defined even if Android relaunches the app headless before the driver layout loads; (b) on iOS the session token
  is in SecureStore with the default `WHEN_UNLOCKED` keychain access, so pings sent while the phone is locked can fail
  to read the token. They are queued and sent once the phone is unlocked; setting `keychainAccessible:
  AFTER_FIRST_UNLOCK` in `src/lib/auth.ts` would let them go out right away.
- `src/api/client.ts` drops the server's `code` field (`WRONG_BUS`, `ALREADY_BOARDED`); the scanner classifies by HTTP
  status (409 = already boarded) and shows the server's message as-is. Exposing `code` on `ApiError` would allow exact
  titles.
- Jest does not transform `lucide-react-native`, and `routes.test.tsx` loads real layouts: portal layouts must not
  import lucide (hence the icon-free `ToastHost`).
- Tests: `__tests__/phase-2-crew-derive.test.ts` (duty parsing, counts, offline overlay, search, seat model, offline
  scan matching, roll call schema), `__tests__/phase-2-crew-gps.test.ts` (throttle, queue, ping body, stop arrival).
- Update `docs/CODEMAP.md` rebuild status (Phase 2 done) and `platform/docs/NATIVE_APPS.md` at merge.
