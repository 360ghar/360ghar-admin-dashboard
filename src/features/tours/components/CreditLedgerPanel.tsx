import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useGetCreditLedgerQuery } from '../api/toursAdminApi'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ErrorState } from '@/components/ui/error-state'
import { LoadingState } from '@/components/ui/loading-state'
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

function History({ userId, entries }: { userId: number; entries: CreditLedgerEntry[] }) {
  const [reason, setReason] = useState('')
  const [period, setPeriod] = useState('')
  const [cursors, setCursors] = useState<string[]>([])
  const { currentData, error, isFetching, refetch } = useGetCreditLedgerQuery({ userId, cursor: cursors[cursors.length - 1], reason, period })
  const next = currentData?.next_cursor
  const recent = new Set(entries.map(entry => entry.id))
  const rows = currentData?.items.filter(row => !recent.has(row.id))
  return <section className="space-y-3" aria-label="Ledger history">
    <h3 className="text-sm font-medium">Ledger history</h3>
    <div className="flex flex-wrap gap-3">
      <select className="rounded border bg-background p-2" aria-label="Ledger reason" value={reason}
        onChange={event => { setReason(event.target.value); setCursors([]) }}>
        <option value="">All changes</option>
        {Object.entries(CREDIT_LEDGER_REASON_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <input type="month" aria-label="Ledger month" value={period} className="rounded border bg-background p-2"
        onChange={event => { setPeriod(event.target.value); setCursors([]) }} />
    </div>
    {error && <ErrorState size="sm" title={currentData ? 'Ledger refresh failed' : 'Ledger unavailable'}
      error={error} retryLabel="Retry ledger" onRetry={() => { void refetch() }} />}
    {!currentData && !error && <LoadingState type="spinner" text="Loading entries…" />}
    {rows && !rows.length && <EmptyState size="sm"
      title={currentData?.items.length ? 'These adjustments appear above' : 'No entries match these filters'} />}
    {rows && rows.length > 0 && <Table aria-label="Ledger history">
        <TableHeader><TableRow>{['Time', 'Change', 'Reason', 'Job', 'Note', 'Admin'].map(title => <TableHead key={title}>{title}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{rows.map(entry => <TableRow key={entry.id}>
          <TableCell>{formatDateTime(entry.created_at)}</TableCell>
          <TableCell>{formatSignedCredits(entry.delta)}</TableCell>
          <TableCell>{CREDIT_LEDGER_REASON_LABELS[entry.reason]}</TableCell>
          <TableCell className="break-all">{entry.job_id ?? '—'}</TableCell>
          <TableCell className="whitespace-pre-wrap">{entry.note ?? '—'}</TableCell>
          <TableCell>{entry.created_by ?? '—'}</TableCell>
        </TableRow>)}</TableBody>
      </Table>}
    <div className="flex gap-2">
      <Button variant="outline" disabled={isFetching || !cursors.length} onClick={() => setCursors(cursors.slice(0,-1))}>Newer entries</Button>
      <Button variant="outline" disabled={isFetching || !next} onClick={() => next && setCursors([...cursors,next])}>Older entries</Button>
    </div>
  </section>
}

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
 * Use the history table for prior adjustments, grants, reserves and refunds.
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
          <History key={summary.user_id} userId={summary.user_id} entries={entries} />
        </div>
      </CardContent>
    </Card>
  )
}

export default CreditLedgerPanel
