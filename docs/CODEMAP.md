# CampusFleet mobile: code map

Read this before changing code. Plan, research and the page-by-page parity checklist live in the web repo:
`platform/docs/NATIVE_APPS.md`. Update both when you add, move or rebuild a screen.

## Rebuild status

All phases are merged (branch `rebuild/integration`). Every route renders a rebuilt screen; the Gemini-built
`src/legacy/` folder and its components are deleted. Per-phase details (page table, endpoints per screen, gaps,
server changes needed) are in `docs/phases/`.

| Phase | Roles | Feature folders | Notes |
|---|---|---|---|
| 0 | Foundation, two store apps | `src/api`, `src/navigation`, `src/core`, `src/lib/app-variant.ts` | this file |
| 1 | Student, teacher, shared screens | `features/student`, `features/teacher`, `features/shared` (chat, account, alerts, help, commute, RSVP) | `phases/rebuild-phase-1-student-teacher.md` |
| 2 | Conductor, driver (background GPS) | `features/crew`, `features/conductor`, `features/driver` | `phases/rebuild-phase-2-crew.md` |
| 3 | Transport manager | `features/transport-manager` | `phases/rebuild-phase-3-manager.md` |
| 4a | Transport admin | `features/transport-admin` | `phases/rebuild-phase-4a-transport-admin.md` |
| 4b | Administrator, super admin | `features/admin`, `features/super-admin` | `phases/rebuild-phase-4b-admin-superadmin.md` |
| 5 | Transport engineer, developer | `features/engineer`, `features/developer` | `phases/rebuild-phase-5-engineer-developer.md` |

Known partial screens (web feature missing in the app, with reason): Face ID onboarding steps (no on-device face
model), driver cabin camera, camera video playback and "Test camera" (no in-app video player; live view opens in
the browser), printing (Share instead), RFID card assignment (missing API). Full list: platform `docs/NATIVE_APPS.md`.

## App variants (two store apps, one codebase)

| | CampusFleet | CampusFleet Staff |
|---|---|---|
| `APP_VARIANT` | `student` (default) | `staff` |
| Bundle / package | `app.campusfleet.mobile` | `app.campusfleet.staff` |
| Roles (`VARIANT_ROLES`) | student, teacher | driver, conductor, transport_manager, transport_admin, admin, super_admin, transport_engineer, developer |
| Scheme / Google sign-in | `campusfleet://` / `?mode=mobile` | `campusfleet-staff://` / `?mode=staff` (web `NATIVE_CALLBACK`) |
| Extra permissions | none | background location + location foreground service (driver GPS with screen off) |
| APK asset / updater | `CampusFleet.apk` | `CampusFleet-Staff.apk` (`apkAssetName()`) |
| Firebase | `google-services.json` (secret `GOOGLE_SERVICES_JSON`) | same file once Firebase project `campusfleet-66ac8` lists `app.campusfleet.staff` (`staffGoogleServicesFile` in app.config.ts); optional override `GOOGLE_SERVICES_JSON_STAFF`. No matching file → no push in the Staff app |

- `app.config.ts` changes only what differs; static config stays in `app.json`.
- `src/lib/app-variant.ts`: `appVariant()`, `VARIANT_ROLES`, `variantForRole`, `roleFitsThisApp`, `downloadUrlFor`, `apkAssetName`.
- A role signed in to the other app gets `/wrong-app` (button to the right app, sign out). Guards in `_layout.tsx`.
- Release CI (`build-mobile.yml`) builds both APKs in a matrix and publishes one release with both.
- Local: `APP_VARIANT=staff npx expo start`.

## Layout

| Path | What it is |
|---|---|
| `src/app/_layout.tsx` | Providers (theme, updates, auth, query cache) and the root Stack. `Stack.Protected` guards: signed out → `login`; signed in → only the user's own portal. |
| `src/components/TermsGate.tsx` | Mounted in the root layout for signed-in users: blocking "accept the updated Terms" dialog (accept, delete account, contact) or a dismissible banner for a scheduled update. API hooks in `src/features/shared/terms.ts` (web: `src/lib/terms.ts`). Skipped on onboarding, which has its own required checkbox. |
| `src/lib/zone-fare.ts` | Per-trip zone fares (pure, same rules as web `src/lib/fares/zone-fare.ts`): `perTripFareRupeesSchema` (null or > ₹0 to ₹10,000, checked in `useSaveZone` before sending), `parseTripFareField`, `tripFareFieldFromPaise`, `zoneFareText` ("₹40" / "Not set"), `campusHasZoneFare`, `faresFormError`, `fareEachWayText` ("₹40 (Zone B)"), `perTripState` (OPEN / ZONE_NO_FARE / CAMPUS_OFF from `/api/students/plan` `perTripEnabled` + `campusPerTripEnabled`), `zoneNoFareText`. Used by admin `ZonesScreen`, transport admin `BillingScreen` (Zones and fees form; Fares and plans: two switches + zone fare list with inline edit, `PATCH /api/zones/[id] { perTripFareRupees }`) and student `PlanScreen`. Zone JSON: `perTripFarePaise` (admin `ZoneSchema`, transport-admin `TransitZone`). Tests `__tests__/zone-trip-fares.test.ts`. |
| `src/features/super-admin/terms/` | Super admin Terms and Conditions (web `/super-admin/terms`): `TermsScreen.tsx`, editor rules in `logic.ts` (7-day notice, one point per line), hooks `useTermsAdmin` / `usePublishTerms` / `useCancelTerms` in `features/super-admin/api.ts`. |
| `src/features/transport-admin/screens/FuelScreen.tsx` | Transport admin Fuel (web `/transport-admin/fuel`), route `transport-admin/(home)/fuel.tsx`, entry on the admin home. Overview (month cost, forecast, km/L, low km/L days, each bus's level / "No fuel sensor fitted", cost per route and zone), Events (refuels and drops; bill amount, receipt photo with `CameraCapture` → `POST …/events/:id/receipt`, note, reviewed), Prices (form + history). Loads on open and pull to refresh only (no `refetchInterval`). Hooks `useFuelSummary`, `useFuelEvents`, `useFuelPrices`, `useUpdateFuelEvent`, `useFuelReceipt`, `useSetFuelPrice` in `features/transport-admin/api.ts` (keys `taKeys.fuel*`), zod `fuel*Schema` in `schemas.ts`, words in `lib/fuel.ts` + `features/shared/fuel-words.ts` (`fuelLine`, also on the manager bus page). Bus fuel settings are edited on the website. Tests `__tests__/fuel.test.ts`. |
| `src/lib/push-targets.ts` | `pushTargetUrl(data)`: `data.url`, else by `kind` (`FUEL_DROP` + `eventId` → `/transport-admin/fuel?tab=events&event=<id>`, which opens that event). Used by `notification-links.ts`. |
| `src/app/index.tsx` | Redirects to the user's portal (`portalHref`), or `/wrong-app`. |
| `src/app/wrong-app.tsx` | Role belongs to the other store app: link to it, sign out. |
| `src/app/login.tsx`, `src/app/auth/callback.tsx` | Email OTP and Google sign-in (`campusfleet://auth/callback`). |
| `src/app/<portal>/_layout.tsx` | `PortalTabs` for the role. Portal folders = web prefixes: `portal` (student), `teacher`, `conductor`, `driver`, `transport-manager`, `transport-admin`, `admin`, `super-admin`, `engineer`, `developer`. |
| `src/app/<portal>/(<tab>)/_layout.tsx` | `TabStack`: the Stack inside one tab (`anchor` = the tab's first screen). |
| `src/app/<portal>/(<tab>)/<screen>.tsx` | A route. Its URL is the web URL: `portal/(home)/wallet.tsx` = `/portal/wallet`. Thin: sets the title and renders a screen from `src/features/`. |
| `src/app/<portal>/(chat)/chat.tsx`, `chat/[conversationId].tsx` | Shared chat (`features/shared/chat`) in every portal except developer. |
| `src/features/shared/chat/ChatThreadScreen.tsx` | WhatsApp-style thread: inverted list on `KeyboardChatScrollView`, composer in `KeyboardStickyView` (react-native-keyboard-controller; `KeyboardProvider` in the root layout), tab bar hidden (`useHideTabBar`), pill input growing to ~6 lines, "+" sheet (poll, location, saved message), optimistic "Sending" / "Not sent, tap to retry", jump to latest. Rows/grouping/day labels in `thread-rows.ts`. |
| `src/navigation/tab-bar.ts` | `useHideTabBar()` (hide the bottom tabs while a screen is focused), read by `PortalTabs`. |
| `src/app/<portal>/(account)/settings.tsx` | Shared `AccountScreen` (student and teacher add their own sections). |
| `src/app/<portal>/(home)/notifications.tsx` | Shared `NotificationsScreen` (`commuter` or `staff` inbox). |
| `src/features/<role>/` | Screens, `api.ts` (query keys + hooks), `schemas.ts` (zod), role components. |
| `src/navigation/portals.ts` | `PORTAL_TABS`: tabs per role (≤ 5; SF Symbol + Material Symbol icons). |
| `src/navigation/PortalTabs.tsx` | `NativeTabs` (system tab bar; iPad sidebar via `sidebarAdaptable`). |
| `src/navigation/TabStack.tsx` | Themed native Stack for a tab (opaque header until screens use `Screen`). |
| `src/navigation/hrefs.ts` | `portalHref(role, screen, params)`, `usePortalHref()`, `appHref(url, role)` (maps push/email/web links into the user's portal; never another role's). |
| `src/api/client.ts` | `api.get/post/put/patch/delete`, `ApiError` (`status`, `offline`), optional zod schema check. Uses `apiFetch` (Bearer token, one refresh on 401). |
| `src/api/query-client.tsx` | `queryClient`, `QueryProvider` (cache persisted per user in `expo-sqlite/kv-store`, 7 days), `clearQueryCache` (sign-out). Online state from expo-network, focus from AppState. |
| `src/core/` | Synced from the web by `npm run sync-core` (`roles.ts`, `database.types.ts`). Do not edit here. |
| `src/components/ui/` | Design system (design.md v2): `Button`, `IconButton`, `Card`, `Badge`, `Alert`, `Field`, `Input`, `Segmented`, `Stat`, `EmptyState`, and `Screen`, `QueryState`, `Skeleton`, `ListRow` (`screen.tsx`). |
| `src/components/ui/InfoTip.tsx` | `InfoTip({ text, label, helpHref? })`: ghost ⓘ `IconButton` ("About <label>", 24 pt icon, 44 pt hit target) that opens the shared `Sheet` (title = label, body = text) with a "Learn more" button to `helpHref`, default `useHelpHref()` = the signed-in portal's "How it works" screen (`/<portal>/help`, `navigation/hrefs.ts`). `info?: { text, helpHref? }` (type `InfoProp`) puts it right after the title on `features/shared/ui` `CardHeader` + `Toggle`, engineer kit `CardHeader` + `SwitchRow`, admin `shared/ui` `Title` + `ToggleRow`, transport-manager kit `Title`, transport-admin `controls` `SectionHead` + `ToggleRow`. No `info` = same layout as before. For a screen's intro line (muted body text under the title), wrap it in `WithInfo` (`<WithInfo label="<screen title>" info={{ text }}><Text>…</Text></WithInfo>`). Inside modal sheets (`Sheet`, `FormSheet`) only shorten the text: "Learn more" would open the help screen underneath the open sheet. Switch rows also get an "About …" screen reader action (`useInfoRow`), since a button nested in a switch row is not reachable. Tests `__tests__/info-tip.test.tsx`. |
| `src/constants/theme.ts` | Colour tokens (light, pure-black dark), radii, spacing, type scale (12 px floor). |
| `src/lib/auth.ts`, `auth-context.tsx` | Session in SecureStore (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, so background GPS works on a locked iPhone; not restored to other devices), OTP/Google, refresh rotation, `useAuth`. Sign-out clears offline files and the query cache. |
| Google sign-in | `src/lib/google-signin.ts` (pipeline) + `auth.ts` `signInWithGoogle()` / `signInWithGoogleBrowser()`. Android: native account picker → ID token → `POST /api/mobile/auth/google/native` (server returns `code`: `wrong_audience`, `expired`, `not_configured`, `email_not_verified`, `invalid`). Once the picker was shown, the app never opens the browser by itself: the login screen shows the reason + code and a "Use the browser instead" button. The browser opens automatically only when the picker cannot start (iOS, no native module, no Play services). Tests `__tests__/google-signin.test.ts`. |
| `src/lib/notification-links.ts` | Tap on a push opens `appHref(pushTargetUrl(data))`. Rings (roll call, SOS, bus stop) go to `RingingModal`. |
| `src/components/RingingModal.tsx` | Bus calls, WhatsApp-style: incoming (Accept / Decline, ringing vibration) → connected (timer, CampusFleet bot speaks via `expo-speech`, answers I'm in the bus / Coming / Not coming (confirmed) or "OK, going"). A tap on the lock-screen notification counts as Accept. Also the staff SOS alarm. `extractRing` decides what is a ring. |
| `modules/cf-call/` | Local native module (Android only; no-op elsewhere). `CfCallMessagingService` (priority above expo-notifications' receiver) turns bus-call pushes (`rollcall-*` / `busstop-*` with `ring`) into Android's incoming-call notification when the app is not on screen: `CallStyle` Answer / Decline, full-screen intent, ringtone looping (`FLAG_INSISTENT`) up to 45 s. All other pushes, and calls while the app is open, go to expo-notifications unchanged. `CallActivityHook` shows the app over the lock screen only while a call is open (`release()` ends it; the phone stays locked). Decline or answer marks the call handled, so the server's repeat rings are not shown again (15 min). JS: `takePendingCall`, `stopRinging`, `releaseCall`, `markCallHandled`, `canUseFullScreenIntent` (feeds the Account permission card). Android 14+ needs "full-screen notifications" allowed; without it the same call notification rings at the top of the screen. |
| `src/lib/bus-call.ts` | Bot script (English / Hindi by phone language), caller line, push data → `CallInfo`. Tests `__tests__/bus-call.test.ts`. |
| Account → Notifications | "Call me when my bus is 5 min away" (students, teachers) = `notification_preferences.arrivalCall`. |
| Sounds | `assets/sounds/cf_call.wav` (24 s iPhone ring for bus calls); iOS entitlement `usernotifications.time-sensitive` in app.json. Android rings on channel `roll-call-ring-v1`. |
| `src/lib/push.ts`, `offline-store.ts`, `sync.ts`, `updates.ts` | Push registration, offline files (cleared on sign-out), update checks (APK asset per app). |
| `src/features/driver/location-task.ts` | Background GPS task (`cf-driver-gps-v1`), registered at module scope in the root layout for the Staff app. Pings `/api/telematics/live`, offline queue in SQLite. |
| `__tests__/` | Jest (`jest-expo`, 286 tests): `hrefs`, `routes` (real route tree, guards, both apps) and per-phase logic + route tests. |
| `scripts/gen-icons.mjs`, `assets/brand/` | App icons from one mark (wide map pin + bus; "large" weight for icons and splash, "small" weight for favicon and the in-app PinBus). Writes icon, Android adaptive foreground/background/monochrome, splash and favicon for both apps (`*-staff.png`: deep indigo + amber stripe; wired in `app.config.ts`), `assets/brand/logo-mark.svg` and 512 px Play Store icons. In-app `BrandMark` / `PinBus` draw the same mark. |
| `scripts/sync-core.mjs` | Copies shared pure TS from the web repo into `src/core/`. |

## Rules

- Screens: `Screen` + `QueryState` + `useQuery` with `api.*`. No `fetch` in screens, no bare spinners, cached data stays visible offline.
- Links: `usePortalHref()` / `portalHref()`; never hard-code another role's path. Links from outside go through `appHref`.
- Students and teachers never see `tripId` / `tripCode` (show bus number, shift name, route name, stop time).
- Identity comes from the session token only; never send a `studentId`/`userId`/role the server should derive.
- 44 pt touch targets (56 pt for driver primary actions), 12 px text floor, no colour-only status.
- Short screens: a visible subtitle/description is at most one short line (≤ 90 characters) and only when useful. Explanations go behind an ⓘ (`info={{ text }}` or `InfoTip`): 1–2 sentences + "Learn more" to the role's help screen. Never hide form hints, errors, `Alert`s/warnings, `EmptyState` text or data subtitles ("Bus 4 · Seat 12"). Guard `__tests__/short-descriptions.test.ts` (scanner `scripts/short-descriptions.mjs`) fails on new string-literal `subtitle`/`description` props over 90 characters (`EmptyState` exempt); its `ALLOW_LIST` is empty since the all-portals text pass (keep it that way). The guard only sees string literals, so check strings built from variables by hand. Kept visible on purpose: the driver's location disclosure before "Allow location" (Play background-location rule), SOS and roll-call/departure-alarm sheets, money rules next to payments and zone changes, confirm-sheet consequences (Publish, Tell riders, inter-campus RSVP / keep bus), and step instructions (seat marking, "Stand on the mark · Look up at the camera · Hold still").
- Commands: `npx tsc --noEmit`, `npx jest`, `npx expo export --platform android --clear` (bundle check). CI (`verify.yml`) runs them on every branch push.
- Git worktrees that share one `node_modules` also share Metro's cache: use `--clear` (or a separate `TMPDIR`) when exporting from a worktree, or the bundle may contain another worktree's routes.

| `plugins/withReleaseSigning.js` | Release APKs signed with the CampusFleet release key from env `CF_RELEASE_*` (CI secrets `ANDROID_RELEASE_KEYSTORE_BASE64`, `ANDROID_RELEASE_KEYSTORE_PASSWORD`, `ANDROID_RELEASE_KEY_ALIAS`; the release workflow fails without them and prints the key SHA-1/SHA-256). Same key for both apps. |
| Release build speed | `build-mobile.yml`: ccache for the React Native C++ build (restored per CPU set, stats printed after the build), doc/test-only pushes skipped (`paths-ignore`), manual runs can choose `arm64-v8a` only. Default keeps 32-bit (`armeabi-v7a`) for older budget phones. |

## Over-the-air (OTA) updates

| Piece | What it does |
|---|---|
| `app.config.ts` `withUpdates` | `expo-updates` checks `https://campusfleet.vercel.app/api/ota/manifest?app=<variant>` on launch, downloads in the background, runs it on the next launch. `runtimeVersion` = native fingerprint (`fingerprint.config.js` skips version numbers). Code signing turns on when `certs/certificate.pem` exists. |
| `scripts/ci-native-config.mjs` | Writes Firebase / Maps secrets into the config identically for APK and OTA jobs (same fingerprint). |
| `build-mobile.yml` `plan` | Fingerprint per app vs `runtime-<app>.txt` on the latest APK release. Different (or manual `mode: apk`) → `build` + `release` (APKs + runtime files). Same → `ota` + `ota-index`. |
| `scripts/ota-build-update.mjs` | Expo Updates v1 manifest from `expo export` (hashes, `extra.expoClient`, optional `OTA_SIGNING_KEY` signature); files on prerelease `ota-<app>-<run>`. |
| `scripts/ota-index.mjs` | `index.json` on prerelease `ota-index` (15 newest per app). Read by platform `/api/ota/manifest`. |
| `ota-rollback.yml` | Manual: disable an app's newest update (phones fall back to the previous one or the APK's own code). |
| `src/components/OtaUpdateBanner.tsx` | "A new version is ready · Restart" when an update finished downloading; Account → About shows `· update <id>` or `· built in`. |
| Background access (`modules/cf-call` `BackgroundAccess.kt`, `CallAlertPermissionCard`, `lib/missed-calls.ts`) | Student/teacher app: asks only for notifications; after a real missed call (server `GET /api/push/missed-rings` vs rings the phone recorded natively in `CfCallMessagingService`) shows "You missed a call from your bus" with only the steps that phone still needs. Staff app: full checklist with real checks for notifications, full-screen calls and battery optimisation, plus the phone maker's Autostart list (Xiaomi/Redmi/POCO, OPPO, realme, OnePlus, vivo/iQOO, Huawei/Honor, Asus) opened directly. Staff app has `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` (one-tap system dialog); the student app opens the battery list. Shown on student, teacher, conductor and driver home and in Account until done. |
| OTA code signing | `certs/certificate.pem` (public, in the app) + GitHub secret `OTA_SIGNING_KEY` (private; backup in `~/CampusFleet-signing/ota-private-key.pem`, `/keys/` is git-ignored). Valid to Dec 2036. |
