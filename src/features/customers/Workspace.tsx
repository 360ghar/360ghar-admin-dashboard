import { pageOffset } from './pagination'
import { DataTable } from '@/components/ui/data-table'
import type { ColumnDef } from '@tanstack/react-table'
import { Leads } from './Leads'
import { createContext, useContext, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/ui/page-header'
import { formatDateTime, formatNumber, formatRelativeTime, humanize } from '@/lib/format'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useFilterPersistence } from '@/hooks/useFilterPersistence'
import { useUserRole } from '@/hooks/useUserRole'
import { customers, type Person } from './api'
import { Actions } from './Actions'
import { Timeline, Audit } from './Timeline'
import { Reports } from './Insights'
import { stages, queues, panel, field, Choice, Pending, Pager, budget, personName } from './shared'
const columns: Record<string, (p: Person) => string | null> = {
  Score: (p) => formatNumber(p.score),
  Stage: (p) => p.stage,
  Source: (p) => p.source,
  Intent: (p) => p.intent && humanize(p.intent),
  Location: (p) => p.city,
  Budget: budget,
  'Last activity': (p) => formatRelativeTime(p.last_active),
  Agent: (p) => p.agent || 'Unassigned',
  'Follow-up': (p) => (p.next_task ? p.next_task + ' · ' + formatDateTime(p.due) : null),
  Tags: (p) => p.labels,
  Campaign: (p) => p.campaign,
  Joined: (p) => formatDateTime(p.created_at),
  Platform: (p) => p.platform && humanize(p.platform),
  Phone: (p) => (p.phone_verified ? 'Verified' : 'Unverified'),
  Status: (p) => (p.is_active ? 'Active' : 'Suspended'),
}
const views = ['Directory', 'Leads', 'Pipeline', 'Activity', 'Reports', 'Audit']
const filters = ['source', 'intent', 'city', 'platform', 'agent', 'campaign']
function segmentLabel(s: string) {
  try {
    return decodeURIComponent(s.split('|')[0])
  } catch {
    return 'Invalid saved segment'
  }
}
function Pipeline({ rows }: { rows: Person[] }) {
  return (
    <div className="flex overflow-x-auto gap-3 pb-4">
      {stages.map((stage) => (
        <div className="bg-muted/40 p-3 rounded-md min-w-60 flex-1 space-y-2" key={stage}>
          <h3 className="text-sm font-semibold">
            {stage} · {rows.filter((p) => p.stage === stage).length}
          </h3>
          {rows
            .filter((p) => p.stage === stage)
            .map((p) => (
              <div className={panel} key={p.id}>
                <Link className="text-primary" to={'/users/' + p.id}>
                  {personName(p)}
                </Link>
                <p className="text-sm">
                  {humanize(p.intent)} · {p.score} pts
                  <br />
                  {p.agent || 'Unassigned'}
                </p>
                <Actions people={[p]} variant="outline" />
              </div>
            ))}
        </div>
      ))}
    </div>
  )
}
type Selection = {
  rows: Person[]
  ids: number[]
  selected: Person[]
  choose: (ids: number[]) => void
}
const SelectionContext = createContext<Selection | null>(null)
function useSelection() {
  const selection = useContext(SelectionContext)
  if (!selection) throw new Error('Selection requires a customer table')
  return selection
}
// Stable renderer types preserve keyboard focus when the selection changes.
const selectionColumn: ColumnDef<Person> = {
  id: 'select',
  header: function SelectPage() {
    const { rows, selected, choose } = useSelection()
    return (
      <input
        aria-label="Select page"
        type="checkbox"
        checked={!!rows.length && selected.length === rows.length}
        onChange={(e) => choose(e.target.checked ? rows.map((p) => p.id) : [])}
      />
    )
  },
  cell: function SelectCustomer({ row: { original: p } }) {
    const { ids, choose } = useSelection()
    return (
      <input
        type="checkbox"
        aria-label={'Select ' + personName(p)}
        checked={ids.includes(p.id)}
        onChange={(e) => choose(e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id))}
      />
    )
  },
}
function CustomerTable({ cols, ...selection }: Selection & { cols: string[] }) {
  const definitions: ColumnDef<Person>[] = [
    selectionColumn,
    {
      id: 'customer',
      header: 'Customer',
      cell: ({ row: { original: p } }) => (
        <>
          <Link className="font-medium text-primary" to={'/users/' + p.id}>
            {personName(p)}
          </Link>
          <div className="text-xs text-muted-foreground">#{p.id}</div>
        </>
      ),
    },
    ...cols.map((name): ColumnDef<Person> => ({
      id: name,
      header: name,
      cell: ({ row }) => {
        const value = columns[name](row.original)
        return (
          <div className="line-clamp-2 max-w-64" title={value ?? ''}>
            {value ?? '—'}
          </div>
        )
      },
    })),
  ]
  return (
    <SelectionContext.Provider value={selection}>
      <DataTable columns={definitions} data={selection.rows} maxHeightClassName="max-h-[65vh]" />
    </SelectionContext.Provider>
  )
}
function useDirectoryPreferences() {
  const { user } = useUserRole()
  return useFilterPersistence({
    key: 'customerViews',
    accountId: user?.supabase_user_id,
    defaultValue: { columns: Object.keys(columns).slice(0, 9), segments: [] as string[] },
    arrayItemTypes: { columns: 'string', segments: 'string' },
  })
}
function Directory({
  board,
  preferences,
}: {
  board: boolean
  preferences: ReturnType<typeof useDirectoryPreferences>
}) {
  const { filters: prefs, setFilters: save } = preferences
  const [params, set] = useSearchParams()
  const [ids, choose] = useState<number[]>([])
  const { state } = useLocation() as { state?: { customerSearch?: string } }
  // Keep personal search terms out of shared links and request logs.
  const term = state?.customerSearch ?? params.get('q') ?? ''
  const searchBox = useRef<HTMLInputElement>(null) // Not in state: every key would render the whole table.
  const [name, rename] = useState('')
  const get = (k: string) => (k === 'q' ? term : params.get(k) || '')
  const offset = pageOffset(get('offset'))
  const update = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (k !== 'offset') next.delete('offset')
    if (v) next.set(k, v)
    else next.delete(k)
    next.delete('q')
    set(next, { state: { customerSearch: k === 'q' ? v : term } })
    choose([])
  }
  const query = customers.useDirectoryQuery({
    q: term || undefined,
    queue: get('queue') || undefined,
    stage: get('stage') || undefined,
    sort: get('sort') || undefined,
    city: get('city') || undefined,
    source: get('source') || undefined,
    agent: get('agent') || undefined,
    platform: get('platform') || undefined,
    intent: get('intent') || undefined,
    campaign: get('campaign') || undefined,
    offset: offset || undefined,
    joined_days: get('joined_days') ? Number(get('joined_days')) : undefined,
    budget: get('budget') ? Number(get('budget')) : undefined,
    verified: get('verified') ? get('verified') === 'true' : undefined,
    active: get('active') ? get('active') === 'true' : undefined,
    onboarded: get('onboarded') ? get('onboarded') === 'true' : undefined,
  })
  const rows = query.currentData
  const selected = rows?.filter((p) => ids.includes(p.id)) ?? []
  const cols = prefs.columns.filter((k) => Object.prototype.hasOwnProperty.call(columns, k))
  const restore = (v: string) => {
    const next = new URLSearchParams(v)
    const restored = next.get('q') ?? ''
    next.delete('q')
    set(next, { state: { customerSearch: restored } })
    choose([])
  }
  return (
    <section className={panel}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          update('q', searchBox.current?.value.trim() ?? '')
        }}
        className="flex flex-wrap gap-2"
      >
        <input
          type="search"
          maxLength={100}
          aria-label="Search customers"
          className={field + ' flex-1 min-w-48'}
          ref={searchBox}
          defaultValue={term}
          placeholder="Name, ID, tag, source or city"
        />
        <Button variant="secondary">Search</Button>
        <Choice label="All queues" items={queues} value={get('queue')} onChange={(s) => update('queue', s)} />
        <Choice label="All stages" items={stages} value={get('stage')} onChange={(s) => update('stage', s)} />
        <select
          aria-label="Sort customers"
          className={field}
          value={get('sort')}
          onChange={(e) => update('sort', e.target.value)}
        >
          <option value="">Highest score</option>
          <option value="new">Newest first</option>
          <option value="active">Last active</option>
          <option value="due">Next follow-up</option>
        </select>
        <Button variant="ghost" type="button" onClick={() => restore(board ? 'view=Pipeline' : '')}>
          Reset
        </Button>
      </form>
      <details>
        <summary className="cursor-pointer text-sm text-primary">Filters, saved segments & columns</summary>
        <form
          key={params.toString()}
          className="flex flex-wrap gap-2 mt-3"
          onSubmit={(e) => {
            e.preventDefault()
            const next = new URLSearchParams(params)
            next.delete('offset')
            new FormData(e.currentTarget).forEach((v, k) =>
              typeof v === 'string' && v ? next.set(k, v) : next.delete(k),
            )
            set(next, { state: { customerSearch: term } })
            choose([])
          }}
        >
          {filters.map((k) => (
            <input
              className={field + ' w-36 placeholder:capitalize'}
              key={k}
              name={k}
              aria-label={k}
              placeholder={k}
              defaultValue={get(k)}
            />
          ))}
          <select
            className={field}
            name="verified"
            aria-label="Phone verification"
            defaultValue={get('verified')}
          >
            <option value="">Any phone</option>
            <option value="true">Verified</option>
            <option value="false">Unverified</option>
          </select>
          <input
            type="number"
            name="budget"
            min={0}
            placeholder="Max budget ₹"
            aria-label="Max budget"
            className={field + ' w-40'}
            defaultValue={get('budget')}
          />
          <input
            type="number"
            name="joined_days"
            min={1}
            max={3650}
            placeholder="Joined in days"
            aria-label="Joined within days"
            className={field + ' w-40'}
            defaultValue={get('joined_days')}
          />
          {['active', 'onboarded'].map((k) => (
            <select key={k} name={k} className={field} aria-label={k} defaultValue={get(k)}>
              <option value="">Any {k === 'active' ? 'status' : 'onboarding'}</option>
              <option value="true">{k === 'active' ? 'Active' : 'Onboarded'}</option>
              <option value="false">{k === 'active' ? 'Suspended' : 'Incomplete'}</option>
            </select>
          ))}
          <Button>Apply</Button>
        </form>
        <div className="flex flex-wrap gap-3 text-sm py-4">
          {Object.keys(columns).map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={cols.includes(k)}
                onChange={(e) =>
                  save({ columns: e.target.checked ? [...cols, k] : cols.filter((c) => c !== k) })
                }
              />{' '}
              {k}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            className={field}
            aria-label="Segment name"
            maxLength={36}
            value={name}
            onChange={(e) => rename(e.target.value)}
            placeholder="Segment name"
          />
          <Button
            variant="outline"
            disabled={!name.trim()}
            onClick={() => {
              const next = new URLSearchParams(params)
              next.delete('offset')
              if (term) next.set('q', term)
              else next.delete('q')
              save({
                segments: [encodeURIComponent(name.trim()) + '|' + next.toString(), ...prefs.segments].slice(
                  0,
                  15,
                ),
              })
              rename('')
            }}
          >
            Save current filters
          </Button>
        </div>
      </details>
      <div className="flex gap-2 flex-wrap">
        {prefs.segments.map((s, i) => (
          <span key={i} className="text-sm rounded-md bg-muted px-3 py-1">
            <button disabled={!s.includes('|')} onClick={() => restore(s.split('|')[1])}>
              {segmentLabel(s)}
            </button>{' '}
            <button
              aria-label="Delete segment"
              onClick={() => save({ segments: prefs.segments.filter((_, j) => i !== j) })}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      {['q', ...filters, 'verified', 'active', 'onboarded', 'joined_days', 'budget'].filter(get).map((k) => (
        <Button
          key={k}
          size="sm"
          variant="outline"
          onClick={() => update(k, '')}
        >
          {k} · {get(k)} ×
        </Button>
      ))}
      {!rows || query.isError ? (
        <Pending query={query} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <strong className="mr-auto">
              {rows.length ? formatNumber(rows[0].matches) + ' customers' : 'No customers on this page'}
            </strong>
            {board ? (
              'Showing current page by stage'
            ) : (
              <>
                <span>{selected.length} selected</span>
                <Actions people={selected} done={() => choose([])} />
              </>
            )}
          </div>
          {board ? (
            <Pipeline rows={rows} />
          ) : (
            <CustomerTable rows={rows} ids={ids} selected={selected} cols={cols} choose={choose} />
          )}
          <Pager
            offset={offset}
            more={offset + rows.length < (rows[0]?.matches ?? 0)}
            count={rows.length}
            onChange={(n) => update('offset', String(n))}
          />
        </>
      )}
    </section>
  )
}
export default function Workspace() {
  useDocumentTitle('Customer CRM')
  const preferences = useDirectoryPreferences()
  const [params] = useSearchParams()
  const access = customers.useCustomerAccessQuery()
  const view = params.get('view') || 'Directory'
  const location = useLocation()
  const days = Math.min(365, Math.max(0, Math.floor(Number(params.get('days')) || 0)))
  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Customer CRM"
        description={
          'Review customer journeys and coordinate follow-ups. CRM access · ' + (access.data?.role ?? '…')
        }
        actions={
          <Button asChild variant="outline">
            <Link to="/crm?queue=Tasks&sort=due">Follow-ups</Link>
          </Button>
        }
      />
      <nav className="flex gap-1 overflow-auto">
        {views.map((v) => (
          <Link
            key={v}
            className="text-sm px-4 py-2 rounded-md aria-[current=page]:bg-primary/15 aria-[current=page]:text-primary hover:bg-muted"
            aria-current={view === v ? 'page' : undefined}
            to={'/crm?view=' + v}
          >
            {v}
          </Link>
        ))}
      </nav>
      {view === 'Leads' ? (
        <Leads />
      ) : view === 'Activity' ? (
        <Timeline key={location.search} initial={params.get('kind') ?? ''} period={days} />
      ) : view === 'Audit' ? (
        <Audit />
      ) : view === 'Reports' ? (
        <Reports key={days} initial={days || 30} />
      ) : (
        <Directory preferences={preferences} key={location.key} board={view === 'Pipeline'} />
      )}
    </div>
  )
}
