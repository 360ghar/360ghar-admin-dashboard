import type { ReactNode } from 'react'
import CountUp from '@/components/reactbits/CountUp'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDateTime, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { AdminTourCreditSummary } from '@/types/tours'
import { TOUR_TIER_LABELS, tourJobTypeLabel } from '../constants'

export interface CreditSummaryCardProps {
  summary: AdminTourCreditSummary
}

const COUNT_DURATION_S = 1.2

/** One `dt` + `dd` group of the totals list. The hint is a second `dd`: a group can hold only `dt` and `dd`. */
function Kpi({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="rounded-cohere-md border border-cohere-card-border bg-card/40 p-4">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1">{children}</dd>
      {hint && <dd className="mt-0.5 text-xs text-muted-foreground">{hint}</dd>}
    </div>
  )
}

/** A KPI number. `formatNumber` is a stable function: a new `format` on each render resets CountUp to 0. */
function Count({ value, className }: { value: number; className?: string }) {
  return (
    <CountUp
      to={value}
      duration={COUNT_DURATION_S}
      format={formatNumber}
      className={cn('text-2xl font-semibold tracking-tight tabular-nums', className)}
    />
  )
}

/** Tier, grant and credit use of one user in the current UTC month, and the credit cost of each job type. */
export function CreditSummaryCard({ summary }: CreditSummaryCardProps) {
  const costs = Object.entries(summary.costs)
  const negative = summary.balance < 0

  return (
    <Card>
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-lg">Credits this month</CardTitle>
          <Badge variant="secondary">{TOUR_TIER_LABELS[summary.tier] ?? summary.tier}</Badge>
        </div>
        <CardDescription>
          {summary.granted_by != null ? `Set by admin #${summary.granted_by}` : 'Follows the user role'}
          {' · '}Credits reset on {formatDateTime(summary.resets_at)}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <dl aria-label="Credit totals" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Kpi label="Monthly grant" hint="Credits each month">
            <Count value={summary.monthly_grant} />
          </Kpi>
          <Kpi label="Balance" hint={negative ? 'Below 0: new jobs fail until you add credits or the month resets' : 'Credits left'}>
            <Count value={summary.balance} className={negative ? 'text-destructive' : undefined} />
          </Kpi>
          <Kpi label="Used" hint="Reserved by jobs">
            <Count value={summary.used} />
          </Kpi>
          <Kpi label="Refunded" hint="Failed or cancelled jobs">
            <Count value={summary.refunded} />
          </Kpi>
          <Kpi label="Adjusted" hint="Admin adjustments">
            <Count value={summary.adjusted} />
          </Kpi>
          <Kpi label="Period" hint="UTC month">
            <span className="text-2xl font-semibold tracking-tight tabular-nums">{summary.period}</span>
          </Kpi>
        </dl>

        <div className="space-y-2">
          <h3 className="text-sm font-medium">Credit cost of each job type</h3>
          {costs.length === 0 ? (
            <EmptyState size="sm" title="No job costs" description="The API returned no credit cost for any job type." />
          ) : (
            <Table aria-label="Credit cost of each job type">
              <TableHeader>
                <TableRow>
                  <TableHead>Job type</TableHead>
                  <TableHead className="text-right">Credits</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {costs.map(([jobType, credits]) => (
                  <TableRow key={jobType}>
                    <TableCell>{tourJobTypeLabel(jobType)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(credits)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

export default CreditSummaryCard
