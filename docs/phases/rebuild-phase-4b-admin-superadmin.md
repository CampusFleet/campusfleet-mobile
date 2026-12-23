# Phase 4b: Administrator + Super admin (CampusFleet Staff app)

Branch `rebuild/phase-4b-admin-superadmin`. Portals `src/app/admin/**` and `src/app/super-admin/**` (not their
`(chat)` / `(account)` groups). Features in `src/features/admin/` and `src/features/super-admin/`.

## 1. Pages

| Web page | App route | Status |
|---|---|---|
| `/admin` | `admin/(home)/index.tsx` → `AdminHomeScreen` | Done. Real dashboard (web hub modules + live counts: people, open repairs, in workshop, payout details missing; campus and missing-role warnings). Replaces the legacy crew duty view. |
| `/admin/users` | `admin/(users)/users.tsx` → `AccountsScreen portal="admin"` | Done. Search, role filter, role counts, campus-gap warnings, add user, change role (only `roleChoices`/`canChangeRole` options, server reason shown when blocked), "Assign to my campus" for accounts without a campus. Tap a person for the role sheet. |
| `/admin/zones` | `admin/(home)/zones.tsx` → `ZonesScreen` | Done. Zones of the admin's campus: create/edit (code, fee, name, installments, stops checklist with search / select all, corridor, active), delete. |
| `/admin/salary` | `admin/(home)/salary.tsx` → `PayrollScreen` | Done. Stats; Staff (search, role + cycle filters, multi-select: pay selected, bulk bonus, match role rate; per-person sheet: edit pay, bonus, bank/UPI details, pay now, payslip, recent payouts); Rates (change rate, apply to everyone); Pay cycle (review, send, per-person results); History (payslip per payout). |
| `/admin/maintenance` | `admin/(maintenance)/maintenance.tsx` → `MaintenanceScreen` | Partial. Everything works (stats, search, status and bus filters, new entry, approve, complete with work photos + bill photo + payment reference, cancel). Differences: photos come from the camera only (no gallery picker in the app's dependencies); the vehicle field suggests buses already in the register instead of the full fleet list (no admin bus-list API, see §3); Excel export is "Share as CSV" through the system share sheet. |
| `/admin/audit` | `admin/(home)/audit.tsx` → `AuditScreen` | Done. Text search (debounced), role, action, IST date range, 50 per page with "Load more", before/after values. |
| `/admin/settings` | `admin/(account)/settings.tsx` | Not in this phase: the `(account)` group belongs to Phase 1 (still the legacy profile screen). |
| `/admin/help` | `admin/(home)/help.tsx` → `GuideScreen` + `features/admin/help/guide.ts` | Done. Ported from `platform/src/lib/guides/admin.ts` v6; "Try it" opens the real screen. |
| `/super-admin` | `super-admin/(home)/index.tsx` → `SuperAdminHomeScreen` | Done. Web hub modules + campuses without an administrator, campus count, upcoming trips. |
| `/super-admin/accounts` | `super-admin/(home)/accounts.tsx` → `AccountsScreen portal="super_admin"` | Done. Top roles only; promoting to Administrator without a campus asks for the campus first; campus picker per person (`/api/super-admin/user-campus`). |
| `/super-admin/approvals` | `super-admin/(home)/approvals.tsx` | Done. Redirects to `/super-admin/trips`, like the web (approvals are retired). |
| `/super-admin/campuses` | `super-admin/(campuses)/campuses.tsx` → `CampusesScreen` | Done. Stats, list, add/edit (name, code, landmark, address, map pin by tap / "Use my location" / exact lat-lng, geofence, depot bays, max buses, phone, email, active), delete (not the last campus), and "Assign administrator" per campus. The web's "City / region" field is left out: `/api/campus` ignores `city` on write (see §3). |
| `/super-admin/routes` | `super-admin/(home)/routes.tsx` → `RoutesScreen` | Partial. Create / edit / delete inter-campus corridors, add existing stops (nearest first) or new stops dropped on the map, reorder, road-snapped preview map and road distance/time (`/api/geo/directions`, editable). Missing versus the web studio: editing an existing stop's position or zone from this screen (the transport admin edits stops) and per-stop dwell minutes (2 min each, the web default). |
| `/super-admin/trips` | `super-admin/(trips)/trips.tsx` → `TripsScreen` | Done. Stats, status filter, search, trip cards (legs, convoy, held bus, crew, RSVP counts, cutoff, email counts, notes); schedule sheet with return date/time, keep-bus toggle, Smart / Full-day override, RSVP toggle, rider picker (role filter, origin-only, search), live allocation preview (route, convoy, crew, windows, override summary, warnings); edit riders (paired-leg sync, capacity check); cancel. Dates are typed `YYYY-MM-DD` with day steppers (no native date picker dependency). |
| `/super-admin/audit` | `super-admin/(home)/audit.tsx` → `AuditScreen` | Done (same screen as admin). |
| `/super-admin/settings` | `super-admin/(account)/settings.tsx` | Not in this phase: Phase 1 owns `(account)`. |
| `/super-admin/help` | `super-admin/(home)/help.tsx` → `GuideScreen` + `features/super-admin/help/guide.ts` | Done. Ported from `platform/src/lib/guides/super-admin.ts` v4. |

Summary: 15 pages in scope, 13 done, 2 partial (maintenance, inter-campus routes). The 2 settings pages belong to Phase 1.

Tabs (`PORTAL_TABS`): admin = Home, People (`(users)`), Repairs (`(maintenance)`), Chat, Account. Super admin = Home,
Campuses, Trips, Chat, Account.

## 2. API endpoints per screen

| Screen | Endpoints |
|---|---|
| Admin home | `GET /api/admin/users`, `GET /api/maintenance/requests`, `GET /api/staff/salary/admin` |
| Accounts (both) | `GET /api/admin/users`, `POST /api/admin/update-role`, `POST /api/transport-admin/users` (invite), `POST /api/super-admin/user-campus` (super admin) |
| Zones | `GET /api/admin/users` (actor campus), `GET /api/zones?includeInactive=true`, `GET /api/stops`, `POST /api/zones`, `PATCH /api/zones/:id`, `DELETE /api/zones/:id` |
| Payroll | `GET /api/staff/salary/admin`, `PUT /api/staff/salary/admin/staff-config` (pay, bonus, `SYNC_TO_BENCHMARK`), `PUT /api/staff/salary/profile` (bank/UPI), `PUT` + `POST /api/staff/salary/admin/role-defaults`, `POST /api/staff/salary/admin/disburse` (`SINGLE` / `SELECTED` / `BATCH`) |
| Maintenance | `GET` + `POST /api/maintenance/requests`, `PATCH /api/maintenance/requests/:id`, `POST /api/maintenance/upload` (multipart) |
| Audit (both) | `GET /api/audit-logs?q&role&action&from&to&cursor&limit` |
| Super admin home | `GET /api/campus`, `GET /api/admin/users`, `GET /api/super-admin/trips` |
| Campuses | `GET` / `POST` / `PATCH` / `DELETE /api/campus`, `GET /api/zones`, `GET /api/stops`, `GET /api/admin/users`, `POST /api/super-admin/user-campus` |
| Inter-campus routes | `GET` / `PUT` / `DELETE /api/super-admin/routes`, `GET /api/geo/directions` (via `fetchRoadPath`) |
| Inter-campus trips | `GET /api/super-admin/trips`, `POST /api/super-admin/trips?preview=1`, `POST /api/super-admin/trips`, `PATCH` + `DELETE /api/super-admin/trips/:tripId` |

Payroll and the audit log are kept off the on-device query cache (`meta: { persist: false }`).

## 3. Server changes needed

1. **`GET /api/campus` and `GET /api/zones` send `Cache-Control: public, s-maxage=3600`.** After an edit the CDN can
   serve an hour-old copy to the editor and everyone else. The app adds a per-request `_` query value to get fresh data.
   Fix: `private, no-store` (or `revalidateTag` on write), then the app can drop the `_` value (`fresh()` in `features/admin/api.ts`).
2. **No bus list for administrators.** `/admin/maintenance` on the web reads `buses` server-side; the app has no API an
   admin may call (`/api/transport-manager/*` and `/api/transport-admin/buses` are MANAGE/ENGINEERING only). Add e.g.
   `GET /api/maintenance/buses` (id, bus number, registration) for `[...STAFF, ...ADMIN]` so the vehicle field can offer
   the whole fleet.
3. **Campus `city` is never saved.** The web form requires "City / region", but `POST`/`PATCH /api/campus` drop `city`
   and `GET` does not return it. Either save and return it, or remove it from the web form. The app leaves it out.
4. **Payroll is not campus-scoped.** `GET /api/staff/salary/admin` returns every campus's staff to any administrator.
   Not changed by the app; flagged for the platform.
5. **Maintenance upload accepts the camera's JPEG only by MIME type.** Works as is; noted because a future gallery picker
   (HEIC on iOS) needs `image/heic` support confirmed end to end.

## 4. Reusable pieces built in this phase

In `src/features/admin/shared/` (candidates for `src/components/` at merge):

- `ui.tsx`: `Sheet` (page sheet / full screen with sticky footer and `onDismiss`), `SelectField` (sheet-based picker
  with search; applies the choice after the sheet closes so iOS alerts work), `ToggleRow`, `Chips`, `SearchInput`,
  `CheckRow`, `InfoLine`, `StatGrid` / `StatCell`, `Muted` / `Title` / `Body`, `useNotice` (inline success/error banner).
- `format.ts`: `inr`, `todayIst`, `isDay`, `isHm`, `formatDay`, `formatDateTime`, `errorText` (pure, tested).
- `PhotoCapture.tsx`: camera capture + upload + thumbnail strip with full-size viewer.
- `MapPinPicker.tsx`: tap-to-pin map with "Use my location" and exact lat/lng fields (uses `TransitMap`).
- `DateFields.tsx`: `DayField` (typed date + day steppers + min/max) and `TimeField` (24 h with 12 h hint).
- `help/GuideScreen.tsx`: renders any role's ported guide; `help/links.ts` maps web paths to portal screens.
- `audit/AuditScreen.tsx`: the audit log (transport admin can reuse it as is).
- `accounts/AccountsScreen.tsx`: works for any role that `/api/admin/users` serves (transport admin too).

## 5. For the integrator

- **Route files removed** (my portals only): `admin/(home)/{late-requests,live,map,notifications,payments,scanner,seat-map,security,users}.tsx`
  and `super-admin/(home)/{notifications,campuses,trips}.tsx`. Neither web portal has those crew/manager/alerts pages;
  `users`, `campuses` and `trips` moved to their own tab groups (same URLs).
- **New tab groups**: `admin/(users)`, `admin/(maintenance)`, `super-admin/(campuses)`, `super-admin/(trips)`
  (`PORTAL_TABS.admin` / `.super_admin` updated, 5 tabs each).
- **Legacy screens now unused**: `src/legacy/screens/admin-users.tsx`, `admin-zones.tsx`, `super-admin-campuses.tsx`,
  `super-admin-trips.tsx`. `tab-index.tsx` and `tab-notifications.tsx` are still used by other portals. Not deleted.
- `src/features/admin/audit/actions.ts` is a copy of `platform/src/lib/audit/actions.ts`; consider adding it to `sync-core`.
- `docs/CODEMAP.md` and `platform/docs/NATIVE_APPS.md` need the Phase 4b rows (not edited here: not in my ownership).
- **Metro cache across worktrees**: the worktrees share one `node_modules`, so a plain `npx expo export` here first
  bundled another worktree's `src/app` from the shared transform cache. `npx expo export --platform android --clear`
  bundles this branch correctly. CI starts clean, so it is not affected.
- Tests: `__tests__/phase-4b-admin-logic.test.ts` (role rules, CSV, payroll labels, corridor payload, trip dates,
  audit formatting, guide links) and `__tests__/phase-4b-admin-routes.test.tsx` (every owned web URL opens, ≤ 5 tabs
  with existing folders, approvals redirect, removed crew screens).
