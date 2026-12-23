import { parseServerTimestamp } from '@/lib/dateTime'
import { titles, choices, descriptions } from './sections'
import { lazy, Suspense, useState } from 'react'
import { EmptyState } from '@/components/ui/empty-state'
import { Link, useSearchParams } from 'react-router-dom'
import { RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatCurrency, formatRelativeTime } from '@/lib/format'
import { field, panel, Pending } from '../customers/shared'
import { ops, url } from './api'
import { Action } from './Action'
import { actions, Detail } from './Detail'
import { RecordView } from './Record'
const Map = lazy(() => import('./Map'))
const day = (iso?: string | null) =>
  parseServerTimestamp(iso)?.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' })
export default function Workspace() {
  const [filters, showFilters] = useState(false)
  const [params, setParams] = useSearchParams()
  const view = params.get('view') || 'inbox'
  const accessQuery = ops.useOperationsQuery({ section: 'access' })
  const meta = accessQuery.currentData
  const role = meta?.access?.role
  const root = role === 'super_admin',
    agent = role === 'agent'
  const tabs = Object.keys(titles).filter((t) =>
    ['finance', 'campaigns', 'team'].includes(t)
      ? meta?.access?.modules.includes(t) || (t === 'team' && agent)
      : !['audit', 'staff', 'health'].includes(t) || root,
  )
  const search = new URLSearchParams(params)
  search.delete('view')
  search.delete('limit')
  const param = (k: string) => params.get(k) || undefined
  const raw = Number(params.get('offset'))
  const offset = Number.isSafeInteger(raw) && raw > 0 ? Math.min(1000000, Math.floor(raw / 25) * 25) : 0
  const query = ops.useOperationsQuery(
    {
      section: view,
      params: {
        offset,
        q: param('q'),
        city: param('city'),
        state: param('state'),
        product: param('product'),
        platform: param('platform'),
        source: param('source'),
        start: param('start'),
        end: param('end'),
        agent: param('agent') ? Number(param('agent')) : undefined,
      },
    },
    {
      skip: !role || !tabs.includes(view),
      refetchOnMountOrArgChange: true,
    },
  )
  if (!meta?.access || accessQuery.isError) return <Pending query={accessQuery} />
  if (['property', 'journey', 'work'].includes(view))
    return <Detail view={view} id={Number(params.get('target'))} standalone />
  if (!tabs.includes(view)) return <Link to="/operations">Return to your inbox</Link>
  const data = query.currentData
  const paged = (n: number) => {
    const next = new URLSearchParams(params)
    next.set('offset', String(n))
    setParams(next)
    window.scrollTo(0, 0)
  }
  const filter = (k: string, label: string, options: string[]) => (
    <select className={field} name={k} aria-label={label} defaultValue={params.get(k) || ''}>
      <option value="">{label}</option>
      {options.map((v) => (
        <option key={v}>{v}</option>
      ))}
    </select>
  )
  const input = (k: string, name: string, type = 'text') => (
    <label className="grid min-w-0 gap-1 text-xs text-muted-foreground">
      {type === 'date' && name}
      <input
        className={field}
        name={k}
        type={type}
        aria-label={name}
        placeholder={name}
        maxLength={k === 'q' ? 100 : undefined}
        defaultValue={params.get(k) || ''}
      />
    </label>
  )
  const events = ['inbox', 'calendar', 'activity'].includes(view),
    inventory = ['market', 'properties'].includes(view)
  return (
    <div className="min-w-0 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            {agent ? 'My assignments' : root ? 'Super admin' : 'Admin'}
          </p>
          <h1 className="text-3xl font-semibold">Operations</h1>
        </div>
        <div className={actions}>
          {root && <Action label="Queue rules" cmd={{ action: 'Rules' }} />}
          {meta.access.modules.includes('assistant') && (
            <Action label="Prioritize work" cmd={{ action: 'Ask', title: 'Summarize' }} />
          )}
          <Action label="New task" cmd={{ action: 'Create' }} />
        </div>
      </header>
      <select
        aria-label="Operations section"
        value={view}
        className={field + ' w-full md:hidden'}
        onChange={(e) => setParams({ view: e.target.value })}
      >
        {tabs.map((t) => (
          <option key={t} value={t}>
            {titles[t]}
          </option>
        ))}
      </select>
      <nav aria-label="Operations sections" className="hidden md:flex flex-wrap gap-1 border-b pb-3">
        {tabs.map((t) => (
          <Link
            key={t}
            aria-current={t === view ? 'page' : undefined}
            className={
              'rounded-lg px-3 py-2 text-sm font-medium ' +
              (view === t ? 'bg-primary text-primary-foreground' : 'hover:bg-muted text-muted-foreground')
            }
            to={url(t)}
          >
            {titles[t]}
          </Link>
        ))}
      </nav>
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">{titles[view]}</h2>
          <div className={actions}>
            {data?.items?.length &&
            ['people', 'properties', 'finance', 'market', 'activity'].includes(view) ? (
              <Action label="Export page" cmd={{ action: 'Export', title: view }} download={data.items} />
            ) : null}
            {view === 'campaigns' && <Action label="Draft campaign" cmd={{ action: 'Draft' }} />}
            <Button
              variant="ghost"
              size="sm"
              disabled={query.isFetching}
              onClick={() => {
                void query.refetch()
                void accessQuery.refetch()
              }}
            >
              <RefreshCw size={14} /> Refresh
            </Button>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {descriptions[view]}{' '}
          {view === 'inbox' && 'Undated requests use a ' + meta.rules.sla_hours + 'h response window.'}{' '}
          {data && 'Updated ' + formatRelativeTime(data.at)}
        </p>
        {!['health', 'campaigns', 'staff'].includes(view) && (
          <>
            <Button
              className="md:hidden"
              variant="outline"
              size="sm"
              aria-expanded={filters}
              onClick={() => showFilters(!filters)}
            >
              {filters ? 'Hide filters' : 'Search and filter'}
              {search.size > 0
                ? ' · ' +
                  search
                    .toString()
                    .split('&')
                    .filter((x) => !x.startsWith('offset=')).length
                : ''}
            </Button>
            <form
              key={params.toString()}
              className={(filters ? 'flex' : 'hidden') + ' md:flex flex-wrap items-end gap-2'}
              onSubmit={(e) => {
                e.preventDefault()
                const next = new URLSearchParams({ view })
                new FormData(e.currentTarget).forEach((v, k) => {
                  if (typeof v === 'string' && v.trim()) next.set(k, v.trim())
                })
                showFilters(false)
                setParams(next)
              }}
            >
              {!['market', 'finance'].includes(view) && input('q', 'Search')}
              {(inventory || events || view === 'people') && input('city', 'City')}
              {choices[view] &&
                filter(
                  'state',
                  'All filters',
                  choices[view].filter((v) => !agent || !['High intent', 'Unassigned'].includes(v)),
                )}
              {inventory && filter('product', 'All purposes', ['rent', 'buy', 'short_stay'])}
              {events && filter('product', 'All products', meta.products)}
              {view === 'people' && (
                <>
                  {input('source', 'Source')}
                  {input('platform', 'Platform')}
                </>
              )}
              {!agent && !['audit', 'finance'].includes(view) && (
                <select
                  className={field}
                  aria-label="Agent"
                  name="agent"
                  defaultValue={params.get('agent') || ''}
                >
                  <option value="">All agents</option>
                  {meta.agents.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
              {view !== 'team' && (
                <>
                  {input('start', 'From · IST', 'date')}
                  {input('end', 'Through · IST', 'date')}
                </>
              )}
              <Button type="submit">
                <Search size={15} /> Apply
              </Button>
              <Link className="p-2 text-sm text-primary" to={url(view)}>
                Reset
              </Link>
            </form>
          </>
        )}
      </section>
      {!data || query.isError ? (
        <Pending query={query} />
      ) : (
        <>
          {data.totals && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {Object.entries(data.totals).map(([k, v]) => (
                <div key={k} className={panel}>
                  <p className="capitalize">{k}</p>
                  <strong>{view !== 'finance' || k === 'failures' ? v : formatCurrency(v || 0)}</strong>
                </div>
              ))}
            </div>
          )}
          {view === 'market' && (
            <Suspense fallback="Loading map…">
              <p className="text-sm text-muted-foreground">
                Localities on page {offset / 25 + 1} · {data.items.length} results
              </p>
              <Map key={params.toString()} items={data.items} />
            </Suspense>
          )}
          {view === 'health' && <p>Database size · {((data.size ?? 0) / 1048576).toFixed(1)} MiB</p>}
          {view === 'campaigns' && !data.enabled && <p>Delivery disabled · Drafts only</p>}
          {!data.items.length && (
            <EmptyState
              title="No records in this view"
              description={offset > 0 ? 'Try the previous page.' : 'Check your filters or come back later.'}
            />
          )}
          <div className="grid gap-3 xl:grid-cols-2">
            {data.items.map((r, i) => (
              <div
                key={view + String(r.id ?? r.ref ?? i) + String(r.product) + String(r.kind)}
                className="contents"
              >
                {view === 'calendar' && (i === 0 || day(r.due) !== day(data.items[i - 1].due)) && (
                  <h3 className="col-span-full font-semibold">{day(r.due)} · IST</h3>
                )}
                <article className="min-w-0 space-y-2 break-words rounded-xl border bg-card p-4 text-sm">
                  <RecordView view={view} r={r} data={data} />
                </article>
              </div>
            ))}
          </div>
          {(offset > 0 || data.more) && (
            <div className="flex items-center justify-between">
              <Button variant="outline" disabled={!offset} onClick={() => paged(offset - 25)}>
                Previous
              </Button>
              Page {offset / 25 + 1}
              <Button variant="outline" disabled={!data.more} onClick={() => paged(offset + 25)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
