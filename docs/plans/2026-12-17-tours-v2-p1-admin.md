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
- [ ] T2. Consumer checks
- [ ] T3. Documentation and full gates

## Surprises and discoveries

The plan critic checked this lane against the source files. The corrections above apply to all tasks.

## Decision log

2026-12-22. Keep the existing release targets and service settings.
The Phase 1 design introduces no new public host.

## Outcomes and retrospective

T1. Before the sync, the local OpenAPI copy differed from the reviewed
backend at line 21467. The new copy passed `cmp`. The generated types
include eight new routes. The admin routes and job, queue and credit
types did not change. The 22 job types already include `pano_stitch_v3`
and `pano_preprocess`. The API limits a user ID to 1 through 2147483647.
