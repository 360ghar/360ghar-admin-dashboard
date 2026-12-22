import { describe, expect, it } from 'vitest'
import type { AdminTourCreditSummary } from '@/types/tours'
import { formatSignedCredits, grantThisMonth } from '../lib/credits'

describe('formatSignedCredits', () => {
  it('gives a plus sign to a positive change and a minus sign to a negative change', () => {
    expect(formatSignedCredits(50)).toBe('+50')
    expect(formatSignedCredits(1500)).toBe('+1,500')
    expect(formatSignedCredits(-10)).toBe('-10')
  })

  it('writes 0 with no sign, also for negative zero', () => {
    // The ledger panel shows `-summary.used`, which is -0 when no job used credits.
    expect(formatSignedCredits(0)).toBe('0')
    expect(formatSignedCredits(-0)).toBe('0')
  })
})

describe('grantThisMonth', () => {
  it('is the balance less the job reserves, refunds and adjustments of the month', () => {
    const summary = {
      tier: 'agent', monthly_grant: 500, period: '2026-12', balance: -20, used: 220, refunded: 0, adjusted: 0,
      resets_at: '2027-01-01T00:00:00Z', costs: {}, user_id: 5, granted_by: 1,
    } satisfies AdminTourCreditSummary
    expect(grantThisMonth(summary)).toBe(200)
  })

  it('takes the refunds and the admin adjustments away from the balance', () => {
    // 300 granted - 220 used + 40 refunded + 10 adjusted = 130.
    const summary = {
      tier: 'agent', monthly_grant: 500, period: '2026-12', balance: 130, used: 220, refunded: 40, adjusted: 10,
      resets_at: '2027-01-01T00:00:00Z', costs: {}, user_id: 5, granted_by: 1,
    } satisfies AdminTourCreditSummary
    expect(grantThisMonth(summary)).toBe(300)
  })
})
