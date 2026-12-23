# CampusFleet mobile: code map

Read this before changing code. Plan, research and the page-by-page parity checklist live in the web repo:
`campusFleet/docs/NATIVE_APPS.md`. Update both when you add, move or rebuild a screen.

## Rebuild status

| Phase | Scope | Status |
|---|---|---|
| 0 | Foundation: `src/` layout, role portals with native tabs, session guards, API client, query cache, shared core, tests | Done (branch `rebuild/phase-0`) |
| 1 | Student + teacher | Next |
| 2 | Conductor + driver | Planned |
| 3 | Transport manager | Planned |
| 4 | Transport admin, admin, super admin | Planned |
| 5 | Engineer, developer | Planned |

Until a role's phase is done, its routes render the Gemini-built screen from `src/legacy/screens/` (each route
file says so in its first line). A rebuilt screen replaces the route file's body and its legacy file is deleted.

## App variants (two store apps, one codebase)

| | CampusFleet | CampusFleet Staff |
|---|---|---|
| `APP_VARIANT` | `student` (default) | `staff` |
| Bundle / package | `app.campusfleet.mobile` | `app.campusfleet.staff` |
| Roles (`VARIANT_ROLES`) | student, teacher | driver, conductor, transport_manager, transport_admin, admin, super_admin, transport_engineer, developer |
| Scheme / Google sign-in | `campusfleet://` / `?mode=mobile` | `campusfleet-staff://` / `?mode=staff` (web `NATIVE_CALLBACK`) |
| Extra permissions | none | background location + location foreground service (driver GPS with screen off) |
| APK asset / updater | `CampusFleet.apk` | `CampusFleet-Staff.apk` (`apkAssetName()`) |
| Firebase | `google-services.json` (secret `GOOGLE_SERVICES_JSON`) | secret `GOOGLE_SERVICES_JSON_STAFF` → `GOOGLE_SERVICES_FILE_STAFF`; without it the Staff build has no push |

- `app.config.ts` changes only what differs; static config stays in `app.json`.
- `src/lib/app-variant.ts`: `appVariant()`, `VARIANT_ROLES`, `variantForRole`, `roleFitsThisApp`, `downloadUrlFor`, `apkAssetName`.
- A role signed in to the other app gets `/wrong-app` (button to the right app, sign out). Guards in `_layout.tsx`.
- Release CI (`build-mobile.yml`) builds both APKs in a matrix and publishes one release with both.
- Local: `APP_VARIANT=staff npx expo start`.

## Layout

| Path | What it is |
|---|---|
| `src/app/_layout.tsx` | Providers (theme, updates, auth, query cache) and the root Stack. `Stack.Protected` guards: signed out → `login`; signed in → only the user's own portal. |
| `src/app/index.tsx` | Redirects to the user's portal (`portalHref`), or `/wrong-app`. |
| `src/app/wrong-app.tsx` | Role belongs to the other store app: link to it, sign out. |
| `src/app/login.tsx`, `src/app/auth/callback.tsx` | Email OTP and Google sign-in (`campusfleet://auth/callback`). |
| `src/app/<portal>/_layout.tsx` | `PortalTabs` for the role. Portal folders = web prefixes: `portal` (student), `teacher`, `conductor`, `driver`, `transport-manager`, `transport-admin`, `admin`, `super-admin`, `engineer`, `developer`. |
| `src/app/<portal>/(<tab>)/_layout.tsx` | `TabStack`: the Stack inside one tab (`anchor` = the tab's first screen). |
| `src/app/<portal>/(<tab>)/<screen>.tsx` | A screen. Its URL is the web URL: `portal/(home)/wallet.tsx` = `/portal/wallet`. |
| `src/navigation/portals.ts` | `PORTAL_TABS`: tabs per role (≤ 5; SF Symbol + Material Symbol icons). |
| `src/navigation/PortalTabs.tsx` | `NativeTabs` (system tab bar; iPad sidebar via `sidebarAdaptable`). |
| `src/navigation/TabStack.tsx` | Themed native Stack for a tab (opaque header until screens use `Screen`). |
| `src/navigation/hrefs.ts` | `portalHref(role, screen, params)`, `usePortalHref()`, `appHref(url, role)` (maps push/email/web links into the user's portal; never another role's). |
| `src/api/client.ts` | `api.get/post/put/patch/delete`, `ApiError` (`status`, `offline`), optional zod schema check. Uses `apiFetch` (Bearer token, one refresh on 401). |
| `src/api/query-client.tsx` | `queryClient`, `QueryProvider` (cache persisted per user in `expo-sqlite/kv-store`, 7 days), `clearQueryCache` (sign-out). Online state from expo-network, focus from AppState. |
| `src/core/` | Synced from the web by `npm run sync-core` (`roles.ts`, `database.types.ts`). Do not edit here. |
| `src/components/ui/` | Design system (design.md v2): `Button`, `IconButton`, `Card`, `Badge`, `Alert`, `Field`, `Input`, `Segmented`, `Stat`, `EmptyState`, and `Screen`, `QueryState`, `Skeleton`, `ListRow` (`screen.tsx`). |
| `src/constants/theme.ts` | Colour tokens (light, pure-black dark), radii, spacing, type scale (12 px floor). |
| `src/lib/auth.ts`, `auth-context.tsx` | Session in SecureStore, OTP/Google, refresh rotation, `useAuth`. Sign-out clears offline files and the query cache. |
| `src/lib/notification-links.ts` | Tap on a push opens `appHref(data.url)`. Rings (roll call, SOS, bus stop) go to `RingingModal`. |
| `src/components/RingingModal.tsx` | Call-style ring overlay; `extractRing` decides what is a ring. |
| `src/lib/push.ts`, `offline-store.ts`, `sync.ts`, `updates.ts` | Push registration, offline JSON cache + queued scans, update checks (legacy; folded into the query cache per phase). |
| `src/legacy/screens/` | Gemini-built screens awaiting their phase. |
| `__tests__/` | Jest (`jest-expo`): `hrefs.test.ts`, `routes.test.tsx` (real route tree and guards, screens stubbed). |
| `scripts/sync-core.mjs` | Copies shared pure TS from the web repo into `src/core/`. |

## Rules

- Screens: `Screen` + `QueryState` + `useQuery` with `api.*`. No `fetch` in screens, no bare spinners, cached data stays visible offline.
- Links: `usePortalHref()` / `portalHref()`; never hard-code another role's path. Links from outside go through `appHref`.
- Students and teachers never see `tripId` / `tripCode` (show bus number, shift name, route name, stop time).
- Identity comes from the session token only; never send a `studentId`/`userId`/role the server should derive.
- 44 pt touch targets (56 pt for driver primary actions), 12 px text floor, no colour-only status.
- Commands: `npx tsc --noEmit`, `npx jest`, `npx expo export --platform android` (bundle check). CI (`verify.yml`) runs all three on every branch push.
