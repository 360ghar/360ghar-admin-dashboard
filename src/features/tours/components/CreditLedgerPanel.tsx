import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate, formatDateTime, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { AdminTourCreditSummary, CreditLedgerEntry } from '@/types/tours'
import { CREDIT_LEDGER_REASON_LABELS } from '../constants'
import { formatSignedCredits, grantThisMonth } from '../lib/credits'

export interface CreditLedgerPanelProps {
  summary: AdminTourCreditSummary
  /** Ledger rows that the adjust form wrote in this browser session, newest first. */
  entries: CreditLedgerEntry[]
}

export const LEDGER_GAP_TEXT = 'Full ledger history is not available in the admin API yet.'

function BreakdownRow({ label, value, total, className }: { label: string; value: string; total?: boolean; className?: string }) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 py-1.5',
        total && 'border-t border-cohere-card-border pt-2 font-semibold',
        className,
      )}
    >
      <dt className={total ? undefined : 'text-muted-foreground'}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}

/**
 * The credit month of a user as ledger sums, and the adjustments made in this session.
 * The admin API has no list of ledger rows (gap G1 of the plan), so this is not the full history.
 */
export function CreditLedgerPanel({ summary, entries }: CreditLedgerPanelProps) {
  const granted = grantThisMonth(summary)
  const negative = summary.balance < 0

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Credit ledger</CardTitle>
        <CardDescription>Sums of the ledger rows in {summary.period} (UTC).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <dl aria-label={`Ledger sums of ${summary.period}`} className="text-sm">
          <BreakdownRow label="Monthly grant" value={formatSignedCredits(granted)} />
          <BreakdownRow label="Used by jobs" value={formatSignedCredits(-summary.used)} />
          <BreakdownRow label="Refunds" value={formatSignedCredits(summary.refunded)} />
          <BreakdownRow label="Admin adjustments" value={formatSignedCredits(summary.adjusted)} />
          <BreakdownRow label="Balance" value={formatNumber(summary.balance)} total className={negative ? 'text-destructive' : undefined} />
        </dl>
        {granted !== summary.monthly_grant && (
          <p className="text-xs text-muted-foreground">
            {`This month's grant was ${formatNumber(granted)} credits. The grant of ${formatNumber(summary.monthly_grant)} credits starts on ${formatDate(summary.resets_at)}.`}
          </p>
        )}

        <div className="space-y-2">
          <h3 className="text-sm font-medium">Adjustments in this session</h3>
          {entries.length === 0 ? (
            <EmptyState
              size="sm"
              title="No adjustments in this session"
              description="Rows that you add with Adjust credits show here until you leave the page."
            />
          ) : (
            <Table aria-label="Adjustments in this session">
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead className="text-right">Change</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead>By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap">{formatDateTime(entry.created_at)}</TableCell>
                    <TableCell className={cn('text-right tabular-nums', entry.delta < 0 && 'text-destructive')}>
                      {formatSignedCredits(entry.delta)}
                    </TableCell>
                    <TableCell>{CREDIT_LEDGER_REASON_LABELS[entry.reason] ?? entry.reason}</TableCell>
                    <TableCell className="max-w-[16rem] break-words">{entry.note || '—'}</TableCell>
                    <TableCell className="whitespace-nowrap">{entry.created_by != null ? `Admin #${entry.created_by}` : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <p className="text-xs text-muted-foreground">{LEDGER_GAP_TEXT}</p>
        </div>
      </CardContent>
    </Card>
  )
}

export default CreditLedgerPanel
