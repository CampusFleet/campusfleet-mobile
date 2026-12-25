# Phase 1: student + teacher, and the shared screens (branch `rebuild/phase-1-student-teacher`)

Every student and teacher page of the website now has a rebuilt app screen at the same path. The rebuilt screens use `Screen`, `QueryState`,
TanStack Query with zod-checked `api.*` calls, design tokens, light and pure-black dark mode, and 44 pt targets.
Screens shared by every role live in `src/features/shared/`.

## 1. Pages

| Web page | App route | Status |
|---|---|---|
| /portal (My Commute) | `portal/(home)/index.tsx` | Done. Shows the setup step (details or plan) when the student cannot ride yet. Also shows invitations, "Need the bus home?", the roll call card, the call-style alert card, today's ride (Today/Tomorrow/weekday label, bus, route, stop times, seat, conductor call), the pay-per-trip pending ride, links (Pass & fees, Wallet, Plan), Call crew and SOS. |
| /portal/onboarding | `portal/(home)/onboarding.tsx` | Partial. Details with the class cascade, home search/GPS/tap-on-map pin, pickup stops with zone and fee, live pass photo, Face ID with consent, "second look", and a phone draft all work. Missing: the web's on-device face model, which blocks the shutter until the face is framed. In the app each Face ID step is a prompted shutter press, and the server's pose and liveness checks decide. |
| /portal/plan | `portal/(home)/plan.tsx` | Done. Semester pass (Razorpay; wallet; wallet + Razorpay) and pay per trip. |
| /portal/payments | `portal/(home)/payments.tsx` | Partial. Pass validity, zone, stop, fee/paid/due, Pay and payment history all work. Missing: the "Route" row, because no student API returns `primary_route_name`, and "Print", which has no meaning on a phone. |
| /portal/wallet | `portal/(home)/wallet.tsx` | Done. Balance, kept fares, dues, pending ride, switch to pass, add money (`?amount=` prefill), refunds, history. |
| /portal/qr | `portal/(pass)/qr.tsx` | Done. Shows one card per method in `validation_locks`, "Scan my face on the bus" (bus-face-scan), and the pass as fallback. |
| /portal/qr/show | `portal/(pass)/qr/show.tsx` | Done. The signed rotating QR is refetched when its window rolls over. It shows the per-second colour from the server feed with clock offset, the live clock, photo, name, student ID and today's bus. The pass stays in the persisted cache, so it opens offline with an "offline, code may be out of date" notice. |
| /portal/qr/scan | `portal/(pass)/qr/scan.tsx` | Done. Shown only when `dynamicQr` is on (otherwise a standby screen). Uses the CameraView QR scanner, the same parser as the web, and board-self-service with GPS. |
| /portal/radar, /portal/tracker | `portal/(radar)/radar.tsx`, `tracker.tsx` | Done. Shows only the student's own bus (MapLibre `TransitMap`), Live/GPS offline/ended status, ETA to the student's stop, Show bus/stop, "Ask bus to wait" (halt with GPS) and Call conductor. |
| /portal/leave-early | `portal/(home)/leave-early.tsx` | Done. |
| /portal/settings | `portal/(account)/settings.tsx` | Done. Profile with the class cascade, home and pickup stop (zone locks, prorated upgrade from the wallet), Face ID withdraw/delete, seat preferences and partner, shift preferences, plus the shared Account sections. |
| /portal/help | `portal/(account)/help.tsx` | Done (student guide). |
| /teacher | `teacher/(home)/index.tsx` | Done. Teacher desk: today's numbers, shortcuts, classes. |
| /teacher/attendance | `teacher/(home)/attendance.tsx` | Partial. Class, status and search filters work. Missing: the stop, seat and photo that the web page reads on the server, because `/api/teacher/today-arrivals` does not return them. |
| /teacher/commute | `teacher/(commute)/commute.tsx` | Done. Uses the shared commute view in teacher mode and the RSVP card. |
| /teacher/gate-passes | `teacher/(home)/gate-passes.tsx` | Done. |
| /teacher/schedule | `teacher/(schedule)/schedule.tsx` | Done. Presets, per-day shifts, day off, apply to all classes. |
| /teacher/settings | `teacher/(account)/settings.tsx` | Partial. Profile, My bus (route, stop, shifts, days, active) and the shared sections work. Missing: the teacher's current phone, which the server does not send (see server changes). The app asks the teacher to enter the phone before saving, so an empty phone is never sent. |
| /teacher/help | `teacher/(account)/help.tsx` | Done (teacher guide). |
| /inter-campus/rsvp | `InterCampusInvites` on My Commute, Boarding, Plan and the teacher commute | Partial. Accept/decline through `/rsvp/mine` works. The emailed token link (`/inter-campus/rsvp?t=`) has no app route; see "At merge". |
| /chat | `<portal>/(chat)/chat.tsx` + `chat/[conversationId].tsx` | Done. Group list with the bus-group notice, and threads that refresh every 4 s. Threads support send, reply, react, edit/delete your own message, create and vote polls, share location and templates. Chat settings cover about, sound, mentions only and templates. |
| Alerts (bell) | `<portal>/(home)/notifications.tsx` + `AlertsBell` in the header | Done. Commuter audience, unread filter, mark read / all read, tap opens the link in the user's own portal. |

Count: 17 done, 5 partial (onboarding, payments, attendance, teacher settings, inter-campus token link).

## 2. API endpoints per screen

- My Commute: `GET /api/students/plan`, `GET /api/students/ride`, `GET /api/students/ride/live`, `GET /api/fleet/settings`, `GET /api/students/shift-preferences` (day off), `GET/POST /api/students/outgoing-seat`, `GET /api/students/roll-call/active`, `POST /api/students/roll-call/answer`, `GET/POST /api/inter-campus/rsvp/mine`, `POST /api/students/sos`, `POST /api/payments/razorpay/create-link` (RIDE_PAYMENT), `POST /api/students/payments/sync`.
- Onboarding: `GET /api/students/me?fresh=true`, `GET/POST /api/students/onboarding`, `GET /api/academic/cascade`, `GET /api/students/pickup-options`, `GET /api/geo/geocode`, `GET /api/geo/reverse-geocode`, `GET /api/biometrics/consent`, `POST /api/students/portrait`, `GET /api/biometrics/challenge`, `POST /api/biometrics/enroll-v2`, `GET /api/fleet/settings`.
- Plan: `GET/POST /api/students/plan`, `GET/POST /api/students/plan/pass`, `create-link` (pass, PASS_TOPUP), `payments/sync`.
- Pass & fees: `GET /api/students/me`, `GET /api/students/plan`, `GET /api/payments/approvals` (own rows), `create-link`, `payments/sync`.
- Wallet: `GET /api/students/wallet`, `POST /api/students/wallet/refund`, `create-link` (WALLET_TOPUP, RIDE_PAYMENT), `payments/sync`.
- Boarding: `GET /api/fleet/settings`, `POST /api/students/bus-face-scan`, `GET /api/students/pass-token`, `GET /api/students/me`, `POST /api/students/board-self-service`.
- Radar: `GET /api/students/ride`, `GET /api/students/ride/live`, `POST /api/students/ride/halt`.
- Leave early: `GET/POST/DELETE /api/students/early-departure`.
- Student Account: `GET /api/students/me`, `POST /api/users/update-profile`, `GET /api/academic/cascade`, `GET/PUT /api/students/home-location`, `GET/POST /api/students/home-location/upgrade`, `GET /api/students/pickup-options`, `GET/DELETE /api/biometrics/consent`, `GET/PUT /api/students/seat-preferences`, `GET/POST /api/students/seat-partner-requests`, `GET/PUT /api/students/shift-preferences`.
- Teacher desk: `GET /api/teacher/schedule-shift`, `GET /api/teacher/today-arrivals`, `GET /api/teacher/early-departures`.
- Attendance: `GET /api/teacher/today-arrivals`. Gate passes: `GET/PATCH /api/teacher/early-departures`. Timetable: `GET/POST /api/teacher/schedule-shift`.
- Teacher commute: `GET /api/teacher/ride`, `GET /api/teacher/ride/live`, `/api/inter-campus/rsvp/mine`. Teacher Account: `GET /api/auth/session`, `POST /api/users/update-profile`, `GET/PUT /api/teacher/ride-settings`.
- Shared Account: `GET /api/auth/session`, `GET/POST /api/users/notifications`, `DELETE /api/auth/delete-account`, plus `registerDeviceForPush` (`/api/mobile/push/register`) and the update checker (GitHub releases).
- Alerts: `GET/PATCH /api/notifications?audience=commuter`. Help: `GET /api/fleet/settings`.
- Chat: `GET /api/chat/conversations`, `GET/POST/PATCH/DELETE /api/chat/messages`, `POST /api/chat/reactions`, `POST /api/chat/polls`, `GET/PUT /api/chat/settings`.

## 3. Server changes needed

1. **Offline-valid bus pass.** The pass QR is signed per minute and accepted ±1 minute, so a cached pass is refused after about 2 minutes offline. The app shows the cached pass with an honest notice, and the conductor can still check the student in from the manifest. A day-scoped offline token, scanned with a manifest check, would make the QR itself work offline.
2. **`/api/auth/session` should return `phone`.** Without it the teacher profile cannot show the saved phone. `/api/users/update-profile` also overwrites `users.phone` with whatever is sent, empty included, which is a data-loss risk for the web too. Fix: treat a missing or empty phone as "no change".
3. **`/api/teacher/today-arrivals` labels an unknown bus `Trip <id fragment>`.** That is a trip id shown to teachers. The app replaces it with "Bus not recorded" (`safeBusLabel`); the server should never build that label. The route also reads `?teacherId=` and `?classId=` from the query and never requires a session, so anyone who knows a class id can read that class's student names, buses and boarding times. Fix: require a session, use the session id for non-admins, and check class ownership. The app sends neither parameter.
4. **Arrivals detail.** To reach web parity on attendance, today-arrivals should return stop name, seat and photo (the web page reads them on the server).
5. **Student payments.** A student API for the semester route name (`primary_route_name`) would complete Pass & fees. `GET /api/payments/approvals` works for a student's own rows, but its doc comment says staff only.
6. **Payment return.** Razorpay returns to the website, so the app confirms payments with `/api/students/payments/sync`. That route allows one check per 30 s, so a check right after paying can be skipped; the app retries after 31 s. A `callbackUrl` with the app scheme (`campusfleet://portal/...`) plus `openAuthSessionAsync` would confirm instantly through `verify-link`.
7. **Bus face scan error codes.** The API client keeps only the message, so `code`/`retry` (NO_TRIP, NO_CAMERA, NOT_ENROLLED) are not used. The app stops after 3 tries, like the web's hint.

## 4. Shared components for other roles (`src/features/shared/`)

- `AccountScreen` (props: `children` for role sections, `photoUrl`, `photoNote`, `exportExtra`, `onRefresh`). It contains profile header, theme, push status, the call-alert permission card, Android ringtone channel, test ring, email preferences, Help, Alerts, privacy notice, version and update check, data export, sign out, and delete account with typed DELETE.
- `NotificationsScreen` (`audience`: commuter | staff | all) and `AlertsBell` (header bell with unread count).
- `HelpScreen` (`guide` prop, optional `ctx`). Guide data and types are in `guides/` (`student.ts`, `teacher.ts`, `types.ts`, `boarding.ts`); other roles copy their web guide into `guides/<role>.ts`.
- Chat: `chat/ChatListScreen`, `chat/ChatThreadScreen` (`conversationId`), `chat/ChatSettingsSheet`. Routes: `(chat)/chat.tsx` + `(chat)/chat/[conversationId].tsx`.
- `InterCampusInvites` (RSVP cards), `commute/CommuteView` + `commute/api` (ride and live hooks for any rider; `rideLiveDelayMs`).
- `ui.tsx`: `CardHeader`, `InfoRows`, `Toggle`, `PickerField` (the web's select), `ChoiceList`, `Sheet`, `Avatar` / `usePhotoSource` (authed `/api/...` photos as cached data URIs), `TextArea`, `Chip`, `useNow`.
- `api.ts`: `useSessionUser`, `useBoardingPolicy`, `useInbox`, `useMarkRead`, notification prefs, `useUpdateProfile`, `useDeleteAccount`, RSVP and chat hooks. `schemas.ts`: ride, live, inbox, chat, RSVP and policy schemas.

## 5. At merge

- **Other roles' chat, alerts, account and help** still render `src/legacy/screens/tab-chat`, `tab-notifications`, `tab-profile` (and `tab-index` for some homes). Switch them to `ChatListScreen` (and add `(chat)/chat/[conversationId].tsx`), `NotificationsScreen audience="staff"`, `AccountScreen` and `HelpScreen`.
- **Legacy files no longer used by student/teacher routes:** `tab-pass`, `tab-radar`, `wallet`, `leave-early`, `onboarding`, `teacher-commute`, `teacher-gate-passes`, `teacher-schedule`. `tab-index`, `tab-chat`, `tab-notifications` and `tab-profile` are still used by other roles. `src/components/TeacherHomeView.tsx`, `InterCampusRsvpCard.tsx` and `RollCallCard.tsx` are used only by legacy screens.
- **Tabs:** the student tab "Pass" is now labelled "Boarding", as on the web. Groups are unchanged.
- **`/inter-campus/rsvp?t=`** (email link) resolves to `/inter-campus/rsvp`, which has no app route, so it shows "Not found". Add `src/app/inter-campus/rsvp.tsx` (outside my ownership) that redirects to `portalHref(role)`, where `InterCampusInvites` shows the invite. Or map the path in `appHref`.
- **API client:** `api.*` cannot send custom headers, so `upgradeZone` (needs `Idempotency-Key`) uses `apiFetch` directly in `src/features/student/api.ts`. Add `headers` to `api.*` and switch it over.
- **Metro cache across worktrees:** all worktrees share `node_modules`, and Metro's cache lives in the system temp dir. An export can pick up another worktree's `src/app` (expo-router `require.context`). Run `TMPDIR=/tmp/<branch>-metro npx expo export ... --clear` per worktree.
- **Docs:** add the screens above to `docs/CODEMAP.md` and mark Phase 1 done in `platform/docs/NATIVE_APPS.md` (both outside my ownership).

## Verification

- `npx tsc --noEmit`: clean.
- `npx jest`: 4 suites, 75 tests pass (new: `__tests__/phase-1-student-teacher-logic.test.ts`, `__tests__/phase-1-student-teacher-routes.test.tsx`).
- `TMPDIR=/tmp/p1-metro-tmp npx expo export --platform android --output-dir /tmp/rebuild-phase-1-student-teacher-export --clear`: bundle exported (9.3 MB hbc).
