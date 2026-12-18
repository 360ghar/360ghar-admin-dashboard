import { z } from 'zod'
import type { AdminTourModerationRequest } from '@/types/tours'
import { TOUR_MODERATION_ACTIONS, TOUR_TIERS } from './constants'

// Form inputs are strings (text inputs), so `z.input` is a concrete type for React Hook Form.
// The schemas trim, check and convert them to the wire body (`z.output`).

/** Limits of the backend bodies (`AdminEntitlementUpdate`, `AdminCreditAdjust`, `AdminTourModerationRequest`). */
export const MONTHLY_GRANT_MAX = 1_000_000
export const CREDIT_DELTA_LIMIT = 100_000
export const ADJUST_NOTE_MIN = 3
export const ADJUST_NOTE_MAX = 500
export const MODERATION_NOTE_MIN = 3
export const MODERATION_NOTE_MAX = 1000

const GRANT_MESSAGE = 'Enter a whole number from 0 to 1,000,000, or leave it empty'
const DELTA_MESSAGE = 'Enter a whole number from -100,000 to 100,000, not 0'
const ADJUST_NOTE_MESSAGE = 'Give a reason of 3 to 500 characters'
const MODERATION_NOTE_MESSAGE = 'Give a reason of 3 to 1000 characters'

/**
 * A whole number written in decimal digits, with an optional sign. `Number()` alone also accepts
 * `''`, `'1e3'`, `'0x10'` and `'5.0'`, so the text is checked before it is converted.
 */
function parseWholeNumber(value: string): number | null {
  return /^[+-]?\d+$/.test(value) ? Number(value) : null
}

function isGrant(value: string): boolean {
  if (value === '') return true
  const n = parseWholeNumber(value)
  return n !== null && n >= 0 && n <= MONTHLY_GRANT_MAX
}

function isDelta(value: string): boolean {
  const n = parseWholeNumber(value)
  return n !== null && n !== 0 && Math.abs(n) <= CREDIT_DELTA_LIMIT
}

// `PUT /admin/tours/entitlements/{user_id}`. An empty grant sends null: the tier default.
export const tourEntitlementSchema = z.object({
  tier: z.enum(TOUR_TIERS, { error: 'Select a tier' }),
  monthly_grant: z
    .string()
    .trim()
    .refine(isGrant, GRANT_MESSAGE)
    .transform((value) => (value === '' ? null : Number(value))),
})

// `POST /admin/tours/credits/{user_id}/adjust`. A negative delta takes credits away. The note is the reason.
export const tourCreditAdjustSchema = z.object({
  delta: z.string().trim().refine(isDelta, DELTA_MESSAGE).transform(Number),
  note: z
    .string()
    .trim()
    .min(ADJUST_NOTE_MIN, ADJUST_NOTE_MESSAGE)
    .max(ADJUST_NOTE_MAX, ADJUST_NOTE_MESSAGE),
})

// `POST /admin/tours/{tour_id}/moderation`. Flag and reject need a reason. Approve accepts an empty note.
export const tourModerationSchema = z
  .object({
    action: z.enum(TOUR_MODERATION_ACTIONS, { error: 'Select an action' }),
    note: z.string().trim().default(''),
  })
  .superRefine(({ action, note }, ctx) => {
    if (action === 'approve' && note === '') return
    if (note.length < MODERATION_NOTE_MIN || note.length > MODERATION_NOTE_MAX) {
      ctx.addIssue({ code: 'custom', path: ['note'], message: MODERATION_NOTE_MESSAGE })
    }
  })

// Export inferred types
export type TourEntitlementFormInput = z.input<typeof tourEntitlementSchema>
export type TourEntitlementFormValues = z.output<typeof tourEntitlementSchema>
export type TourCreditAdjustFormInput = z.input<typeof tourCreditAdjustSchema>
export type TourCreditAdjustFormValues = z.output<typeof tourCreditAdjustSchema>
export type TourModerationFormInput = z.input<typeof tourModerationSchema>
export type TourModerationFormValues = z.output<typeof tourModerationSchema>

/** The wire body of a moderation action. An empty note is omitted, because the backend needs 3 or more characters. */
export function toTourModerationRequest(values: TourModerationFormValues): AdminTourModerationRequest {
  const note = values.note.trim()
  return note ? { action: values.action, note } : { action: values.action }
}
