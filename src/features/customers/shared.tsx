import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatNumber, formatCurrency } from '@/lib/format'
import type { Person } from './api'
export const field = 'min-h-10 rounded-md border bg-background px-3 py-2 text-sm max-w-full'
export const panel =
  'rounded-cohere-md border border-cohere-card-border bg-card/60 p-4 sm:p-5 space-y-4 min-w-0'
export const stages = [
  'New',
  'Assigned',
  'Contacted',
  'Qualified',
  'Visit scheduled',
  'Negotiation',
  'Converted',
  'Lost',
  'Follow-up',
  'Inactive',
]
export const queues = [
  'Priority',
  'Uncontacted',
  'Overdue',
  'Tasks',
  'Unassigned',
  'Inactive',
  'No results',
  'Upcoming',
  'Missed',
  'Failed payments',
]
export const kinds = [
  'Signup',
  'Session',
  'Search',
  'View',
  'Liked',
  'Passed',
  'Callback',
  'Visit',
  'Booking',
  'Tour created',
  'Tour activity',
  'Profile view',
  'Maintenance',
  'Contact',
  'Intent',
]
export const personName = (p: Person) => p.full_name || 'Customer #' + p.id
export function budget(p: Person) {
  const min = p.budget_min ?? p.flatmates_budget_min,
    max = p.budget_max ?? p.flatmates_budget_max
  if (min == null && max == null) return 'No budget recorded'
  if (min == null) return 'Up to ' + formatCurrency(max)
  if (max == null) return 'From ' + formatCurrency(min)
  return formatCurrency(min) + ' – ' + formatCurrency(max)
}
export function Pending({ query }: { query: { isError: boolean; refetch: () => unknown } }) {
  return query.isError ? (
    <div role="alert" className={panel}>
      Couldn’t load this section.{' '}
      <Button variant="outline" onClick={() => void query.refetch()}>
        Retry
      </Button>
    </div>
  ) : (
    <Skeleton className="h-36 w-full" aria-label="Loading customer data" />
  )
}
export function Choice({
  label,
  value,
  items,
  onChange,
  all = true,
}: {
  label: string
  value: string
  items: string[]
  onChange: (value: string) => void
  all?: boolean
}) {
  return (
    <select className={field} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {all && <option value="">{label}</option>}
      {items.map((i) => (
        <option key={i}>{i}</option>
      ))}
    </select>
  )
}
export function Pager({
  offset,
  count,
  onChange,
}: {
  offset: number
  count: number
  onChange: (n: number) => void
}) {
  return (
    <div className="flex justify-end items-center gap-3 text-sm">
      <Button variant="outline" disabled={!offset} onClick={() => onChange(offset - 50)}>
        Previous
      </Button>
      Page {formatNumber(1 + offset / 50)}
      <Button variant="outline" disabled={count < 50} onClick={() => onChange(offset + 50)}>
        Next
      </Button>
    </div>
  )
}
export function Period({ days, set }: { days: number; set: (n: number) => void }) {
  return (
    <select
      className={field}
      aria-label="Reporting period"
      value={days}
      onChange={(e) => set(Number(e.target.value))}
    >
      {[1, 7, 30, 90, 180, 365].map((n) => (
        <option value={n} key={n}>
          {n === 1 ? 'Last 24 hours' : 'Last ' + n + ' days'}
        </option>
      ))}
    </select>
  )
}
