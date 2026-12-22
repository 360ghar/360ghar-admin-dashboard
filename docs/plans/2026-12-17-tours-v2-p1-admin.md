# 360 Tours v2 Phase 1 in 360ghar-admin-dashboard

## Purpose

Show the actual queue for a panorama job. The stitch worker now runs on CPU.

## Context

Work on `tours-v2` from `927b95848b`. Use the approved
design of 2026-12-15 and the reviewed Phase 1 backend plan in
`360ghar-backend/docs/superpowers/plans/`. The backend owns job state
and asset access. Wait for backend implementation and review before T1.
Run only local checks. Keep any device and live checks separate.

## Plan of work

### T1. Check the contract

Run `npm run api:sync && npm run api:types` from the repo root.
Compare with `cmp openapi/openapi.json ../360ghar-backend/docs/openapi.json`.
Commit the copy and `src/lib/api/schema.gen.ts` together. Regenerate on any later
contract change. Never edit the generated file by hand.

### T2. Handle the Phase 1 response

Check the generated union in `src/types/tours.ts`. In
`src/features/tours/constants.ts` remove the fixed GPU suffix from the stitch
label. Keep the queue column tied to the job row. Historical GPU rows must
remain legible. Check job and credit labels in the feature tests and in
`tests/browser/tours.spec.ts`. Test CPU and GPU rows with and without cost
data. The credit ledger and moderation preview are Phase 2 work.

### T3. Update lane documentation and run all checks

Update these outcomes and any changed user workflow in this repo. Record
new findings, test counts, failures and unavailable checks. Commit only
this lane's files at the end of each step. Request an independent diff
review. Fix confirmed issues with tests and repeat all checks.

## Validation

Run `npm run typecheck && npm run typecheck:tests && npm run lint && npm test && npm run build && npm run test:browser` in the repo root.
Use local API mocks. Do not publish the build. The coordinator repeats
the gates and adds the verified result to the phase log.

## Independent review on 2026-12-22

In T2 update the GPU count in `src/features/tours/__tests__/constants.test.ts`.
Test zero-cost preprocess alongside CPU stitch and historical GPU jobs.
Keep the user ID bound and correct the old 500 comment in
`src/features/tours/lib/jobFilters.ts`. The API now returns 422.

## Progress

- [x] T1. Backend review and contract check (2026-12-22)
- [x] T2. Consumer checks (2026-12-22)
- [x] T3. Documentation and full gates (2026-12-22)

## Surprises and discoveries

The plan critic checked this lane against the source files. The corrections above apply to all tasks.

The Phase 0 decision D17 used the GPU worker contract for the labels.
That contract still includes stitch v3. The backend registers the handler
in `app/services/tour_ai/handlers.py` on the CPU queue. The other seven
GPU types keep their labels.

The baseline for this checkout was 715 unit tests in 112 files and
35 browser tests. The unit count was five higher than the brief.
The local browser run reproduced the baseline React console message
about a script tag. The two HTTP 403 messages came from the existing
profile tests. The list of known messages did not change.

## Decision log

2026-12-22. Keep the existing release targets and service settings.
The Phase 1 design introduces no new public host.

## Outcomes and retrospective

T1. Before the sync, the local OpenAPI copy differed from the reviewed
backend at line 21467. The new copy passed `cmp`. The generated types
include eight new routes. The admin routes and job, queue and credit
types did not change. The 22 job types already include `pano_stitch_v3`
and `pano_preprocess`. The API limits a user ID to 1 through 2147483647.

T2. Nine of 66 tests in three files failed with the old stitch label.
After the fix, 206 Tours tests passed in ten files. The job list and
details use the queue and credits from each job. The credit table shows
the rates from the API, including zero for panorama preparation.
Out-of-range user IDs still fail local validation. The API returns 422
for these IDs.

All eight Tours browser tests passed with local API mocks. The checks
covered both queues, the theme switch and the job type filter. The four
layout checks passed again after the tests scrolled the relevant rows
into view for screenshots at 390 and 1280 pixels.

T3. The README now explains how to check a stitch queue, read a GPU
charge and compare the recorded credits with the current rates. A local
check found the stitch label missing before the update. Both job labels,
both filter names and the job and credit routes now match the app.

The full local checks passed on 2026-12-22. Both TypeScript checks and
lint passed. All 719 unit tests in 112 files passed with two workers.
The production build passed. The bundle contains both panorama labels
and omits the old stitch suffix. All 36 Chromium tests passed with one
worker. The OpenAPI copy still matches the backend byte for byte.

NOT-RUN. The browser suite used local API and authentication mocks.
This lane had no approval to test a hosted admin account, GPU worker
or storage service.
