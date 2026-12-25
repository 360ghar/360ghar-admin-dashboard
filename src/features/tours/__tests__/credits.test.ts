import * as fc from 'fast-check'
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

  it('finds the grant of the month in any ledger, also after the entitlement changed', async () => {
    const amount = fc.integer({ min: 0, max: 1_000_000 })
    const rows = fc.array(fc.tuple(fc.constantFrom('reserve' as const, 'refund' as const, 'adjust' as const), amount, fc.boolean()), { maxLength: 40 })
    await fc.assert(fc.property(amount, amount, rows, (grant, newGrant, ledger) => {
      const deltas = ledger.map(([reason, value, down]) => ({ reason, delta: reason === 'reserve' || (reason === 'adjust' && down) ? -value : value }))
      const sum = (reason?: string) => deltas.filter((row) => !reason || row.reason === reason).reduce((total, row) => total + row.delta, 0)
      const summary = {
        tier: 'agent', monthly_grant: newGrant, period: '2026-12', balance: grant + sum(), used: -sum('reserve'), refunded: sum('refund'), adjusted: sum('adjust'),
        resets_at: '2027-01-01T00:00:00Z', costs: {}, user_id: 5, granted_by: 1,
      } satisfies AdminTourCreditSummary
      expect(grantThisMonth(summary)).toBe(grant)
    }))
  })

  it('writes a sign that matches the value for any change', async () => {
    await fc.assert(fc.property(fc.integer({ min: -1e9, max: 1e9 }), (value) => {
      const text = formatSignedCredits(value)
      expect(text.startsWith('+')).toBe(value > 0)
      expect(text.startsWith('-')).toBe(value < 0)
      expect(Number(text.replace(/[+,]/g, ''))).toBe(value)
    }), { examples: [[0], [1], [-1]] })
  })
})
