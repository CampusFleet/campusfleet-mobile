# Phase 5: transport engineer + developer (CampusFleet Staff)

Branch `rebuild/phase-5-engineer-developer`. Screens live in `src/features/engineer/` and `src/features/developer/`;
route files in `src/app/engineer/**` and `src/app/developer/**` only render them.

## 1. Pages

| Web page | App route (file) | Status |
|---|---|---|
| `/engineer` (hub) | `engineer/(home)/index.tsx` → `EngineerHomeScreen` | Done. The five web modules plus "How it works", and a live status strip (buses, position live, recorders online, new readers, new card taps, door devices online) from the module APIs. Replaces the generic ops menu. |
| `/engineer/cameras` | `engineer/(cameras)/cameras.tsx` → `CamerasScreen` | Done. Bus list with recorder status and search. |
| (web sheet `BusCamerasSheet`) | `engineer/(cameras)/cameras/[busId]/index.tsx` → `BusCamerasScreen` (app-only URL `/engineer/cameras/:busId`) | Partial. Functions per camera (face, head count, seat check), picture interval, crew in view, head count tolerance, save, "Check now" for an offline recorder: done. **Watch live** opens the HLS link from `live-url` in the system browser (`expo-web-browser`), because the app has no video player (expo-video is not installed). **Test camera** is missing: it needs a frame grabbed from an in-app player; the screen says it is on the website for now. The web's 2-minute auto-stop of the preview cannot be enforced in the browser; the screen asks the user to close it. |
| (web sheet `SeatMarkingSheet`) | `engineer/(cameras)/cameras/[busId]/seats.tsx?channel=CHn` → `SeatMarkingScreen` | Partial. Seat chips, drag-to-draw boxes, Cabin box, clear, save (`PUT …/cameras/seats`) on the **saved** empty-bus picture: done. **Taking the first or a new picture** needs a frame from live video (same reason as Test camera); the screen explains and points to the website. |
| `/engineer/data-sources` | `engineer/(home)/data-sources.tsx` → `DataSourcesScreen` | Done. Position source per bus (Auto / Recorder / GPS unit / Phone), reporting badges, recorder status, link / move a recorder (sheet), GPS/RFID ids with a link to ESP32, door camera count, 30 s refresh while focused. |
| `/engineer/esp32` | `engineer/(devices)/esp32.tsx` → `Esp32Screen` | Done. Reader heartbeat, clear heartbeat, new readers (assign bus, dismiss), paired readers (reassign, unlink with confirm), enter MAC/ID by hand, All/New/Paired filter and search, door cameras and readers (pair by MAC, device type, one-time device key with Share, rotate key, revoke with confirm, health, last seen). Polls every 3 s while focused (web 1.5 s). |
| `/engineer/rfid` | `engineer/(devices)/rfid.tsx` → `RfidScreen` | Partial. Standby when the RFID boarding check is off (link to Transit settings), reader status and reader-to-bus pairing, last tap with the student who tapped, new card taps (dismiss), enter UID by hand, All/New/Assigned filter and search: done. **Assigning a card to a student and the list of issued cards** need a student list API that does not exist (the web reads `students_full` on the server). The app calls the proposed `GET /api/telematics/rfid/students` and, while it returns 404, says so on the screen. Student photos are not shown. |
| `/engineer/transit` | `engineer/(home)/transit.tsx` → `TransitSettingsScreen` | Done. Campus / shared picker (with "leave without saving?"), campus-own vs shared notice, "Use the shared settings again", boarding checks (at least one stays on, attendance mode derived like the server), walking distance, ride time, roll call minutes, bus switch auto-approve with the decision preview, Reset to defaults, Save. Web range sliders are − / + steppers (accessible "adjustable"). |
| `/engineer/settings` | `engineer/(account)/settings.tsx` | Not in this phase: the `(account)` group is owned by Phase 1 (still the legacy profile screen here). |
| `/engineer/help` | `engineer/(home)/help.tsx` → `GuideView` + `features/engineer/guide/content.ts` | Done. Tasks with numbered steps, "Open …" to the real screen, Helpful? feedback (`POST /api/guides`), FAQs, search. Steps adapted where the app differs (live video in the browser, first seat picture on the website). Coach-mark tours are not in the app. |
| `/developer` (error inbox) | `developer/(home)/index.tsx` → `ErrorInboxScreen` | Done. Search (300 ms debounce), Open/Fixed/Ignored/All, All/Server/Browser, refresh, "Database update needed", counts, roles hit, path, last seen. `?fp=` (DEV_ERROR alert link) opens that error. |
| (web details sheet) | `developer/(home)/errors/[fingerprint].tsx` → `ErrorDetailScreen` (app-only URL `/developer/errors/:fp`) | Done. Counts, people hit, first/last seen, occurrence picker (newer/older), request, query, status, who, campus, request id, deployment, browser, request body, details, stack, server log; Mark fixed, Ignore (confirm), Reopen. The web's **Copy** is **Share** (system share sheet; no clipboard module is installed). |
| `/developer/settings` | `developer/(account)/settings.tsx` | Not in this phase: Phase 1 owns `(account)`. |
| `/developer/help` | `developer/(home)/help.tsx` → `GuideView` + `features/developer/guide.ts` | Done. |

Summary: 13 rows. Done 8, Partial 3 (bus cameras, seat marking, RFID cards), not in this phase 2 (both settings pages, Phase 1).

Tabs: engineer `Home · Cameras · Devices · Chat · Account` (`(cameras)` anchor `cameras`, `(devices)` anchor `esp32`, RFID is
reached from ESP32, Home and help); developer unchanged `Errors · Account` (help is a row on the inbox).

Note: the brief called `/engineer/esp32` "ESP32 rolling QR displays". The web page is ESP32 readers and door cameras; the app follows the web.
The ESP32 door display (rolling QR, lock `dynamicQr`) is a boarding check in Transit settings; the conductor's and transport manager's live QRs are always on.

## 2. API endpoints per screen

| Screen | Endpoints |
|---|---|
| Engineer home | `GET /api/transport-admin/data-sources`, `GET /api/telematics/rfid/latest-tap`, `GET /api/gate/devices` |
| Bus cameras list | `GET /api/transport-admin/data-sources` (campus-scoped bus list) |
| Bus cameras (one bus) | `GET`/`PUT /api/transport-admin/buses/:busId/cameras`, `GET /api/transport-manager/buses/:busId/live-url?channel=`, `POST /api/transport-manager/buses/:busId/mdvr-status` |
| Seat marking | `GET`/`PUT /api/transport-admin/buses/:busId/cameras/seats?channel=` |
| Data sources | `GET`/`PUT /api/transport-admin/data-sources`, `GET`/`POST /api/transport-manager/mdvr/devices` |
| ESP32 | `GET`/`DELETE /api/telematics/rfid/latest-tap` (`deviceId`, `clearStatus`), `POST /api/telematics/devices`, `GET`/`POST`/`DELETE /api/gate/devices`, `GET /api/transport-admin/data-sources` (campus filter) |
| RFID | `GET /api/fleet/settings` (standby), `GET`/`DELETE /api/telematics/rfid/latest-tap` (`rfidCardId`), `POST /api/telematics/rfid/map`, `POST /api/telematics/devices`, proposed `GET /api/telematics/rfid/students` |
| Transit settings | `GET`/`POST`/`DELETE /api/fleet/settings` (`campusId`) |
| Help (both) | `POST /api/guides` `{ action: "feedback" }` |
| Error inbox / detail | `GET /api/developer/errors?status=&kind=&q=&days=30`, `GET ?fp=`, `PATCH { fingerprint, status }` |

## 3. Server changes needed

1. **`GET /api/telematics/rfid/students`** (engineering read roles, campus-scoped): `{ success, students: [{ id, fullName, studentIdCode, className, department, email, rfidCardId, transportAccessSuspended }] }`, optional `?q=`. The web RFID page reads `students_full` in its server component; the app has no other way to list students, so it cannot assign cards or show issued cards. Shape is in `src/features/engineer/schemas.ts` (`rfidStudentsSchema`).
2. **Server-side camera frame** (e.g. `POST /api/transport-admin/buses/:busId/cameras/frame { channel }` → base64 JPEG grabbed from the HLS stream with ffmpeg). The web takes the frame from its own `<video>`; the app has no player. With it the app could run "Test camera" (`POST …/cameras` with `image`) and take the empty-bus picture for seat marking. The route comment says the recorder's own snapshot call does not answer, so it has to come from the stream.
3. Security notes found while reading (not blocking the app): `GET`/`DELETE /api/telematics/rfid/latest-tap` and `GET /api/telematics/devices` have **no session check** and are not campus-scoped (they return every bus, and the latest tap returns a student's name and ID). The app filters bus lists to the engineer's campuses (from data sources) before pairing, but the server should check the session and scope.

## 4. Shared components others can reuse

- `src/features/engineer/components/kit.tsx`: `Sheet` (bottom sheet on a system Modal, pinned footer, keyboard-aware), `SwitchRow` (labelled switch, whole row tappable, On/Off text), `Stepper` (− / + number with unit, accessible "adjustable"; replaces web range sliders), `Choices` (wrapping radio chips), `KeyValues`, `CardHeader`, `Lead`, `Mono`, `kitStyles`.
- `src/features/engineer/components/BusPickerSheet.tsx`: `BusChoiceList` (searchable bus radio list) and `BusPickerSheet` (with optional "enter device ID first" step in the same sheet).
- `src/features/engineer/guide/GuideView.tsx`: generic "How it works" renderer (`AppGuide` type) with search, steps, open-screen buttons, feedback, FAQs.
- `src/features/engineer/logic.ts`, `src/features/developer/logic.ts`: pure helpers (time, seat boxes, attendance mode, report text).
- `useScreenFocused()` in `src/features/engineer/api.ts`: polling only while the screen is focused.

## 5. For the integrator

- `PORTAL_TABS.transport_engineer` now has 5 tabs; the two new tab objects are written inline (the `tab()` helper only accepts the shared `T` icons). If you add `video`/`cpu` entries to `T`, switch them to `tab(...)`.
- Unused now: `src/legacy/screens/engineer-hardware.tsx` (still routed at `/engineer/hardware`, `engineer/(home)/hardware.tsx`, not a web page; delete both at cleanup) and `src/legacy/screens/developer-errors.tsx`. `engineer/(home)/notifications.tsx` still renders the legacy alerts screen.
- `/engineer/settings` and `/developer/settings` stay with Phase 1's `(account)` work.
- `npx expo export` with the shared metro cache picked up another worktree's `src/app` (`../phase-4b-admin-superadmin/src/app (require.context)`); `--clear` fixed it. Expect the same when worktrees export one after another.
- **Accident to clean up:** running `npx expo lint` installed `eslint@^9` and `eslint-config-expo@~58.0.4` into the shared `node_modules`, added them plus a `lint` script to this worktree's `package.json` / `package-lock.json`, and created `eslint.config.js`. Those three files are **not committed** (left modified/untracked in the worktree, reverting them was blocked by the session's safety check). Restore them with `git checkout -- package.json package-lock.json && rm eslint.config.js` in this worktree, and decide whether to keep the extra eslint packages in the shared `node_modules` (`npm ls` shows no missing or invalid packages; expo stayed 58.1.4).
- Update `docs/CODEMAP.md` (Phase 5 done) and `platform/docs/NATIVE_APPS.md` at merge.
