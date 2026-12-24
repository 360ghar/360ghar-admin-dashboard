# 360 Tours v2 Phase 1 — Admin

[PR #40](https://github.com/360ghar/360ghar-admin-dashboard/pull/40) · [Implementation plan](plans/2026-12-17-tours-v2-p1-admin.md) · [All six repositories](https://github.com/360ghar/360-tours/blob/main/docs/TOURS_V2_HANDOFF.md)

Historical Phase 1 checkpoint at `138d0fd` on 2026-12-22. This checklist covers
that snapshot only. Later work added credit history, protected moderation,
model loading and API updates. Review [the follow-up plan](plans/2026-12-18-tours-v2-review.md)
and the current PR before resuming.
Continue on `tours-v2` against `main`. Read the plan, check `git status -sb`
and `git log -5 --oneline`, and compare the local HEAD with the live PR.
Keep later edits. Update this checklist as you complete each step.

## Where to resume

The planned Phase 1 changes and first independent review are complete.
No material defect was found in the admin diff. Check for new review
comments and compare the current job enum with the backend before rerunning
the checks. Use a fake staff account and local responses.

- [x] Sync OpenAPI and generated types. The Stitch panorama v3 filter
      covers existing GPU jobs and new CPU jobs. Each row shows the
      recorded queue. Preserve the Prepare panorama filter and URL state.
- [x] Check credit labels, zero GPU cost and the API limit on user IDs.
      Start with [the filter](../src/features/tours/lib/jobFilters.ts),
      [labels](../src/features/tours/constants.ts) and
      [browser tests](../tests/browser/tours.spec.ts).
- [ ] If the API changes, run `npm run api:sync && npm run api:types`.
      Compare `openapi/openapi.json` with `../360ghar-backend/docs/openapi.json`.
- [ ] Rerun `npm run typecheck`, `npm run typecheck:tests`, `npm run lint`,
      `npm test`, `npm run build` and the local browser suite. Check both
      queues with the same filter. Verify that back navigation preserves it.
- [ ] Plan moderation and lead controls in Phase 2 after backend review.
      Do not issue credit grants or act on production jobs in tests.

## Evidence

The local schema comparison, both type checks, lint and build passed.
The lane passed 719 unit tests and 36 browser tests. GitHub CI passed
on `138d0fd`. WellMerged reported failure on that commit. Check the
latest status separately. Live staff sessions and real job actions are
NOT-RUN because verification used local fixtures. A merge deploys admin
through Netlify.

## Before merge

- [ ] Check GitHub Actions, external checks and review threads on the latest commit.
      Resolve defects with regression tests. Record the reason for any rejected finding.
      A draft can skip automated review. Request review when the work is ready.
- [ ] After all Phase 1 work, rerun the checks independently and send the results
      to the maintainer of `360-tours/docs/VERIFICATION_LOG.md` for the phase report.
- [ ] Wait for [backend #68](https://github.com/360ghar/360ghar-backend/pull/68) and its production checks.
- [ ] Obtain approval for this merge at the reviewed commit. This branch requires code owner
      approval. Get separate permission before any admin override.
      Keep live service calls, deployments and store actions out of local tests.
