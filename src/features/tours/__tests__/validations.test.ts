import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { AdminCreditAdjust, AdminEntitlementUpdate, AdminTourModerationRequest } from '@/types/tours'
import {
  toTourModerationRequest,
  tourCreditAdjustSchema,
  tourEntitlementSchema,
  tourModerateByIdSchema,
  tourModerationSchema,
  type TourCreditAdjustFormInput,
  type TourEntitlementFormInput,
  type TourModerationFormInput,
} from '../validations'

const GRANT_MESSAGE = 'Enter a whole number from 0 to 1,000,000, or leave it empty'
const DELTA_MESSAGE = 'Enter a whole number from -100,000 to 100,000, not 0'
const ADJUST_NOTE_MESSAGE = 'Give a reason of 3 to 500 characters'
const MODERATION_NOTE_MESSAGE = 'Give a reason of 3 to 1000 characters'
const TOUR_ID_MESSAGE = 'Enter a tour id of 1 to 36 letters, digits, - or _'

/** Messages of the issues on one field. */
function fieldErrors(result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }, field: string) {
  return (result.error?.issues ?? []).filter((issue) => issue.path[0] === field).map((issue) => issue.message)
}

describe('tourEntitlementSchema', () => {
  const parse = (input: TourEntitlementFormInput) => tourEntitlementSchema.safeParse(input)

  it('gives the wire body, and an empty grant means the tier default (null)', () => {
    const body: AdminEntitlementUpdate = tourEntitlementSchema.parse({ tier: 'builder', monthly_grant: '' })
    expect(body).toEqual({ tier: 'builder', monthly_grant: null })
    expect(tourEntitlementSchema.parse({ tier: 'team', monthly_grant: '  ' })).toEqual({ tier: 'team', monthly_grant: null })
  })

  it('accepts whole numbers from 0 to 1,000,000', () => {
    expect(tourEntitlementSchema.parse({ tier: 'free', monthly_grant: '0' }).monthly_grant).toBe(0)
    expect(tourEntitlementSchema.parse({ tier: 'free', monthly_grant: ' 250 ' }).monthly_grant).toBe(250)
    expect(tourEntitlementSchema.parse({ tier: 'free', monthly_grant: '1000000' }).monthly_grant).toBe(1_000_000)
  })

  it.each(['1000001', '-1', '1.5', '1e3', '0x10', 'abc', '5 credits'])('rejects the grant %j', (grant) => {
    expect(fieldErrors(parse({ tier: 'agent', monthly_grant: grant }), 'monthly_grant')).toEqual([GRANT_MESSAGE])
  })

  it('rejects a tier that the backend does not know', () => {
    const result = tourEntitlementSchema.safeParse({ tier: 'gold', monthly_grant: '' })
    expect(fieldErrors(result, 'tier')).toEqual(['Select a tier'])
  })
})

describe('tourCreditAdjustSchema', () => {
  const parse = (input: TourCreditAdjustFormInput) => tourCreditAdjustSchema.safeParse(input)

  it('gives the wire body with a number delta and a trimmed note', () => {
    const body: AdminCreditAdjust = tourCreditAdjustSchema.parse({ delta: ' -20 ', note: '  Refund for a bad stitch  ' })
    expect(body).toEqual({ delta: -20, note: 'Refund for a bad stitch' })
  })

  it('accepts the bounds -100,000 and 100,000', () => {
    expect(tourCreditAdjustSchema.parse({ delta: '-100000', note: 'abc' }).delta).toBe(-100_000)
    expect(tourCreditAdjustSchema.parse({ delta: '100000', note: 'abc' }).delta).toBe(100_000)
    expect(tourCreditAdjustSchema.parse({ delta: '+5', note: 'abc' }).delta).toBe(5)
  })

  it.each(['0', '-0', '+0', '100001', '-100001', '2.5', '1e3', '', '  ', 'ten'])('rejects the delta %j', (delta) => {
    expect(fieldErrors(parse({ delta, note: 'Bonus' }), 'delta')).toEqual([DELTA_MESSAGE])
  })

  it('counts the note length after trim', () => {
    expect(fieldErrors(parse({ delta: '5', note: '  ab  ' }), 'note')).toEqual([ADJUST_NOTE_MESSAGE])
    expect(fieldErrors(parse({ delta: '5', note: '' }), 'note')).toEqual([ADJUST_NOTE_MESSAGE])
    expect(fieldErrors(parse({ delta: '5', note: 'x'.repeat(501) }), 'note')).toEqual([ADJUST_NOTE_MESSAGE])
    expect(parse({ delta: '5', note: ` ${'x'.repeat(500)} ` }).success).toBe(true)
  })
})

describe('tourModerationSchema', () => {
  const parse = (input: TourModerationFormInput) => tourModerationSchema.safeParse(input)

  it('approves without a note, empty or omitted', () => {
    expect(tourModerationSchema.parse({ action: 'approve', note: '' })).toEqual({ action: 'approve', note: '' })
    expect(tourModerationSchema.parse({ action: 'approve' })).toEqual({ action: 'approve', note: '' })
    expect(tourModerationSchema.parse({ action: 'approve', note: '   ' })).toEqual({ action: 'approve', note: '' })
  })

  it('needs a reason to reject or flag', () => {
    expect(fieldErrors(parse({ action: 'reject', note: '' }), 'note')).toEqual([MODERATION_NOTE_MESSAGE])
    expect(fieldErrors(parse({ action: 'reject' }), 'note')).toEqual([MODERATION_NOTE_MESSAGE])
    expect(fieldErrors(parse({ action: 'flag', note: '   ' }), 'note')).toEqual([MODERATION_NOTE_MESSAGE])
  })

  it('counts the note length after trim for every action', () => {
    expect(fieldErrors(parse({ action: 'reject', note: '  ab  ' }), 'note')).toEqual([MODERATION_NOTE_MESSAGE])
    expect(fieldErrors(parse({ action: 'approve', note: 'ok' }), 'note')).toEqual([MODERATION_NOTE_MESSAGE])
    expect(fieldErrors(parse({ action: 'flag', note: 'x'.repeat(1001) }), 'note')).toEqual([MODERATION_NOTE_MESSAGE])
    expect(tourModerationSchema.parse({ action: 'reject', note: '  Spam images  ' })).toEqual({ action: 'reject', note: 'Spam images' })
  })

  it('rejects an action that the backend does not know', () => {
    expect(fieldErrors(tourModerationSchema.safeParse({ action: 'delete', note: 'abc' }), 'action')).toEqual(['Select an action'])
  })
})

describe('toTourModerationRequest', () => {
  it('omits an empty note and keeps a given note', () => {
    const approve: AdminTourModerationRequest = toTourModerationRequest(tourModerationSchema.parse({ action: 'approve', note: '  ' }))
    expect(approve).toEqual({ action: 'approve' })
    expect(Object.keys(approve)).toEqual(['action'])
    expect(toTourModerationRequest(tourModerationSchema.parse({ action: 'reject', note: ' Spam images ' })))
      .toEqual({ action: 'reject', note: 'Spam images' })
  })

  it('omits a whitespace note when the values do not come from the schema', () => {
    expect(toTourModerationRequest({ action: 'approve', note: '   ' })).toEqual({ action: 'approve' })
  })
})

describe('tourModerateByIdSchema', () => {
  const parse = (tourId: string, note = 'Shows a face') => tourModerateByIdSchema.safeParse({ tour_id: tourId, note })

  it('trims the tour id and the reason', () => {
    expect(tourModerateByIdSchema.parse({ tour_id: '  t-1  ', note: '  Shows a face  ' })).toEqual({ tour_id: 't-1', note: 'Shows a face' })
    const uuid = '3f2b9c1e-0000-4000-8000-000000000001'
    expect(parse(uuid).success).toBe(true)
  })

  it.each(['', '   ', 'x'.repeat(37), 'tour 1', 'a/b', 'a?b', 'a#b', '.', '..', 'a%2Fb', 'https://tours.360ghar.com/view/t-1'])(
    'rejects the tour id %j',
    (tourId) => {
      expect(fieldErrors(parse(tourId), 'tour_id')[0]).toBe(TOUR_ID_MESSAGE)
    },
  )

  it('always needs a reason of 3 to 1000 characters', () => {
    expect(fieldErrors(parse('t-1', ''), 'note')).toEqual([MODERATION_NOTE_MESSAGE])
    expect(fieldErrors(parse('t-1', '  ab  '), 'note')).toEqual([MODERATION_NOTE_MESSAGE])
    expect(fieldErrors(parse('t-1', 'x'.repeat(1001)), 'note')).toEqual([MODERATION_NOTE_MESSAGE])
    expect(parse('t-1', 'x'.repeat(1000)).success).toBe(true)
  })

  it('keeps an accepted id inside its own path segment, whatever is typed', async () => {
    const typed = fc.oneof(fc.string(), fc.uuid(), fc.constantFrom('.', '..', '../credits', 'a/b', 'a?b', 'a#b', '%2e%2e', 'a\\b', ' x '))
    await fc.assert(fc.property(typed, (tourId) => {
      const result = parse(tourId)
      if (!result.success) return
      const { pathname, search, hash } = new URL(`/admin/tours/${result.data.tour_id}/moderation`, 'https://api.example')
      expect([pathname, search, hash]).toEqual([`/admin/tours/${result.data.tour_id}/moderation`, '', ''])
    }))
    await fc.assert(fc.property(fc.uuid(), (id) => { expect(parse(id).success).toBe(true) }))
  })
})
