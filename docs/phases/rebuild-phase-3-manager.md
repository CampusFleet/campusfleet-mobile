# Phase 3: Transport manager (CampusFleet Staff app)

Branch `rebuild/phase-3-manager`. Portal `src/app/transport-manager/**` (not `(chat)` / `(account)`), feature folder
`src/features/transport-manager/`. Tabs unchanged: Home, Live, Security, Chat, Account (5).

## 1. Web page → app route → status

| Web page | App route file | Status |
|---|---|---|
| `/transport-manager` (hub) | `(home)/index.tsx` → `HubScreen` | Done. Modules as on the web (Security only when Face ID / All is on), boarding mode, open security alert banner (web layout banner, without its sound), plus Fee payments, Face ID metrics, Alerts and How it works. |
| `/transport-manager/live` | `(live)/live.tsx` → `LiveFleetScreen` | Done. Map (GPS live / weak / offline colours + text key), filters, run cards, tap a run or a bus pin → run screen; "Bus monitor" per run. Polls 10 s while focused. |
| `/transport-manager/buses` | `(home)/buses/index.tsx` → `BusDirectoryScreen` | Done. Stats, filters, search, recorder / voltage / signal / camera health per bus. Polls 20 s. |
| `/transport-manager/buses/[busId]` | `(home)/buses/[busId].tsx` → `BusDetailScreen` | Partial. Overview (recorder + cameras, Check now, recorder settings form, live position map, read-only roll call, crew with call buttons, today's runs, Face ID captures), Alerts (acknowledge / resolve / alert driver / evidence photos), Roster (search + status) and the seat check card: done. `?tab=`, `?date=`, `?at=` work. **Live camera** opens the HLS stream in the in-app browser (no in-app player, no "Take picture"; use a screenshot). **Recordings**: search and list work; playback opens that recording on the website, because the recordings are H.265 FLV, which the app cannot play (no video module in this build). |
| `/transport-manager/trips` | `(home)/trips.tsx` → `DispatchScreen` | Done. Day stepper, shift tabs, bus / driver / conductor pickers per run, "also on another run" warning, Save / Undo, Cancel run (confirm), Add run sheet. Server errors shown as-is. |
| `/transport-manager/combine-buses` | `(home)/combine-buses.tsx` → `CombineBusesScreen` | Done. Check attendance, Merge all (confirm), approve (confirm) / reject with reason, progressive dispatch rule and queue, merge stops list + Add merge stop (routes and stops from `/api/client-state`), history. |
| `/transport-manager/scan` | `(home)/scan.tsx` → `ScanPassScreen` (`PassScanner` without a trip) | Done. Native camera QR scan or typed ID, PREVIEW_VERIFY → photo / fee status / bus today / seat → board or "Not a match"; pass colour check on the scan button. Web's chime is replaced by haptics. |
| `/transport-manager/campus-qr` (Jan 2027) | `(home)/campus-qr.tsx` → `CampusQrScreen` | Done. "Campus check-in QR": rolling campus code (refetched at each step end), "Full screen", today's campus-QR check-ins every 5 s, empty state. Spec platform `docs/BOARDING_LAYERS.md`. |
| `/transport-manager/security` | `(security)/security.tsx` → `SecurityScreen` | Done. Stats; Seat checks (filters, proof photo with seat / person / bag boxes drawn on it, seat buttons → who is booked on the seat, Mark non-human, Resolve with kind + notes, Live camera link); Face camera (standby when Face ID is off, recent check-ins with evidence photo and GPS link, status / severity / search filters, incident cards with Alert driver / Acknowledge / Resolve + False alert). `?tab=seats|door`. Polls 30 s (web uses SSE + 30 s poll). |
| `/transport-manager/face-metrics` | `(security)/face-metrics.tsx` → `FaceMetricsScreen` | Done. Period, pilot bus ids, go / no-go checks, all stats, outcomes. |
| `/transport-manager/help` | `(home)/help.tsx` → `HelpScreen` (content `guide.ts`) | Done. Welcome cards, tasks with steps and "Try it", FAQs; Face ID items follow the boarding locks. Steps reworded where the app differs (live camera, recordings). **Can be swapped for the shared Help component** being built in parallel (`guide.ts` is plain data). |
| Fee payment approvals (web Ledger "Needs attention"; legacy `manager-payments.tsx`) | `(home)/payments.tsx` → `PaymentsScreen` | Done. Needs attention / not approved / paid / all, search, "Check with Razorpay" (REVERIFY_RAZORPAY). Manual approve / reject does not exist on the server any more. |
| Run live map (web CrewLiveMap from Live fleet; legacy `map`) | `(live)/map.tsx?tripId=` → `RunMapScreen` | Done. Route, bus, wait pins, per-stop "to board / on" counts, past-stop alerts, links to seats, scanner, wait requests, bus monitor. Without `tripId`: pick a run. |
| Run seat map + manifest (legacy `seat-map`) | `(live)/seat-map.tsx?tripId=` → `RunSeatMapScreen` | Done. Seat grid (`buildSeatRows`), passenger list with filters and search, mark boarded (optionally into a free seat) / absent, call rider. Teachers are shown, not marked (server rule). |
| Run pass scanner (legacy `scanner`) | `(live)/scanner.tsx?tripId=` → `RunScannerScreen` | Done. Same scanner with the run's trip and bus; adds "Hold seat" (roaming). |
| Run wait requests (legacy `late-requests`) | `(live)/late-requests.tsx?tripId=` → `RunWaitRequestsScreen` | Done. Wait / Decline (confirm) / Picked up, student location link. SOS is a crew action and is not offered to the manager. |
| `/transport-manager/settings` | `(account)/settings.tsx` | Not mine (Phase 1 owns `(account)`). |
| (app-only) Alerts | `(home)/notifications.tsx` | Unchanged legacy screen (not in my page list; shared notifications screen expected from Phase 1). |

Summary: 15 pages / flows, 14 Done, 1 Partial (bus detail: in-app video).

## 2. API endpoints per screen

| Screen | Endpoints |
|---|---|
| Hub | `GET /api/fleet/settings`, `GET /api/transport-manager/incidents?limit=100` |
| Live fleet | `GET /api/transport-manager/fleet-live`; directions via `fetchRoadPath` (`/api/geo/directions`) for route lines |
| Bus monitor | `GET /api/transport-manager/buses` |
| Bus detail | `GET/POST/PUT /api/transport-manager/buses/:id/mdvr-status`, `GET …/live-url?channel=`, `GET …/recordings?date=`, `GET …/seat-check`, `GET /api/conductor/roll-call?tripId=`, `PATCH /api/transport-manager/incidents/:id`, `POST …/incidents/:id/alert-driver`, `GET /api/biometrics/evidence/:id[?sighting=]` |
| Today's trips | `GET /api/transport-manager/dispatch?date=`, `POST /api/transport-manager/dispatch` (UPDATE / ADD / CANCEL) |
| Combine buses | `GET/POST /api/merges`, `GET/POST /api/merges/points`, `GET/POST /api/dispatch` (UPDATE_CONFIG), `GET /api/client-state` |
| Scan / run scanner | `POST /api/boarding/scan` (PREVIEW_VERIFY, CONFIRM_BOARDING), `POST /api/boarding/roaming` (CHECK_IN_ROAMING), `GET /api/boarding/pass-colours` |
| Campus check-in QR | `GET /api/boarding/campus-token`, `GET /api/transport-manager/campus-check-ins` |
| Security | `GET /api/transport-manager/incidents`, `GET/PATCH /api/transport-manager/seat-alerts[/:id]`, `GET …/seat-alerts/:id/seat?code=`, `GET …/seat-alerts/:id/evidence`, `GET /api/transport-manager/face-scans`, `GET …/face-scans/:id/evidence`, `POST …/incidents/:id/alert-driver`, `GET /api/fleet/settings` |
| Face ID metrics | `GET /api/biometrics/metrics?days=&busIds=` |
| Fee payments | `GET /api/payments/approvals`, `POST /api/payments/approvals` (REVERIFY_RAZORPAY) |
| Run map / seat map | `GET /api/crew/duty?tripId=`, `POST /api/crew/attendance` |
| Wait requests | `GET/PATCH /api/dispatch/halt-requests` |
| Help | `GET /api/fleet/settings` |

Private images (evidence crops, portraits served under `/api/...`) load through `apiFetch` with the token and are
kept in memory only (`meta.persist: false`), never in the offline cache.

## 3. Server changes needed

1. **Recordings playback in the app.** `recordings/play` returns an H.265 HTTPS-FLV link that phones cannot play. Either add an H.264 HLS (or MP4) playback link for a recording, or the app needs a player module (expo-video does not play FLV/H.265 either). Until then the app opens the recording on the website.
2. **Live camera in the app.** Works through the in-app browser with `hlsUrl`. An in-app player and "Take picture" need `expo-video` added to the app (package change, not allowed in this phase), and ideally a server snapshot endpoint for "Take picture".
3. **`GET /api/crew/duty?tripId=`** silently returns the *current* run when the requested trip is not today's. The app now checks `trip.id === tripId` and shows "Run not found", but the server should return `trip: null` (or 404) for an unknown/other-day `tripId` so no client can act on the wrong run.
4. **Live updates.** The web uses the SSE stream `/api/ops/stream` for security and bus events; the app polls (10–30 s, only while the screen is focused). A push to managers for new security incidents (with a ring like SOS) would replace the web's sounding banner; I did not confirm whether the server already sends it.
5. **Campus scope (observation).** `/api/merges/points` (GET, DELETE) and `/api/dispatch` (GET) are guarded only by the middleware role prefix list (`lib/security/api-access.ts`) and are not campus-scoped like `/api/merges` GET. Not an app blocker.

## 4. Components built here that other roles can reuse

All in `src/features/transport-manager/components/`:

- `kit.tsx`: `Sheet` (bottom/page sheet with footer and keyboard handling), `PickerField` (native replacement for the web `<Select>`), `ChipTabs` (scrollable section tabs for more than 4 options), `InfoTile`/`TileGrid`, `StatGrid`/`StatCell`, `BadgeRow`, `CheckRow` (checkbox), `AuthImage` (loads `/api/...` images with the session, not cached on disk).
- `FleetMap.tsx` / `FleetMap.android.tsx` (+ `fleet-map-shared.ts`): many buses coloured by GPS freshness, route line with stops and badges, wait pins, `fitAll`/`focus` handle. Same approach as `src/components/TransitMap`.
- `PassScanner.tsx`: full pass scanner (camera + typed ID, identity check, hold seat with a trip, pass colour check). Transport admin can reuse it as-is.
- `IncidentCard.tsx`, `RollCallSummary.tsx`, `RunPicker.tsx`, `channel.ts`.
- Pure logic in `logic.ts` / `format.ts` (tested in `__tests__/phase-3-manager-logic.test.ts`).

If these move to `src/components` at merge, update the imports in this folder only.

## 5. Integrator notes

- Route files moved inside the portal: `(home)/map.tsx`, `(home)/seat-map.tsx`, `(home)/scanner.tsx`, `(home)/late-requests.tsx` now live in `(live)/` (same URLs), so the run tools stay in the Live tab. New: `(home)/buses/index.tsx`, `(home)/buses/[busId].tsx`, `(home)/trips.tsx`, `(home)/combine-buses.tsx`, `(home)/scan.tsx`, `(home)/help.tsx`, `(security)/face-metrics.tsx`.
- `PORTAL_TABS.transport_manager` unchanged (Home, Live, Security, Chat, Account).
- Legacy screens no longer used by this portal: `manager-fleet.tsx`, `manager-security.tsx`, `manager-payments.tsx`, `crew-map.tsx`, `crew-seats.tsx`, `crew-scanner.tsx`, `crew-halts.tsx`, `tab-index.tsx`. All of them are still imported by the admin and transport-admin portals (Phase 4) and the crew ones by conductor/driver (Phase 2), so delete them only after those phases merge. The transport-admin and admin portals can reuse these manager screens directly (same APIs, `isManageRole`). `tab-notifications.tsx` is still used by `(home)/notifications.tsx`.
- Help: swap `HelpScreen` for the shared Help component when it lands; `guide.ts` holds the content.
- Update `docs/CODEMAP.md` (Phase 3: Done) and `platform/docs/NATIVE_APPS.md` at merge (I may not edit them).
- Tests added: `__tests__/phase-3-manager-logic.test.ts`, `__tests__/phase-3-manager-routes.test.tsx` (every manager URL opens; ≤ 5 tabs).
