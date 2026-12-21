# Tours v2 P0: admin pages for tour jobs, credits and moderation

Status: done for P0 (T1 to T7, the review fixes F1 to F5 on 2026-12-19, and
the second review fixes F1 to F3 on 2026-12-21).
Gaps G1 to G7 go to the backend lane (P1). Phase: tours v2 P0 (continuation run). Lane: `admin`.
Design: `360-tours/docs/design/2026-12-15-tours-v2-design.md`, WS0 item 6
("Admin") and WS6 P1 ("Moderation before a self-serve tour goes public").

This plan is a living document. Keep Progress, Decision Log and Outcomes
current while you work.

## Purpose

An admin of 360Ghar must be able to:

1. See every tour AI job of every user: status, type, queue, owner, tour,
   attempts, credit cost, queue wait, run time, GPU time, GPU cost and error.
   Filter by status, job type, queue, user and tour.
2. Find a user, see the user's tour credits for this month, set the user's tier
   and monthly grant, and add or take away credits with a reason.
3. Review the moderation queue of flagged tours, open a preview link, and
   approve or reject each tour.

The pages are admin only. Navigation, loading, empty and error states follow
the other admin pages. Each page has tests.

## Context

### Repository facts

- React 19 + TypeScript + Vite SPA. RTK Query is the only HTTP client
  (`src/store/api.ts`, feature modules use `api.injectEndpoints()`).
- Every API module must be imported in `src/store/index.ts`. Before this lane
  14 modules were imported. `toursAdminApi` (T2) makes 15.
- Wire types are aliases of `src/lib/api/schema.gen.ts`. Never hand-edit that
  file. Regenerate it with `npm run api:sync && npm run api:types`.
- Types live in `src/types/<domain>.ts` and are re-exported from
  `src/types/index.ts`. List query types use `QueryOf<path>`
  (`src/types/api.ts`).
- Zod schemas live in a feature `validations.ts`. Forms use React Hook Form,
  `applyServerValidation` (`src/lib/formErrors.ts`) and `<FormRootError>`.
- Shared UI: `PageHeader`, `LoadingState`, `EmptyState`, `ErrorState`,
  `ResponsiveDataTable` (pass `mobileCardRender`), `CursorPager` +
  `useCursorPagination(resetKey)`, `Badge` (variants `default`, `secondary`,
  `destructive`, `outline`).
- Display values with `src/lib/format.ts`. `formatCurrency` is INR only.
- `src/lib/statusColors.ts` maps statuses to Badge variants with maps typed
  over the generated unions.
- Navigation: `src/components/layout/navConfig.ts` (`NAV_ROUTES`) feeds the
  sidebar, the bottom nav, the command palette and the breadcrumbs.
  `SidebarContent` and `CommandPalette` pick top-level entries by name, but
  both show every child of the `Admin Tools` entry.
- Admin-only routes sit in the nested `RoleBasedRoute allowedRoles={["admin"]}`
  block of `src/App.tsx`. An agent gets `/access-denied`.
- Closest existing pattern: `src/features/flatmates/` (moderation queue with
  cursor pages, action dialog, card list).
- User search pattern: `useGetUsersQuery({ q, limit })` with `useDebounce`
  (`src/features/visits/components/VisitForm.tsx`). `Combobox` filters only
  static items, so it does not fit a server search.
- `sanitizeFetchArgs` drops `null` and `undefined` params but keeps `''`.
  The new API module must drop empty strings itself.
- Design system "Command Center" (`DESIGN.md`): dark first, flat surfaces,
  `FadeContent` page reveals, `CountUp` for KPI numbers, reduced motion rules.
- The husky pre-commit script runs typecheck, typecheck:tests, lint and test.
  In this checkout `core.hooksPath` is `.husky/_`, which does not exist, so the
  hook does not run. Run its checks by hand as gates.

### Backend contract (from `360ghar-backend/docs/openapi.json`)

Base `/api/v1`. Bearer JWT. Every route under `/admin/tours` needs the admin
role, else 403 `ADMIN_REQUIRED`. Errors are `{error: {code, message,
details?}}`. Lists are `CursorPage {items, next_cursor, has_more, limit,
total}`; the cursor is bound to the filters.

| Method and path | Query or body | Response |
| --- | --- | --- |
| `GET /admin/tours/jobs` | `status?`, `job_type?`, `user_id?` (>0), `queue?` (cpu, gpu), `tour_id?` (<=36), `cursor?`, `limit` 1-100 (default 20), `include_total?` | `CursorPage[AdminAIJob]`, newest first |
| `GET /admin/tours/jobs/{job_id}` | - | `AdminAIJob`, 404 |
| `GET /admin/tours/entitlements/{user_id}` | - | `AdminTourCreditSummary`, 404 `USER_NOT_FOUND` |
| `PUT /admin/tours/entitlements/{user_id}` | `AdminEntitlementUpdate {tier, monthly_grant?: int 0..1000000 or null}` | `TourEntitlementResponse` |
| `POST /admin/tours/credits/{user_id}/adjust` | `AdminCreditAdjust {delta: int -100000..100000, not 0; note: 3..500 chars}` | 201 `CreditLedgerEntry` |
| `GET /admin/tours/moderation` | `status` (none, flagged, approved, rejected; default flagged), `cursor?`, `limit`, `include_total?` | `CursorPage[AdminTourModerationItem]`, oldest action first |
| `POST /admin/tours/{tour_id}/moderation` | `AdminTourModerationRequest {action: flag, approve, reject; note?: 3..1000 chars}`; flag and reject need a note | `AdminTourModerationItem`, 404 `TOUR_NOT_FOUND`, 422 |

Data shapes:

- `AdminAIJob`: `id`, `job_type` (plain string; can be a type this client does
  not know), `status` (`AIJobStatus`: pending, processing, completed, failed,
  cancelled), `queue` (`AIJobQueue`: cpu, gpu), `user_id`, `tour_id?`,
  `scene_id?`, `progress`, `attempts`, `max_attempts`, `cost_credits`,
  `gpu_seconds?`, `gpu_cost_usd?`, `external_id?`, `locked_by?`,
  `error_message?`, `created_at`, `started_at?`, `completed_at?`, `run_after?`,
  `lease_until?`, `heartbeat_at?`, `queue_wait_s?`, `run_s?`.
- `AdminTourCreditSummary`: `user_id`, `tier` (`TourTier`: free, agent,
  builder, team), `monthly_grant`, `period` (YYYY-MM UTC), `balance` (can be
  negative), `used`, `refunded`, `adjusted`, `resets_at`, `costs`
  (job type to credits), `granted_by?` (null = the tier follows the role).
- `CreditLedgerEntry`: `id`, `user_id`, `delta`, `reason`
  (`CreditLedgerReason`: monthly_grant, reserve, refund, adjust), `period`,
  `job_id?`, `note?`, `created_by?`, `created_at`.
- `AdminTourModerationItem`: `tour_id`, `title`, `user_id`, `status`
  (`TourStatus`), `visibility` (`TourVisibility`), `moderation_status`,
  `moderation_note?`, `moderated_by?`, `moderated_at?`, `updated_at`.
- PUT entitlement rule (backend docstring): after the call the tier no longer
  follows the role. When the user already has this month's grant, the new
  grant applies from next month. To give credits now, use adjust.
- GPU job types fail with `not_implemented` in P0, so `gpu_seconds` and
  `gpu_cost_usd` are null in real rows.

### What the API does not offer (gaps)

- No route lists a user's ledger rows. Only the month summary and the entry
  that `adjust` returns exist.
- No admin cancel or retry of a job. `POST /ai/jobs/{id}/cancel` is scoped to
  the caller's own jobs. No retry route exists.
- No admin read path for a flagged or rejected tour. `GET /tours/{id}`,
  `/public/tours/{id}`, `/view/:id` and `/embed/:id` give 404 to every
  non-owner, admins included (`get_tour` has no admin bypass). The moderation
  item has no cover or preview URL.

### OpenAPI sync fallout (checked before this plan)

The admin copy `openapi/openapi.json` is behind the backend (45 new paths).
On existing schemas that the dashboard uses:

- `Property` and `PropertyDetail` get two optional fields (`tour_id`,
  `tour_cover_pano_url`). No change needed.
- `TypedUserNotification.type_key` gets 5 new keys: `auction_alert_match`,
  `watchlist_new_filing`, `watchlist_possession_change`,
  `watchlist_price_change`, `watchlist_stage_change`.
  `NOTIFICATION_TYPE_LABELS` in `src/features/core/notificationTypes.ts` and
  `TYPE_CATEGORY` in `src/hooks/useNotifications.ts` are both a `Record` over
  that union, so typecheck fails until both maps get the 5 keys (see D14).
- Changed operations on existing paths (tours, ai, data-hub, agent chat) are
  not called by the dashboard.

### Baseline (HEAD `1b84ffa`, 2026-12-18)

Ran in this lane before the plan; logs in
`/Users/sakshammittal/.claude-personal/projects/-Users-sakshammittal-Documents-Personal--360ghar-360ghar/97b1365b-cb9c-42d8-bb52-8c93438da179/tours-v2/lanes/admin/`:

- `npm run typecheck`: pass.
- `npm run typecheck:tests`: pass.
- `npm run lint`: pass.
- `npm test`: pass, 495 tests in 100 files.
- `npm run build`: pass (reads `VITE_API_BASE_URL` from the local `.env`).
- `npm run test:browser`: pass, 28 tests (`portal.spec.ts`, `pm.spec.ts`).
  The dev server already logs a React console error ("Encountered a script
  tag while rendering React component") and a THREE.Clock warning. The new
  browser spec must not fail on those two known messages.

## Interfaces (names are fixed; tasks must use them)

### Types: `src/types/tours.ts` (re-exported from `src/types/index.ts`)

Aliases of `components['schemas'][...]` with the generated names:
`AIJobStatus`, `AIJobType`, `AIJobQueue`, `AdminAIJob`, `TourTier`,
`AdminTourCreditSummary`, `AdminEntitlementUpdate`,
`TourEntitlementResponse`, `AdminCreditAdjust`, `CreditLedgerEntry`,
`CreditLedgerReason`, `TourModerationStatus`, `TourModerationAction`,
`TourStatus`, `TourVisibility`, `AdminTourModerationItem`,
`AdminTourModerationRequest`.
Query types: `AdminTourJobsQuery = QueryOf<'/api/v1/admin/tours/jobs'>`,
`AdminTourModerationQuery = QueryOf<'/api/v1/admin/tours/moderation'>`.
None of these names exists in `src/types/` today.

### Tag types (add to `tagTypes` in `src/store/api.ts`)

`'TourJob'`, `'TourCredits'`, `'TourModeration'`.

### API module: `src/features/tours/api/toursAdminApi.ts`

Imported in `src/store/index.ts`. Endpoints and hooks:

| Endpoint | Args | Result | Tags |
| --- | --- | --- | --- |
| `listTourJobs` (`useListTourJobsQuery`) | `AdminTourJobsQuery` | `CursorPage<AdminAIJob>` | provides `{TourJob, id}` per item + `{TourJob, 'LIST'}` |
| `getTourJob` (`useGetTourJobQuery`) | `string` job id | `AdminAIJob` | provides `{TourJob, id}` |
| `getTourCredits` (`useGetTourCreditsQuery`) | `number` user id | `AdminTourCreditSummary` | provides `{TourCredits, userId}` |
| `setTourEntitlement` (`useSetTourEntitlementMutation`) | `{userId: number; body: AdminEntitlementUpdate}` | `TourEntitlementResponse` | invalidates `{TourCredits, userId}` |
| `adjustTourCredits` (`useAdjustTourCreditsMutation`) | `{userId: number; body: AdminCreditAdjust}` | `CreditLedgerEntry` | invalidates `{TourCredits, userId}` |
| `listTourModeration` (`useListTourModerationQuery`) | `AdminTourModerationQuery` | `CursorPage<AdminTourModerationItem>` | provides `{TourModeration, tour_id}` per item + `{TourModeration, 'LIST'}` |
| `moderateTour` (`useModerateTourMutation`) | `{tourId: string; body: AdminTourModerationRequest}` | `AdminTourModerationItem` | invalidates `{TourModeration, tourId}`, `{TourModeration, 'LIST'}`, `{Property, 'LIST'}` |

Rules: list queries drop `undefined`, `null` and `''` params; default `limit`
is 20; the moderation list sends `status: 'flagged'` when no status is given;
path ids pass through `encodeURIComponent`.

### Shared helpers

- `src/lib/format.ts`:
  - `formatUsd(value, options?: { fallback?: string }): string`: en-US USD
    with 2 to 4 fraction digits (`0.0123` gives `$0.0123`, `1.5` gives
    `$1.50`); null or not finite gives the fallback (default `—`, the existing
    `DEFAULT_FALLBACK`).
  - `formatDurationSeconds(value, fallback?): string`: under 10 s one decimal
    (`4.2 s`); under 60 s whole seconds (`42 s`); under 1 h `3 min 05 s`;
    from 1 h `1 h 02 min`; null, negative or not finite gives the fallback.
- `src/lib/statusColors.ts`:
  - `getTourJobStatusColor(status)`: map typed `Record<AIJobStatus, variant>`:
    pending `outline`, processing `secondary`, completed `default`, failed
    `destructive`, cancelled `outline`; unknown gives `outline`.
  - `getTourModerationStatusColor(status)`: `Record<TourModerationStatus,
    variant>`: none `outline`, flagged `secondary`, approved `default`,
    rejected `destructive`; unknown gives `outline`.

### Feature constants: `src/features/tours/constants.ts`

- `TOUR_JOB_STATUS_LABELS: Record<AIJobStatus, string>` and
  `TOUR_JOB_STATUSES`.
- `TOUR_JOB_TYPE_LABELS: Record<AIJobType, string>` (all 21 types; GPU types
  end with " (GPU)") and `TOUR_JOB_TYPES`.
- `tourJobTypeLabel(value: string): string`: own-key lookup; an unknown type
  shows the raw string.
- `TOUR_JOB_QUEUE_LABELS: Record<AIJobQueue, string>` (`CPU`, `GPU`).
- `TOUR_TIER_LABELS: Record<TourTier, string>` and `TOUR_TIERS`.
- `CREDIT_LEDGER_REASON_LABELS: Record<CreditLedgerReason, string>`
  (`Monthly grant`, `Job reserve`, `Job refund`, `Admin adjustment`).
- `TOUR_MODERATION_STATUS_LABELS: Record<TourModerationStatus, string>`,
  `TOUR_MODERATION_QUEUE_STATUSES = ['flagged', 'rejected', 'approved']`,
  `TOUR_MODERATION_ACTION_LABELS: Record<TourModerationAction, string>`,
  `isHiddenModerationStatus(status): boolean` (flagged or rejected).
- `TOURS_WEB_ORIGIN = 'https://tours.360ghar.com'` and
  `tourPreviewUrl(tourId: string): string` gives
  `https://tours.360ghar.com/view/{encodeURIComponent(tourId)}`.
- Added in T2 (D16): `TOURS_ADMIN_PAGE_SIZE` (20), `TOUR_JOB_QUEUES`,
  `TOUR_MODERATION_ACTIONS`, `isTourJobStatus`, `isTourJobType`,
  `isTourJobQueue`.
- Added in T5 (D28): `TOUR_MODERATION_ACTION_STATUS`,
  `tourModerationActionsFor(status)`, `TOUR_STATUS_LABELS`,
  `TOUR_VISIBILITY_LABELS`.

### Validations: `src/features/tours/validations.ts`

- `tourEntitlementSchema`: `tier` in `TOUR_TIERS`; `monthly_grant` empty
  gives `null` (tier default), else a whole number 0 to 1,000,000.
  Message: "Enter a whole number from 0 to 1,000,000, or leave it empty".
- `tourCreditAdjustSchema`: `delta` whole number from -100,000 to 100,000 and
  not 0 ("Enter a whole number from -100,000 to 100,000, not 0"); `note`
  trimmed, 3 to 500 characters ("Give a reason of 3 to 500 characters").
- `tourModerationSchema`: `action` in flag, approve, reject; `note` trimmed;
  flag and reject need 3 to 1000 characters ("Give a reason of 3 to 1000
  characters"); approve accepts an empty note, else 3 to 1000.
- `toTourModerationRequest(values): AdminTourModerationRequest` omits an empty
  note.
- `tourModerateByIdSchema` (D44): `tour_id` trimmed, 1 to 36 letters,
  digits, `-` or `_` ("Enter a tour id of 1 to 36 letters, digits, - or _");
  `note` trimmed, 3 to 1000 characters (always required, because the form
  offers only flag and reject).
- Export the input and output types (`z.input` / `z.output`) for each schema.
- `ADJUST_NOTE_MAX` and `MODERATION_NOTE_MAX` are exported (the forms use them
  as `maxLength`). The other limits are local to the file (D37).

### Filter and param helpers: `src/features/tours/lib/jobFilters.ts`

- `TourJobFilters = { status?: AIJobStatus; job_type?: AIJobType; queue?:
  AIJobQueue; user_id?: number; tour_id?: string }`.
- `parseTourJobFilters(params: URLSearchParams): TourJobFilters`: drops
  unknown enum values, a user id that `parseUserIdParam` refuses, and a
  tour id that is empty or longer than 36 characters.
- `tourJobFiltersToSearchParams(filters): URLSearchParams`.
- `tourJobFiltersKey(filters): string`: stable key for `resetKey`.
- `parseUserIdParam(value: string | null | undefined): number | null`: decimal
  digits only, from 1 to `TOUR_USER_ID_MAX` (2147483647, the int4 maximum;
  D43).
- `TOUR_ID_MAX_LENGTH` (36), added in T2 (D16).

### Credit helpers: `src/features/tours/lib/credits.ts` (T4, D24)

- `formatSignedCredits(value: number): string`: `+200`, `-60`, `0`.
- `grantThisMonth(summary): number`: this month's grant row, derived as
  `balance + used - refunded - adjusted`.

### Components and pages (all under `src/features/tours/`)

- `components/TourUserPicker.tsx`: props `{ value: number | null; onChange:
  (userId: number | null) => void; label?: string; id?: string }`. Text input;
  debounced (300 ms) `useGetUsersQuery({ q, limit: 10 }, { skip: q.length < 2
  })`; result buttons "Full name · #id · role"; a typed number or `#123`
  offers "Use user #123"; a clear button.
- Jobs: `components/TourJobsFilters.tsx`, `components/tourJobColumns.tsx`
  (the function `tourJobColumns(onOpen)`, `TourJobCard` for mobile and
  `tourCreditsPath(userId)`; D20), `components/TourJobDetailDialog.tsx`,
  `pages/TourJobsPage.tsx`.
- Credits: `components/CreditSummaryCard.tsx`,
  `components/TourEntitlementForm.tsx`, `components/TourCreditAdjustForm.tsx`,
  `components/CreditLedgerPanel.tsx`, `pages/TourCreditsPage.tsx`.
- Moderation: `components/TourModerationCard.tsx` (also exports
  `TOUR_MODERATION_ACTION_VARIANTS`; D28),
  `components/TourModerationDialog.tsx`,
  `components/TourModerateByIdForm.tsx` (D44), `pages/TourModerationPage.tsx`.
- Each page has a default export and a named export (flatmates pattern).
  Each component file stays under 300 lines.

### Routes and navigation

- `src/App.tsx`, admin-only block: `/tours` redirects to `/tours/jobs`;
  `/tours/jobs`, `/tours/credits`, `/tours/credits/:userId`,
  `/tours/moderation` (lazy pages in `<ErrorBoundary>`).
- `navConfig.ts`: a child of `Admin Tools`:
  `{ name: '360 Tours', href: '/tours/jobs', icon: Orbit, children: [
  { name: 'Tour Jobs', href: '/tours/jobs', icon: Cpu },
  { name: 'Tour Credits', href: '/tours/credits', icon: Coins },
  { name: 'Tour Moderation', href: '/tours/moderation', icon: ShieldCheck } ] }`.
  The sidebar and the command palette show it with no other change.
- Jobs filters live in the URL (`/tours/jobs?user_id=5&status=failed`), so the
  credits page links to "Jobs of this user".

## Plan of work

Each task ends with its gates green and its own paths committed with explicit
paths (`git add <new paths>` first, then `git commit -m "..." -- <paths>`).
Check `git config user.email` prints `saksham1991999@gmail.com` before each
commit. Per-task gates, from the repo root:
`npm run typecheck && npm run typecheck:tests && npm run lint && npm test`.

1. **T1 Sync the backend OpenAPI.** Run `npm run api:sync && npm run
   api:types`. Add the 5 new notification labels and categories. Gates.
   Commit `openapi/openapi.json`, `src/lib/api/schema.gen.ts`,
   `src/features/core/notificationTypes.ts`, `src/hooks/useNotifications.ts`.
2. **T2 Data layer.** Types, tags, API module, store import, format helpers,
   status colors, constants, validations, job filter helpers, and their tests.
3. **T3 User picker and jobs page.** `TourUserPicker`, filters, columns,
   mobile card, detail dialog, page, tests. No route yet.
4. **T4 Credits page.** Summary, entitlement form, adjust form, ledger panel,
   page, tests. No route yet.
5. **T5 Moderation page.** Card, dialog, page, tests. No route yet.
6. **T6 Routes, navigation and browser spec.** `App.tsx`, `navConfig.ts`,
   nav tests, `tests/browser/tours.spec.ts`.
7. **T7 Lane docs and full gates.** `AGENTS.md`, `DESIGN.md`, `README.md` (if
   it lists pages), this plan; run `fullGates`; return docs notes.

## Validation

Per task: `npm run typecheck`, `npm run typecheck:tests`, `npm run lint`,
`npm test` (all must pass; the test count must not drop below the baseline
plus the new tests).

End of lane (`fullGates` plus the hook check and the browser spec):

```sh
npm run api:sync && npm run api:types
git diff --exit-code -- openapi/openapi.json src/lib/api/schema.gen.ts
npm run typecheck && npm run typecheck:tests && npm run lint && npm test && npm run build
npx playwright test tests/browser/tours.spec.ts
npm run test:browser
```

Tests added by this lane:

- `src/features/tours/__tests__/toursAdminApi.test.ts`: request shapes
  (method, path, query, body) of all 7 endpoints with a stubbed `fetch`;
  empty filters are not sent; 403 `ADMIN_REQUIRED` surfaces as an error;
  adjust and set-entitlement make `getTourCredits` fetch again; moderate makes
  `listTourModeration` fetch again.
- `src/features/tours/__tests__/validations.test.ts`,
  `src/features/tours/__tests__/constants.test.ts`,
  `src/features/tours/__tests__/jobFilters.test.ts`.
- `src/lib/__tests__/format.test.ts` and
  `src/lib/__tests__/statusColors.test.ts` (extended).
- `src/features/tours/components/__tests__/TourUserPicker.test.tsx`.
- `src/features/tours/__tests__/credits.test.ts` and
  `src/features/tours/components/__tests__/TourJobDetailDialog.test.tsx`
  (review fixes; the dialog test uses a real store and a stubbed `fetch`).
- `src/features/tours/pages/__tests__/TourJobsPage.test.tsx`,
  `TourCreditsPage.test.tsx`, `TourModerationPage.test.tsx`.
- `src/components/layout/__tests__/navConfig.test.ts` (extended).
- `src/components/reactbits/__tests__/CountUpUpdate.test.tsx` (T6, D35).
- `tests/browser/tours.spec.ts` (Playwright, mocked Supabase and API).

### NOT-RUN (cannot run in this lane)

- Pages against a live backend with a real admin account: no local backend
  with admin data and Supabase auth in this lane, and hosted calls are not
  allowed. Covered by request-shape tests and the mocked browser spec.
- Visual review of the dark and light themes by a person: the browser spec
  writes screenshots to `artifacts/screenshots/` (git-ignored) and checks
  headings, overflow and the role guard, but a person must look at them.
- Preview of a flagged or rejected tour: the backend has no admin read path
  (gap G3). The card shows a disabled control, not a link (D39). No test
  asserts that the preview opens.
- Real GPU seconds and GPU cost values: GPU jobs fail with `not_implemented`
  in P0. Tests use fixture numbers and null.
- Full credit ledger history: no list endpoint (gap G1).
- GitHub CI run: no push in this build.

### Gaps to report to the backend lane (P1)

- G1: `GET /admin/tours/credits/{user_id}/ledger` (CursorPage of
  `CreditLedgerEntry`) for the full ledger.
- G2: admin cancel and retry of any user's job (for example
  `POST /admin/tours/jobs/{job_id}/cancel` and `.../retry`).
- G3: an admin read path for a hidden tour (an admin bypass in `get_tour`, or
  `GET /admin/tours/{tour_id}` with scenes) and a cover or preview URL in
  `AdminTourModerationItem`.
- G4: the owner name or contact in `AdminTourModerationItem` and
  `AdminAIJob` (today only `user_id`).
- G5: the stored grant of the entitlement in `AdminTourCreditSummary`
  (`monthly_grant` of `tour_entitlements`: null for the tier default, or a
  number), or the default grant of each tier. Today the summary gives only
  the effective grant, so the form cannot show if an admin set the grant
  (D40).
- G6 (second review F1, D43): the `user_id` path and query parameters of
  `/admin/tours/*` have no upper limit (only `gt=0` on the jobs filter).
  `ai_jobs.user_id` and `tour_entitlements.user_id` are `INTEGER`, so
  `GET /admin/tours/jobs?user_id=9876543210` fails with 500. The reviewer
  reproduced the DataError "integer out of range" with a SQLAlchemy probe on
  the local test database; this lane did not run a backend. Add
  `le=2147483647` (a 422 instead of a 500).
  `users.id` is `BIGINT`, so the entitlement and adjust routes give 404
  `USER_NOT_FOUND` for such an id before they touch the `INTEGER` columns.
- G7 (second review F2, D44): nothing in P0 flags a tour. `flag_tour` in
  `app/services/tour/moderation.py` has no caller; only the admin POST
  writes moderation state. The Flagged tab fills only from admin actions
  until a user report route or the vision check calls `flag_tour`.
- Backend note (not a gap today): the moderation item has no actor kind for
  `moderated_by`. The card shows "by admin #n" (D31). If a later phase lets
  users flag tours, the item must tell an admin action from a user flag.

## Progress

- [x] 2026-12-18 Plan written. Baseline gates recorded (see Context): all
  six pass at `1b84ffa`.
- [x] 2026-12-18 T1 Sync the backend OpenAPI. `openapi/openapi.json` is a
  copy of the backend file at `360ghar-backend` `ce183a2`. `schema.gen.ts`
  has `/api/v1/admin/tours/jobs` and `AdminAIJob`. The 5 new notification
  keys are in both maps (D14). Gates: typecheck, typecheck:tests, lint and
  test pass (495 tests in 100 files, no test change).
- [x] 2026-12-18 T2 Data layer. `src/types/tours.ts` (17 aliases, 2 query
  types), tags `TourJob`, `TourCredits`, `TourModeration`,
  `src/features/tours/api/toursAdminApi.ts` (7 endpoints, imported in
  `src/store/index.ts`), `formatUsd`, `formatDurationSeconds`, the 2 color
  getters, `constants.ts`, `validations.ts`, `lib/jobFilters.ts`. Tests: 4 new
  files in `src/features/tours/__tests__/` and extended `format.test.ts` and
  `statusColors.test.ts`. A check with the invalidation tags removed made both
  refetch tests fail. Gates: typecheck, typecheck:tests, lint and test pass
  (586 tests in 104 files). Logs: `tours-v2/lanes/admin/t2_*.log`.
- [x] 2026-12-18 T3 User picker and jobs page. In `src/features/tours/`:
  `components/TourUserPicker.tsx`, `TourJobsFilters.tsx`,
  `tourJobColumns.tsx` (columns + `TourJobCard`), `TourJobDetailDialog.tsx`,
  `pages/TourJobsPage.tsx` (no route yet; T6 adds it). Tests:
  `components/__tests__/TourUserPicker.test.tsx` (5) and
  `pages/__tests__/TourJobsPage.test.tsx` (7). A check with the pager reset
  key removed, the search delay set to 0, and the error preview not
  truncated made one test fail for each change. Gates: typecheck,
  typecheck:tests, lint and test pass (598 tests in 106 files). Logs:
  `tours-v2/lanes/admin/t3_*.log`. While other lanes loaded the machine
  (load average up to 49), 5 earlier test runs
  (`t3_test_loaded_run1.log` to `run5`) failed only with vitest worker
  start timeouts or 5 s test timeouts in files that T3 did not change. Every
  test that started in those runs passed, except those timeouts. The final
  `npm test` ran at load 3.4.
- [x] 2026-12-19 T4 Credits page. In `src/features/tours/`:
  `components/CreditSummaryCard.tsx`, `TourEntitlementForm.tsx`,
  `TourCreditAdjustForm.tsx`, `CreditLedgerPanel.tsx`,
  `pages/TourCreditsPage.tsx` (no route yet; T6 adds `/tours/credits` and
  `/tours/credits/:userId`), and `lib/credits.ts` (`formatSignedCredits`,
  `grantThisMonth`). `FormRootError` takes `formState` only (D27). Tests:
  `pages/__tests__/TourCreditsPage.test.tsx` (10). A check with the
  `key={userId}` removed and with the grant row read from
  `summary.monthly_grant` made one test fail for each change. Gates:
  typecheck, typecheck:tests, lint and test pass (608 tests in 107 files).
  Logs: `tours-v2/lanes/admin/t4_*.log`.
- [x] 2026-12-19 T5 Moderation page. In `src/features/tours/`:
  `components/TourModerationCard.tsx`, `TourModerationDialog.tsx`,
  `pages/TourModerationPage.tsx` (no route yet; T6 adds
  `/tours/moderation`), and 4 additive exports in `constants.ts` (D28).
  Tests: `pages/__tests__/TourModerationPage.test.tsx` (13) and 2 more in
  `__tests__/constants.test.ts`. A check with the pager reset key removed,
  with a fixed dialog key, with the raw form values as the body, and with
  `none` as the default status made 1, 1, 1 and 4 tests fail. Gates:
  typecheck, typecheck:tests, lint and test pass (623 tests in 108 files).
  Logs: `tours-v2/lanes/admin/t5_*.log`.
- [x] 2026-12-19 T6 Routes, navigation and browser spec. `src/App.tsx`: 3 lazy
  pages; in the admin-only block `/tours` redirects to `/tours/jobs`, and
  `/tours/jobs`, `/tours/credits`, `/tours/credits/:userId` and
  `/tours/moderation` each render in `<ErrorBoundary>`. `navConfig.ts`: the
  "360 Tours" group is the last child of `Admin Tools` (D33).
  `TourCreditsPage` gives explicit crumbs for a user (D34). `CountUp` stops
  its spring at a new value (D35). Tests: `navConfig.test.ts` (+3),
  `TourCreditsPage.test.tsx` (+1),
  `src/components/reactbits/__tests__/CountUpUpdate.test.tsx` (1) and
  `tests/browser/tours.spec.ts` (7, D36). A check with the two `jump` calls
  removed from `CountUp` made the CountUp test and the motion browser test
  fail. Gates: typecheck, typecheck:tests, lint and test pass (628 tests in
  109 files). `npx playwright test tests/browser/tours.spec.ts`: 7 pass.
  `npm run test:browser`: 35 pass (28 baseline + 7). Logs:
  `tours-v2/lanes/admin/t6_*.log`. Screenshots:
  `artifacts/screenshots/tours-*.png` (git-ignored; a person must still look
  at them).
- [x] 2026-12-19 T7 Lane docs and full gates. Code cleanup in `b627712`
  (D37): unused exports dropped, stale comment fixed, `CreditSummaryCard`
  hint markup and empty job-cost state, +1 test. Docs: `AGENTS.md` (15 API
  modules in both places, `tours/` in the Project Tree, the 2 new format
  helpers), `DESIGN.md` (per-page row for 360 Tours, catalog counts; D38),
  `README.md` (a "360 Tours (Admin Only)" section and the endpoints line),
  this plan (Interfaces, D37, D38, Outcomes, docs notes). Full gates at
  `b627712` with the docs edits in the tree, all pass (see Outcomes). Logs:
  `tours-v2/lanes/admin/t7_*.log` (`t7_summary.log` has the order, times and
  exit codes).
- [x] 2026-12-19 Review fixes. An independent review of `ec69c6c..16f601b`
  reported F1 to F5; all five were real. `47d1bce` F1 (D39), `7526327` F2
  and F4 (D40, D42), `3d1014e` F3 and F5 (D41, D42). Tests: +2 files
  (`credits.test.ts`, `TourJobDetailDialog.test.tsx`), more cases in
  `constants.test.ts`, `TourModerationPage.test.tsx`,
  `TourCreditsPage.test.tsx` and `TourJobsPage.test.tsx`. Mutation checks
  (each change made, run, then restored): F4 the `-0` test failed before the
  fix; F2 without the confirm branch, 1 test failed; F3 without
  `refetchOnMountOrArgChange`, 2 tests failed, and without the polling, 1
  failed; F5 without the `debouncedTourId !== typedTourId` guard, 2 tests
  failed, and without the sync from the URL, 1 failed. Full gates pass (see
  Outcomes). Logs: `tours-v2/lanes/admin/fix_*.log`. The repo pre-commit
  hook did not run on commit (Husky is not the git hooks path in this
  clone), so every gate ran by hand.
- [x] 2026-12-21 Second review fixes. An independent review of
  `ec69c6c..0db1794` reported F1 to F3; all three were real (F1 with one
  detail changed: `users.id` is `BIGINT`, so only the jobs filter gives 500;
  the credits routes give 404). `6fc5566` F1 (D43), `18c2ab2` F3 (D45),
  `710b448` F2 (D44), `4b39daa` the tour id rule of the by-id form
  (D44). Before the fixes, `npm run api:sync && npm run
  api:types` gave no diff. Tests: new cases in `jobFilters.test.ts`,
  `TourUserPicker.test.tsx`, `TourCreditsPage.test.tsx`, `TourModerationPage.test.tsx`,
  `TourJobsPage.test.tsx` and `validations.test.ts`; the browser spec checks
  that the by-id form shows. Mutation checks (each change made, run, then
  restored): F1 without the int4 cap, 8 tests failed; F3 without the
  later-page branch, 2 moderation tests failed and 1 jobs test failed; F2
  without the tab switch and the 404 branch, 3 tests failed; the old tour
  id rule, 4 tests failed (`.`, `..`, `a%2Fb`). Full gates
  pass (see Outcomes). Logs: `tours-v2/lanes/admin/fix2_*.log`.

## Decision Log

- D1 (2026-12-18) Navigation: put "360 Tours" as a child group of
  `Admin Tools`. Reason: `SidebarContent` and `CommandPalette` pick top-level
  entries by name but show every `Admin Tools` child, so only `navConfig.ts`
  changes. The role filter (`roles: ['admin']` on `Admin Tools`) hides it from
  agents.
- D2 No cancel or retry buttons on the jobs page. Reason: the admin API has
  neither (gap G2). The detail dialog states that only the owner can cancel.
- D3 Ledger: the credits page shows the month breakdown from
  `AdminTourCreditSummary` (grant, used, refunded, adjusted, balance) and the
  `CreditLedgerEntry` rows that `adjust` returns in this browser session,
  labelled "Adjustments in this session", not as full history. It links to the
  user's jobs, where each job shows its `cost_credits`. Reason: gap G1.
- D4 Preview link: a constant host `https://tours.360ghar.com/view/{tour_id}`
  in `src/features/tours/constants.ts`, no new env variable. Reason: the P0
  contract says "no new client env", and the fixed embed contract uses the
  same host. For flagged and rejected tours the card states: "The public
  viewer hides this tour until you approve it." Reason: gap G3.
- D5 Feature folder `src/features/tours/`, types in `src/types/tours.ts`.
- D6 Jobs filters are URL search params so other pages can link to a filtered
  list. The pager `resetKey` is `tourJobFiltersKey(filters)`, because the
  backend binds the cursor to the filters.
- D7 The jobs list polls every 15 s while the window has focus
  (`pollingInterval: 15_000, skipPollingIfUnfocused: true`), and has a Refresh
  button. Reason: the worker changes job rows without user action.
- D8 `AdminAIJob.job_type` is a plain string. Display uses an own-key lookup
  with the raw string as fallback. The job type filter uses the exhaustive
  `Record<AIJobType, string>`, so a new backend type fails the type check.
- D9 Moderation status choices: flagged (default), rejected, approved.
  `none` is not offered, because it lists every tour. Any status can go to any
  other status; each card offers every action except the current status.
- D10 GPU cost uses `formatUsd` (en-US, 2 to 4 fraction digits), because
  `formatCurrency` is INR and GPU costs per job can be below one cent.
- D11 Sync fallout: add labels for the 5 new notification type keys in T1.
- D12 The husky hook is not active in this checkout (`core.hooksPath` is
  `.husky/_`, which does not exist). Every task runs the hook's four checks
  by hand.
- D13 The moderation mutation also invalidates `{Property, 'LIST'}`, because
  a flagged or rejected tour clears the property's tour link and cover.
- D14 (2026-12-18, T1) The sync also broke a second map:
  `TYPE_CATEGORY: Record<NotificationTypeKey, NotificationType>` in
  `src/hooks/useNotifications.ts`. Smallest fix: the 5 new keys
  (`auction_alert_match` and the 4 `watchlist_*` keys) get the category
  `property_available`. Reason: the backend marks all 5 as transactional
  property or project alerts (not marketing), and in the admin bell the
  category only selects the icon (`NotificationCenter.tsx`). The new keys go
  before `admin_broadcast` in both maps, because `NOTIFICATION_TYPE_KEYS`
  (`Object.keys`) sets the order of the "send notification" select.

- D15 (2026-12-18, T2) Form inputs are strings. Each schema trims the
  text, checks it with a decimal regex (`/^[+-]?\d+$/`; `Number()` alone
  accepts `''`, `1e3` and `0x10`), then converts it. So `z.input` is a
  concrete type for React Hook Form, and `z.output` is the wire body: a blank
  `monthly_grant` gives `null`. The moderation `note` defaults to `''`, so an
  approve can omit it. Type names: `TourEntitlementFormInput` /
  `TourEntitlementFormValues`, `TourCreditAdjustFormInput` /
  `TourCreditAdjustFormValues`, `TourModerationFormInput` /
  `TourModerationFormValues`. The note rule is one `superRefine`, so each
  case gives one message.
- D16 (2026-12-18, T2) Additive exports next to the fixed names, for T3 to
  T5: `TOURS_ADMIN_PAGE_SIZE` (20), `TOUR_JOB_QUEUES`,
  `TOUR_MODERATION_ACTIONS`, `isTourJobStatus`, `isTourJobType`,
  `isTourJobQueue` (own-key checks) in `constants.ts`; `TOUR_ID_MAX_LENGTH`
  in `lib/jobFilters.ts`; the body limits (`MONTHLY_GRANT_MAX`,
  `CREDIT_DELTA_LIMIT`, note limits) in `validations.ts`.
- D17 (2026-12-18, T2) The " (GPU)" job type labels follow
  `GPU_JOB_TYPES` of the backend (`app/services/compute/contract.py`):
  `pano_stitch_v3`, `floorplan_build`, `floorplan_render`, `video_to_tour`,
  `video_to_world`, `depth`, `blur`, `inpaint`.
- D18 (2026-12-18, T2) `parseUserIdParam` accepts decimal digits only (no
  sign, no `#`). The `#123` input belongs to `TourUserPicker` (T3), which
  strips the `#` first. The list queries clean their params before they add
  the defaults, so an empty `status` also gets `flagged`, and
  `include_total: false` is still sent.
- D19 (2026-12-18, T3) `TourUserPicker`: a text that starts with `#` is an
  id only. It offers "Use user #N" and does not start a search (the users
  search reads names, emails and phones). Plain digits do both: they search
  (a phone) and offer the id. A user with no name shows the email, then the
  phone, then "No name"; a missing role shows `user`. The results are an
  inline panel under the input, not a `Popover` + `Command`, because
  `Command` filters on the client and the search is on the server.
- D20 (2026-12-18, T3) `tourJobColumns` is a function
  `tourJobColumns(onOpen): ColumnDef<AdminAIJob>[]`, not a constant. Each
  row and each card has a "Details" button, so a keyboard user can open the
  dialog (a row click is mouse only). `TourJobCard` takes `onOpen`, because
  `mobileCardRender` does not get `onRowClick`. Both ignore clicks on an
  inner link or button. The same file exports `truncateText` and
  `tourCreditsPath(userId)` (`/tours/credits/{id}`); T4 and T5 can reuse
  them.
- D21 (2026-12-18, T3) The error preview in the row and the card is cut in
  code (60 characters), not with CSS, so only the dialog holds the full text
  (in a wrapped `pre`). The tour id shows its first 8 characters and the full
  id in `title`.
- D22 (2026-12-18, T3) `TourJobsPage` keeps the header and the filters
  mounted and switches only the results region (loading, error, empty,
  table). A filter change does not lose typed text or focus. The list, the
  picker and the dialog read `currentData`, so a new filter or job id never
  shows old rows. An error with rows already on screen keeps the rows and
  adds a short alert, because the 15 s poll can fail for a moment.
- D23 (2026-12-18, T3) The tour id filter writes to the URL only when the
  debounced text is settled (debounced value equals the typed value) and
  differs from the URL. A URL change from outside (Clear, a link) resets the
  text during render, as `useCursorPagination` does. So there is no write on
  mount, and a pending debounce never writes an old id back after Clear.
  Filter changes use `setSearchParams(..., { replace: true })`.
- D24 (2026-12-19, T4) The "Monthly grant" row of `CreditLedgerPanel` is
  this month's grant row, derived as `balance + used - refunded - adjusted`
  (`grantThisMonth` in `src/features/tours/lib/credits.ts`). Reason:
  `summary.monthly_grant` is the grant of the entitlement. After a grant
  change in the month it starts next month, so it is not this month's row, and
  the rows would not add up to the balance. The backend balance is the sum of
  the month's rows, and the reasons are only grant, reserve, refund and adjust.
  When the two values differ, the panel states "This month's grant was X
  credits. The grant of Y credits starts on <date>." The summary card shows
  `summary.monthly_grant` as "Monthly grant" (credits each month). If the
  backend adds a ledger reason, this derivation must change.
- D25 (2026-12-19, T4) `TourCreditsPage` renders the credits part as
  `TourCreditsDetail` with `key={userId}`. The session rows ("Adjustments in
  this session") and both forms start again when the user changes, with no
  effect. The picker stays mounted in every state (no id, loading, 404), so the
  admin can pick another user. A clear goes to `/tours/credits`. A 404 shows
  `ErrorState` "User not found" with no retry. Other errors have a retry. A
  failed user read (header only) falls back to "User #id" and does not block
  the credits.
- D26 (2026-12-19, T4) The grant input starts empty and never shows the
  current grant. Reason: the summary cannot tell a grant that an admin set from
  the tier default, and an empty input sends `null` (tier default). The delta
  input is `type="text"` with no `inputMode`, because the iOS numeric keypad
  has no minus key. Both submit buttons are disabled while a call runs, because
  the adjust POST is not idempotent.
- D27 (2026-12-19, T4) `FormRootError` (`src/components/ui/form-root-error.tsx`)
  now takes `Pick<UseFormReturn<T>, 'formState'>`. Reason: a form with a
  transforming schema (`useForm<Input, unknown, Output>`) is not assignable to
  `UseFormReturn<Input>`, and the component reads only `formState`. This is a
  type change only; existing callers did not change. `CountUp` gets
  `format={formatNumber}` (a stable function), because a new `format` function
  on each render makes CountUp write its start value again.
- D28 (2026-12-19, T5) Additive exports in `constants.ts`:
  `TOUR_MODERATION_ACTION_STATUS: Record<TourModerationAction,
  TourModerationStatus>` (a copy of the backend `ACTION_STATUS` in
  `app/services/tour/moderation.py`), `tourModerationActionsFor(status)` (every
  action except the one that gives the current status; all three for `none`),
  and `TOUR_STATUS_LABELS` and `TOUR_VISIBILITY_LABELS` (typed over the
  generated unions). The card takes its buttons from
  `tourModerationActionsFor`. The button style of each action
  (`TOUR_MODERATION_ACTION_VARIANTS`: approve `default`, reject `destructive`,
  flag `outline`) is in `TourModerationCard.tsx`, and the dialog uses it too.
- D29 (2026-12-19, T5) Every action goes through `TourModerationDialog`,
  approve too. For approve the note is optional, and the backend clears the
  earlier reason when the note is empty. The page keeps
  `{ item, action, open, serial }`. Each open gets a new `serial`, and the
  page renders the dialog with `key={serial}`. So the note and the errors never
  carry over to the next open, and there is no reset effect. A close sets only
  `open: false`, so the dialog keeps its text while it animates out.
- D30 (2026-12-19, T5) `?status=` accepts only
  `TOUR_MODERATION_QUEUE_STATUSES`. `none` and unknown values give `flagged`,
  and the request always sends the status. A tab change writes `?status=`
  with `{ replace: true }`, and the pager reset key is the status. There is no
  `Tabs` component, so the tabs are `role="tab"` buttons (the
  `NotificationsPage` pattern) with a `tabpanel`. The header and the tabs stay
  mounted in every state (D22). An error while cards are on screen keeps the
  cards and adds a short alert.
- D31 (2026-12-19, T5) "Last action" shows `moderated_at` as relative time
  (the exact time is in `title`), and "by admin #n" only when `moderated_by`
  is set. The backend uses null for a system flag (`flag_tour`, which has no
  caller yet). If a later phase lets users flag tours, `moderated_by` of a
  flagged tour can be a user, and this text must change. A null `moderated_at`
  shows "Not moderated yet".
- D32 (2026-12-19, T5) A failed action calls `applyServerValidation`
  (known field `note`), shows `FormRootError` and a destructive toast with the
  server message. The dialog stays open on every error, a 404
  `TOUR_NOT_FOUND` too. RTK Query also invalidates the tags of a rejected
  mutation (`isRejectedWithValue(mutationThunk)` in `invalidationByTags.ts`),
  so the list loads again and a deleted tour leaves the queue. While a call
  runs, both buttons are disabled and the dialog does not close.

- D33 (2026-12-19, T6) The "360 Tours" group is the last child of
  `Admin Tools`, with the names, links and icons of Interfaces. The sidebar
  and the command palette show it with no other change. `flattenRoutes` drops
  the group itself, because its child "Tour Jobs" has the same link, so each
  page is one search result. The admin-only `RoleBasedRoute` sends an agent to
  `/access-denied`, and the role filter hides the group from agents. The
  browser spec clicks the sidebar link "Tour Moderation" at 1280 px: the
  sidebar opens `Admin Tools` and "360 Tours" for an active tours page.
- D34 (2026-12-19, T6) `TourCreditsPage` passes `breadcrumbs` when the URL has
  a user id: Dashboard, Tour Credits (link to `/tours/credits`), `User #id`.
  Reason: the inferred crumbs end with the page title, so
  `/tours/credits/5` showed "Tour Credits > Tour credits". Without a user id
  the inferred crumbs stay (Dashboard > Tour Credits).
- D35 (2026-12-19, T6, surprise) The browser spec found a bug in the shared
  `CountUp` (`src/components/reactbits/CountUp.tsx`). Its spring is
  overdamped and runs for about 7 s after the first count (rest delta 0.001).
  When `to` changed in that time, the component wrote the new value once, but
  the next spring frame wrote the old value again. So after an adjust the
  Balance and Adjusted tiles kept the old numbers while the ledger panel showed
  the new ones. Fix: after the first count, a new `to` calls
  `motionValue.jump(to)` and `springValue.jump(to)` (this stops the spring),
  then writes the value. The behaviour of the first count and of reduced
  motion does not change. Every page with a `CountUp` KPI that refetches gets
  the fix. The effect also runs again when `onStart` or `onEnd` change, and
  then it also snaps to the end value. No caller passes these props (checked
  with grep over the 11 callers).
- D36 (2026-12-19, T6) `tests/browser/tours.spec.ts` mocks Supabase and every
  `/api/v1` call (the `portal.spec.ts` pattern). The dark and light matrix at
  1280 and 390 px uses reduced motion, so the screenshots show the final
  state. One test runs with motion on: the counted balance before and after
  an adjust, and a moderation card that fades in after load and after a tab
  change (effective opacity above 0.99). Each test fails on a console error
  or a page error, except the two known baseline messages. No third message
  showed in this spec.
- D37 (2026-12-19, T7) Small code cleanup before the full gates, in a
  separate commit from the docs. (1) The names with no importer outside their
  file are no longer exported: `MONTHLY_GRANT_MAX`, `CREDIT_DELTA_LIMIT`,
  `ADJUST_NOTE_MIN`, `MODERATION_NOTE_MIN` (`validations.ts`),
  `ENTITLEMENT_HELP`, `LEDGER_GAP_TEXT` and `truncateText`. This narrows D16:
  only `ADJUST_NOTE_MAX` and `MODERATION_NOTE_MAX` stay exported.
  `TOURS_WEB_ORIGIN` stays, because Interfaces names it and a test imports it.
  (2) The stale task comment on `tourCreditsPath` now names the route.
  (3) `CreditSummaryCard`: each KPI hint is a second `dd`, because a `div`
  group in a `dl` can hold only `dt` and `dd`. The value stays the first `dd`,
  so `balanceTile()` (unit test) and `fieldValue` (browser spec) did not
  change. An empty `costs` map shows `EmptyState size="sm"` ("No job costs")
  instead of a plain paragraph (AGENTS.md: no inline "no data" text). One test
  covers both (`TourCreditsPage.test.tsx`, now 12). Not changed, recorded in
  Outcomes as known limits: the jobs table scrolls inside its wrapper at
  1280 px, and the Wait and Run cells wrap ("4.2 s" on two lines).
- D38 (2026-12-19, T7) Docs counts come from the code, not from the old text.
  `src/store/index.ts` imports 15 API modules (AGENTS.md: Project Structure
  and Project Tree). In
  the `DESIGN.md` ReactBits catalog, the counts are the number of files that
  import the component: `FadeContent` 23 (20 at `ec69c6c`, where the doc said
  21) and `CountUp` 11 (10 + `CreditSummaryCard`). The `CountUp` treatment now
  states the D35 and D27 rules: a new value after the first count shows at
  once, and `format` must be a stable function.
- D39 (2026-12-19, review F1) The moderation card shows "Open in viewer" only
  when `tourPreviewUnavailableReason(item)` gives null: the tour is
  published, not private, and not flagged or rejected. This is the rule of
  the backend `get_tour`, which gives 404 to every caller except the owner,
  admins too. Otherwise the card shows a disabled outline button with the
  reason: "Preview is not available for hidden tours yet" (G3) or "Preview
  is not available for tours that are not public" (draft, archived or
  private; the queue lists tours of any status and visibility). The button
  wraps its text, so it does not overflow at 390 px. The page description no
  longer tells the admin to open each tour in the viewer. D4 still sets the
  host.
- D40 (2026-12-19, review F2) The entitlement form keeps an empty grant
  input. The hint shows "Current grant: N credits a month". When
  `granted_by` is set and the grant is empty, the form opens
  `ConfirmAlertDialog` ("Use the tier default grant?") before it sends
  `monthly_grant: null`; Cancel sends nothing. A typed grant, or a user
  whose tier follows the role, saves at once. Not a prefill: the summary
  gives the effective grant, which can be the tier default of an admin-set
  tier, so a prefill would make a tier-only save keep the old tier default
  as a set grant. Gap G5 asks for the stored value.
- D41 (2026-12-19, review F3) The job detail query uses
  `refetchOnMountOrArgChange: true` (a read on each open; the dialog stays
  mounted and toggles `skip`) and polls every 15 s with
  `skipPollingIfUnfocused` while the job is pending or processing. The
  polling interval is state derived during render, because it depends on
  the result of the same query (the pattern of `TourJobsFilters`).
- D42 (2026-12-19, review F4 and F5) `formatSignedCredits` gives `0` with no
  sign for 0 and -0. The tour id filter tests use fake timers in a nested
  `describe` with `act(() => vi.advanceTimersByTime(ms))`, not `waitFor`.
  The case that checks the guard is a settled tour id in the URL, then Clear
  filters or a URL change from outside: the pending debounce still holds the
  old id for 300 ms and must not write it back.

- D43 (2026-12-21, second review F1) `parseUserIdParam` accepts 1 to
  `TOUR_USER_ID_MAX` (2147483647). Reason: `ai_jobs.user_id` and
  `tour_entitlements.user_id` are `INTEGER`, so no tour data can belong to a
  larger id, and the jobs filter gave 500 for one (G6). The user picker
  searches a 10-digit phone number such as `9876543210` and does not offer
  "Use user #9876543210". A larger id in `?user_id=` or in
  `/tours/credits/:userId` is dropped, so the page shows the picker only.
- D44 (2026-12-21, second review F2) The moderation page gets a "Flag or
  reject a tour by id" form between the header and the tabs, not a "Not
  reviewed" tab. Reason: the `none` list holds every tour, oldest first,
  with no search, so the admin still could not find one reported tour (D9
  stays). The form has the tour id and a required reason, and two buttons:
  "Flag tour" and "Reject tour" (no approve: a tour that needs approval is
  in a tab). The id is a path segment and tour ids are UUIDs, so the
  schema allows only letters, digits, `-` and `_`. This also refuses `.` and
  `..`: `encodeURIComponent` keeps dots and the URL parser removes dot
  segments, so `..` would send the POST to `/admin/moderation` (fixed in
  `4b39daa` after a self-check). A pasted viewer link is refused, not
  parsed. A 404 goes
  to the tour id field ("No tour has this id, or the tour is deleted."), a
  422 maps onto the reason. The admin cannot see the tour first (G3), so
  the success toast names the tour that changed ("title (id)"), and the page
  selects the tab that now holds the tour. The Flagged empty state points to
  the form. The button names end with "tour", so they differ from the card
  buttons "Flag" and "Reject".
- D45 (2026-12-21, second review F3) When a page is empty and a previous
  page exists, the moderation page shows "No more <status> tours on this
  page" and the jobs page shows "No more jobs on this page", each with a
  "Go to the first page" button (`pager.reset`). The pager stays. The full
  empty state shows only on page 1. Reason: after the last tours of page 2
  are moderated (or the jobs of page 2 leave a status filter), the refetch
  gives no items, but earlier pages still hold items. A render branch, not
  an automatic `pager.prev()`: an effect would need guards for the refetch
  window. The jobs page had the same branch, so it got the same fix.

## Outcomes

Lane result (2026-12-19): done. The three admin pages work against the
mocked API in unit tests and in the mocked browser spec. No check ran
against a live backend (see NOT-RUN).

What works:

- **Tour Jobs** (`/tours/jobs`): every tour AI job of every user, newest
  first, 20 a cursor page. Filters for status, job type, queue, user (picker)
  and tour id live in the URL. The list polls every 15 s while the window has
  focus and has a Refresh button. A detail dialog reads
  `GET /admin/tours/jobs/{id}` and shows timing, attempts, GPU time and cost,
  and the full error. It reads the job each time it opens and polls every
  15 s while the job is pending or processing (D41). Each job links to the
  owner's credits. No cancel or retry (G2).
- **Tour Credits** (`/tours/credits`, `/tours/credits/:userId`): a user picker
  (search by name, email or phone, or `#id`), the month summary with `CountUp`
  KPIs, the credit cost of each job type, the entitlement form (tier and
  grant; an empty grant gives the tier default; the hint shows the current
  grant, and the form asks to confirm before an empty grant replaces a grant
  that an admin set, D40), the adjust form (delta and
  reason), and the ledger panel (month sums and the adjustments of this
  session; G1). Links to the user's jobs. A 404 shows "User not found" and
  keeps the picker.
- **Tour Moderation** (`/tours/moderation`): tabs for flagged (default),
  rejected and approved in `?status=`. Each card shows the owner, the tour
  status, the visibility, the last action and the reason. A tour that the
  public can see has an "Open in viewer" link; a flagged, rejected, draft,
  archived or private tour has a disabled control with the reason (D39).
  Approve, reject and flag go through one dialog; reject and flag need a
  note. A 422 maps onto the note field. A "Flag or reject a tour by id"
  form handles a tour that no admin reviewed, which is in no tab (D44). An
  empty later page says "No more ... tours on this page" (D45).
- **Navigation and access:** the "360 Tours" group is the last child of
  `Admin Tools` (sidebar, command palette, breadcrumbs). An agent does not see
  it, and a direct URL sends an agent to `/access-denied`.
- **Shared fix:** `CountUp` shows a new value at once after the first count
  (D35). Every page with a refetching `CountUp` KPI gets this fix.

Full gates (T7, repo HEAD `b627712`, backend `360ghar-backend` HEAD
`d7258b4`; its `docs/openapi.json` is unchanged since `ce183a2`):

| Gate | Result |
| --- | --- |
| `npm run api:sync && npm run api:types` | pass |
| `git diff --exit-code -- openapi/openapi.json src/lib/api/schema.gen.ts` | clean |
| `npm run typecheck` | pass |
| `npm run typecheck:tests` | pass |
| `npm run lint` | pass (0 warnings) |
| `npm test` | pass, 629 tests in 109 files (baseline 495 in 100) |
| `npm run build` | pass |
| `npx playwright test tests/browser/tours.spec.ts` | pass, 7 tests |
| `npm run test:browser` | pass, 35 tests (baseline 28) |

The browser runs logged only the known messages: the "script tag" React
error, the THREE.Clock warning, and 2 `fetchUserProfile failed: 403` lines
from 2 existing `portal.spec.ts` tests (also in the baseline log).

Full gates after the review fixes (repo HEAD `3d1014e`, backend
`360ghar-backend` HEAD `d7258b4`, same `docs/openapi.json`; load average
about 3). Logs: `tours-v2/lanes/admin/fix_full_*.log` and
`fix_browser_*.log`.

| Gate | Result |
| --- | --- |
| `npm run api:sync && npm run api:types` | pass |
| `git diff --stat -- openapi/openapi.json src/lib/api/schema.gen.ts` | clean |
| `npm run typecheck` | pass |
| `npm run typecheck:tests` | pass |
| `npm run lint` | pass (0 warnings) |
| `npm test` | pass, 650 tests in 111 files (629 in 109 before the fixes) |
| `npm run build` | pass |
| `npx playwright test tests/browser/tours.spec.ts` | pass, 7 tests |
| `npm run test:browser` | pass, 35 tests |

The browser runs logged the same known messages as above.

Full gates after the second review fixes (repo HEAD `4b39daa`, backend
`360ghar-backend` HEAD `d7258b4`, same `docs/openapi.json`). Logs:
`tours-v2/lanes/admin/fix2_full_*.log` (`fix2_full_summary.log` has the
order, times and exit codes), `fix2_browser_tours.log` and
`fix2_browser_all.log`.

| Gate | Result |
| --- | --- |
| `npm run api:sync && npm run api:types` | pass |
| `git diff --stat -- openapi/openapi.json src/lib/api/schema.gen.ts` | clean |
| `npm run typecheck` | pass |
| `npm run typecheck:tests` | pass |
| `npm run lint` | pass (0 warnings) |
| `npm test` | pass, 683 tests in 111 files (650 before these fixes) |
| `npm run build` | pass |
| `npx playwright test tests/browser/tours.spec.ts` | pass, 7 tests |
| `npm run test:browser` | pass, 35 tests |

The browser runs logged the same known messages as above.

Commits of this lane, oldest first: `81bcb05` plan, `81042a3` T1, `c65fd34`
T2, `f701e1a` T3, `3654e18` T4, `7981129` and `6d6e790` T5, `3ad740b`,
`76127b9` and `3a63a27` T6, `b627712` T7 code, `16f601b` T7 docs, the
review fixes `47d1bce`, `7526327` and `3d1014e`, the docs commit
`0db1794`, the second review fixes `6fc5566`, `18c2ab2`, `710b448` and
`4b39daa`, the docs commit `2450e3d`, and the docs commit
"docs(tours-admin): record the gate results of the second review fixes". `1b84ffa` is the
owner's build-config commit, not lane work.

Known limits (not fixed in this lane):

- At 1280 px the jobs table scrolls inside its wrapper, so the Error and
  Details cells are off screen until the admin scrolls. The Wait and Run
  cells wrap ("4.2 s" on two lines).
- An admin cannot preview a flagged or rejected tour (G3), or a draft,
  archived or private tour. The card shows a disabled control with the
  reason, not a link (D39).
- The entitlement form cannot tell a grant that an admin set from the tier
  default. It shows the current grant and asks to confirm before an empty
  grant replaces a grant that an admin set (G5, D40).
- The ledger panel is not the full history (G1).
- "by admin #n" assumes that only admins moderate (D31, backend note).
- A person has not looked at the screenshots yet (NOT-RUN).
- Nothing in P0 flags tours automatically (G7). The Flagged tab fills only
  when an admin flags a tour, for example with the by-id form (D44), until
  the backend vision check or a user report route lands.
- The backend gives 500, not 422, for a user id above the int4 maximum in
  the jobs filter (G6). The dashboard never sends one (D43).

## Docs notes for the phase docs step

This lane does not write the `360-tours` root docs. The phase docs step can
copy these notes.

### For `360-tours/docs/FEATURES_AND_USER_FLOWS.md` (admin flows)

Admin dashboard (`360ghar-admin-dashboard`), admin role only. Sidebar:
**Admin Tools > 360 Tours**.

1. **Check tour AI jobs.** Open Tour Jobs (`/tours/jobs`). Filter by status,
   job type, queue, user or tour id. The URL keeps the filters, so a link can
   open a filtered list (for example `/tours/jobs?user_id=5&status=failed`).
   Click a row or "Details" to see timing, attempts, GPU time, GPU cost and
   the full error. The list refreshes every 15 s. The detail reads the job
   each time it opens, and refreshes every 15 s while the job is pending or
   processing. The admin cannot cancel or retry a job.
2. **Manage the tour credits of a user.** Open Tour Credits and find the user
   by name, email, phone or `#id`. Or follow the owner link of a job, or the
   "Tour credits" link of a moderation card. See the tier, the monthly grant and this UTC month's
   balance, used, refunded and adjusted credits, and the credit cost of each
   job type.
   - Set the tier and the monthly grant. After this, the tier no longer
     follows the user role. If the user already has this month's grant, the
     new grant starts next month. The hint shows the current grant. If an
     admin set the grant before and the grant input is empty, the page asks
     to confirm before it uses the tier default.
   - To give or take credits now, enter a whole number (not 0) and a reason
     of 3 to 500 characters. The balance updates, and the row shows under
     "Adjustments in this session".
   - "Jobs of this user" opens the jobs list filtered to the user.
3. **Review flagged tours.** Open Tour Moderation. The Flagged tab is the
   default; Rejected and Approved are the other tabs. Each card shows the
   owner, the tour status, the visibility, the last action and the reason.
   Approve (note optional), reject or flag (note of 3 to 1000 characters).
   The public viewer hides a flagged or rejected tour until an admin approves
   it. "Open in viewer" shows only for a tour that the public can see. For a
   flagged, rejected, draft, archived or private tour, the card shows why
   the preview is not available.
   - A tour that no admin reviewed is in no tab. To hide it, enter its id
     and a reason in "Flag or reject a tour by id", then click "Flag tour"
     or "Reject tour". The page then shows the tab that holds the tour. In
     P0 nothing flags tours automatically, so the Flagged tab fills only from
     admin actions.
4. **Agents** do not see "360 Tours". A direct URL opens `/access-denied`.

### For `360-tours/docs/VERIFICATION_LOG.md`

2026-12-19, `360ghar-admin-dashboard` at `b627712` (plus the T7 docs commit,
which changes only Markdown), backend OpenAPI from `360ghar-backend`
`ce183a2` (backend HEAD `d7258b4`, same file):

- `npm run api:sync && npm run api:types`: pass; `git diff --exit-code` on
  `openapi/openapi.json` and `src/lib/api/schema.gen.ts`: clean.
- `npm run typecheck`, `npm run typecheck:tests`, `npm run lint`: pass.
- `npm test`: pass, 629 tests in 109 files (baseline 495 in 100).
- `npm run build`: pass.
- `npx playwright test tests/browser/tours.spec.ts`: pass, 7 tests (mocked
  Supabase and API; dark and light at 1280 and 390 px with reduced motion,
  one motion-on test, the agent access-denied test).
- `npm run test:browser`: pass, 35 tests (28 baseline + 7).
- NOT-RUN: pages against a live backend with a real admin account; visual
  review of the screenshots by a person; preview of a hidden tour (G3); real
  GPU time and cost values; full ledger history (G1); GitHub CI.

2026-12-19, review fixes F1 to F5, `360ghar-admin-dashboard` at `3d1014e`
(plus the docs commit, which changes only Markdown), same backend OpenAPI:

- `npm run api:sync && npm run api:types`: pass; generated files clean.
- `npm run typecheck`, `npm run typecheck:tests`, `npm run lint`: pass.
- `npm test`: pass, 650 tests in 111 files.
- `npm run build`: pass.
- `npx playwright test tests/browser/tours.spec.ts`: pass, 7 tests.
- `npm run test:browser`: pass, 35 tests.
- NOT-RUN: the same items as above.

2026-12-21, second review fixes F1 to F3, `360ghar-admin-dashboard` at
`4b39daa` (plus the docs commits, which change only Markdown), same backend
OpenAPI (`360ghar-backend` HEAD `d7258b4`):

- `npm run api:sync && npm run api:types`: pass; generated files clean.
- `npm run typecheck`, `npm run typecheck:tests`, `npm run lint`: pass.
- `npm test`: pass, 683 tests in 111 files.
- `npm run build`: pass.
- `npx playwright test tests/browser/tours.spec.ts`: pass, 7 tests.
- `npm run test:browser`: pass, 35 tests.
- NOT-RUN: the same items as above, and the by-id form against a live
  backend.
