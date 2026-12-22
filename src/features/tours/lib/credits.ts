import { formatNumber } from '@/lib/format'
import type { AdminTourCreditSummary } from '@/types/tours'

/**
 * A credit change with its sign: `+50`, `-10`, `0`. Zero has no sign. `-0 === 0`, so negative zero
 * (for example `-summary.used` when no job used credits) also gives `0`, not the `-0` of `Intl.NumberFormat`.
 */
export function formatSignedCredits(value: number): string {
  if (value === 0) return formatNumber(0)
  return value > 0 ? `+${formatNumber(value)}` : formatNumber(value)
}

/**
 * Credits of this month's `monthly_grant` ledger row.
 *
 * `summary.monthly_grant` is the grant of the entitlement. When an admin changes it after the user got this
 * month's grant, the new grant starts next month, so it is not this month's row. The balance is the sum of the
 * month's rows (grant, job reserves, refunds, adjustments), so the grant row is the balance less the other sums.
 */
export function grantThisMonth(summary: AdminTourCreditSummary): number {
  return summary.balance + summary.used - summary.refunded - summary.adjusted
}
