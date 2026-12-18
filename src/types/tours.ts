/**
 * 360 Tours admin types (`/api/v1/admin/tours/*`).
 *
 * Every wire type is an alias of the generated OpenAPI components
 * (`src/lib/api/schema.gen.ts`, regenerate with `npm run api:sync && npm run api:types`)
 * and keeps the generated name. Do not hand-write a type that the backend already declares.
 */
import type { components } from '@/lib/api/schema.gen'
import type { QueryOf } from './api'

type S = components['schemas']

// ---------------------------------------------------------------------------
// AI jobs
// ---------------------------------------------------------------------------
export type AIJobStatus = S['AIJobStatus']
/** Job types this client knows. `AdminAIJob.job_type` is a plain string and can hold a newer type. */
export type AIJobType = S['AIJobType']
export type AIJobQueue = S['AIJobQueue']
/** One `ai_jobs` row of any user, with timing (`queue_wait_s`, `run_s`) and GPU cost. */
export type AdminAIJob = S['AdminAIJob']
export type AdminTourJobsQuery = QueryOf<'/api/v1/admin/tours/jobs'>

// ---------------------------------------------------------------------------
// Credits and entitlements
// ---------------------------------------------------------------------------
export type TourTier = S['TourTier']
/** Credits of one user in the current UTC month. `granted_by` null means the tier follows the role. */
export type AdminTourCreditSummary = S['AdminTourCreditSummary']
/** Body of `PUT /admin/tours/entitlements/{user_id}`. `monthly_grant` null means the tier default. */
export type AdminEntitlementUpdate = S['AdminEntitlementUpdate']
export type TourEntitlementResponse = S['TourEntitlementResponse']
/** Body of `POST /admin/tours/credits/{user_id}/adjust`. The note is the reason. */
export type AdminCreditAdjust = S['AdminCreditAdjust']
export type CreditLedgerEntry = S['CreditLedgerEntry']
export type CreditLedgerReason = S['CreditLedgerReason']

// ---------------------------------------------------------------------------
// Moderation
// ---------------------------------------------------------------------------
/** `flagged` and `rejected` tours are hidden on public paths. */
export type TourModerationStatus = S['TourModerationStatus']
export type TourModerationAction = S['TourModerationAction']
export type TourStatus = S['TourStatus']
export type TourVisibility = S['TourVisibility']
export type AdminTourModerationItem = S['AdminTourModerationItem']
/** Body of `POST /admin/tours/{tour_id}/moderation`. `flag` and `reject` need a note. */
export type AdminTourModerationRequest = S['AdminTourModerationRequest']
export type AdminTourModerationQuery = QueryOf<'/api/v1/admin/tours/moderation'>
