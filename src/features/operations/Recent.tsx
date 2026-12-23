import { EmptyState } from '@/components/ui/empty-state'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Building2, UsersRound, ChevronRight } from 'lucide-react'
import { Pending, panel } from '../customers/shared'
import { formatCurrency, formatRelativeTime, formatDateTime } from '@/lib/format'
import { ops, url, type Row } from './api'
export function Identity({ r, home }: { r: Row; home: boolean }) {
  const title = home ? r.title || 'Listing #' + r.id : r.full_name || 'Customer #' + r.id
  return (
    <Link
      to={url(home ? 'property' : 'journey', r.id)}
      className="group flex min-w-0 flex-1 items-center gap-3 py-3 text-sm"
    >
      <span
        className={
          'grid h-11 w-11 shrink-0 place-items-center overflow-hidden bg-primary/10 font-semibold text-primary ' +
          (home ? 'rounded-lg' : 'rounded-full')
        }
      >
        {r.image ? (
          <img
            alt=""
            src={r.image}
            referrerPolicy="no-referrer"
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : home ? (
          <Building2 size={19} />
        ) : (
          title.slice(0, 2).toUpperCase()
        )}
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block truncate font-semibold group-hover:text-primary">{title}</strong>
        <span className="block truncate text-xs text-muted-foreground">
          {(home ? [r.locality, r.city, r.purpose] : [r.source, r.intent, r.city])
            .filter(Boolean)
            .join(' · ') || 'Details pending'}
        </span>
      </span>
      <span className="text-right">
        <span className="block text-xs font-medium">
          {home
            ? formatCurrency(r.base_price) +
              (r.purpose === 'rent' ? '/month' : r.purpose === 'short_stay' ? '/night' : '')
            : r.stage}
        </span>
        <time className="text-xs text-muted-foreground" title={formatDateTime(r.created_at)}>
          {formatRelativeTime(r.created_at)}
        </time>
      </span>
      <ChevronRight className="hidden text-muted-foreground sm:block" size={15} />
    </Link>
  )
}
function List({ home, assigned }: { home: boolean; assigned: boolean }) {
  const view = home ? 'properties' : 'people',
    Icon = home ? Building2 : UsersRound
  const query = ops.useOperationsQuery({ section: view, params: { limit: 5 } }, { pollingInterval: 120000 })
  return (
    <section className={panel}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Icon size={18} className="text-primary" />
          {home ? 'Recent properties' : 'Recent users'}
        </h2>
        <Link
          className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary"
          to={url(view)}
        >
          View all <ArrowUpRight size={14} />
        </Link>
      </div>
      <p className="text-xs text-muted-foreground">
        {assigned ? 'Assigned to you · ' : ''}
        {home ? 'Newest listings by date added' : 'New accounts by creation time'}
      </p>
      {!query.currentData || query.isError ? (
        <Pending query={query} />
      ) : query.currentData.items?.length ? (
        <div className="divide-y">
          {query.currentData.items.map((r) => (
            <Identity key={r.id} r={r} home={home} />
          ))}
        </div>
      ) : (
        <EmptyState title={home ? 'No listings yet' : 'No accounts yet'} />
      )}
    </section>
  )
}
const counters = [
  ['pending', 'Open inbox', url('inbox')],
  ['overdue', 'Overdue', url('inbox') + '&state=Overdue'],
  ['callbacks', 'Callbacks', url('inbox') + '&state=Callback'],
  ['visits', 'Visits · next 24h', url('calendar') + '&product=Visits&state=Next+24h'],
  ['listings', 'Listings · past 24h', url('properties') + '&state=Added+in+24h'],
  ['accounts', 'Accounts · past 24h', url('people') + '&state=Created+in+24h'],
] as const

export function Recent({ assigned }: { assigned: boolean }) {
  const query = ops.useOperationsQuery({ section: 'summary' }, { pollingInterval: 120000 })
  const totals = query.currentData?.totals
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {query.isError || !totals ? (
        <Pending query={query} />
      ) : (
        totals && (
          <nav
            aria-label="Operations overview"
            className="col-span-full grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 xl:grid-cols-6"
          >
            {counters.map(([key, label, to]) => (
              <Link key={key} to={to} className="grid gap-1 bg-card p-3 transition-colors hover:bg-muted">
                <span className="text-xs font-medium text-muted-foreground">{label}</span>
                <span
                  className={
                    'text-2xl font-semibold tabular-nums ' +
                    (key === 'overdue' && totals[key] > 0 ? 'text-destructive' : '')
                  }
                >
                  {totals[key] ?? '—'}
                </span>
              </Link>
            ))}
          </nav>
        )
      )}
      <List home assigned={assigned} />
      <List home={false} assigned={assigned} />
    </div>
  )
}
