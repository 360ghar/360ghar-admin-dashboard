import { useUserRole } from '@/hooks/useUserRole'
import { useFilterPersistence } from '@/hooks/useFilterPersistence'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, ChartNoAxesCombined, Inbox } from 'lucide-react'
import { formatNumber, formatDateTime } from '@/lib/format'
import { customers } from './api'
import { Period, Pending, panel } from './shared'
const metrics = {
  active: 'Active customers',
  signups: 'New customers',
  returning_users: 'Returning',
  searches: 'Searches',
  callbacks: 'Callbacks',
  visits: 'Visits created',
  bookings: 'Bookings',
}
const events: Record<string, string> = {
  signups: 'Signup',
  searches: 'Search',
  visits: 'Visit',
  callbacks: 'Callback',
  bookings: 'Booking',
}
export function Overview() {
  const [days, set] = useState(30)
  const { user } = useUserRole()
  const { filters: widgets, setFilters: customize } = useFilterPersistence({
    key: 'customerWidgets',
    accountId: user?.supabase_user_id,
    defaultValue: { visible: Object.keys(metrics) },
    arrayItemTypes: { visible: 'string' },
  })
  const query = customers.useCustomerOverviewQuery(days, {
    pollingInterval: 120000,
    skipPollingIfUnfocused: true,
  })
  const data = query.currentData
  const peak = Math.max(1, ...(data?.series ?? []).map((r) => r.customers))
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="font-semibold text-lg">Customer pulse</h2>
          <p className="text-xs text-muted-foreground">
            Recorded customer activity compared with the previous period
          </p>
        </div>
        <details className="relative ml-auto">
          <summary className="cursor-pointer text-sm text-primary">Customize</summary>
          <div className={panel + ' absolute z-20 right-0 bg-card w-56 shadow-lg'}>
            {Object.entries(metrics).map(([k, title]) => (
              <label className="flex items-center gap-2 text-sm" key={k}>
                <input
                  type="checkbox"
                  checked={widgets.visible.includes(k)}
                  onChange={(e) =>
                    customize({
                      visible: e.target.checked
                        ? [...widgets.visible, k]
                        : widgets.visible.filter((v) => v !== k),
                    })
                  }
                />
                {title}
              </label>
            ))}
          </div>
        </details>
        <Period days={days} set={set} />
      </div>
      {!data || query.isError ? (
        <Pending query={query} />
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-2">
            {Object.entries(metrics)
              .filter(([k]) => widgets.visible.includes(k))
              .map(([key, title]) => {
                const n = data.trend[0]?.[key] ?? 0,
                  delta = n - (data.trend[1]?.[key] ?? 0)
                return (
                  <Link
                    key={key}
                    to={
                      events[key]
                        ? '/crm?view=Activity&kind=' + events[key] + '&days=' + days
                        : '/crm?view=Reports&days=' + days
                    }
                    className="group rounded-cohere-md border bg-card/70 hover:border-primary p-3"
                  >
                    <div className="text-xs text-muted-foreground">{title}</div>
                    <div className="text-2xl font-semibold tabular-nums my-2">{formatNumber(n)}</div>
                    <div className="flex justify-between text-xs">
                      <span className={delta > 0 ? 'text-cohere-action-blue' : 'text-muted-foreground'}>
                        {delta > 0 ? '+' : ''}
                        {formatNumber(delta)} vs prior
                      </span>
                      <ArrowUpRight className="size-4 group-hover:text-cohere-coral" />
                    </div>
                  </Link>
                )
              })}
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            {data.series && (
              <section className={panel + ' flex flex-col'}>
                <h2 className="font-semibold">Customer activity</h2>
                <div className="flex gap-4 text-xs text-muted-foreground">
                  <span className="border-l-4 border-cohere-action-blue pl-2">Active</span>
                  <span className="border-l-4 border-cohere-coral pl-2">New</span>
                </div>
                <div className="flex gap-1 min-h-28 flex-1 items-end">
                  {data.series.map((r) => (
                    <div
                      tabIndex={0}
                      key={r.start_at}
                      className="group relative flex-1 h-full flex items-end"
                      aria-label={
                        formatDateTime(r.start_at) + ' · ' + r.customers + ' active, ' + r.signups + ' new'
                      }
                    >
                      <div
                        className="bg-cohere-action-blue/70 w-full rounded-t-sm group-hover:bg-cohere-action-blue"
                        style={{ height: (100 * r.customers) / peak + '%' }}
                      />
                      <div
                        className="absolute bottom-0 w-full bg-cohere-coral rounded-t-sm"
                        style={{ height: (100 * r.signups) / peak + '%' }}
                      />
                      <div className="hidden group-hover:block group-focus:block absolute left-1/2 -translate-x-1/2 bottom-full z-10 p-2 bg-popover text-popover-foreground rounded-md border text-xs w-36">
                        {formatDateTime(r.start_at)}
                        <br />
                        {r.customers} active · {r.signups} new
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{days} days ago</span>
                  <span>Now</span>
                </div>
              </section>
            )}
            <div className={panel + (data.series ? ' xl:col-span-2' : ' xl:col-span-3')}>
              <div className="flex items-center gap-2">
                <Inbox className="size-5 text-cohere-coral" />
                <h2 className="font-semibold">Needs attention</h2>
                <Link className="ml-auto text-sm text-primary" to="/crm">
                  Open CRM →
                </Link>
              </div>
              <div className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                {Object.entries(data.queues).map(([label, n]) => (
                  <Link
                    key={label}
                    className="flex items-center justify-between border-b py-2 hover:text-cohere-action-blue text-sm"
                    to={'/crm?queue=' + encodeURIComponent(label)}
                  >
                    {label === 'Priority'
                      ? 'High intent · unassigned'
                      : label === 'Missed'
                        ? 'Past due visits'
                        : label}
                    <strong className="text-base tabular-nums ml-2">{formatNumber(n)}</strong>
                  </Link>
                ))}
                {data.open_reports != null && (
                  <Link
                    className="flex items-center justify-between border-b py-2 text-sm"
                    to="/flatmates/reports"
                  >
                    Open reports <strong>{data.open_reports}</strong>
                  </Link>
                )}
                <Link
                  to="/crm?view=Leads"
                  className="flex items-center justify-between border-b py-2 text-sm"
                >
                  Callback inbox <ArrowUpRight className="size-4" />
                </Link>
              </div>
              <p className="text-xs text-muted-foreground">
                Live queues · upcoming visits and unsuccessful searches cover seven days. Past due visits
                await a status update.
              </p>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
const filters: Record<string, string> = {
  Acquisition: 'source',
  Campaigns: 'campaign',
  Intent: 'intent',
  Pipeline: 'stage',
  'Agent workload': 'agent',
}
export function Reports({ initial = 30 }: { initial?: number }) {
  const [days, set] = useState(Number.isInteger(initial) && initial > 0 && initial <= 365 ? initial : 30)
  const [section, select] = useState('Acquisition')
  const q = customers.useCustomerReportsQuery(days)
  const data = q.currentData
  const rows = data?.[section] ?? []
  const keys = Object.keys(rows[0] ?? {})
  const max = Math.max(1, ...rows.map((r) => Number(r[keys[1]]) || 0))
  return (
    <section className={panel}>
      <div className="flex gap-2 flex-wrap items-center">
        <ChartNoAxesCombined className="size-5 text-cohere-coral" />
        <h2 className="font-semibold mr-auto">Growth & operations</h2>
        <Period days={days} set={set} />
      </div>
      {!data || q.isError ? (
        <Pending query={q} />
      ) : (
        <>
          <div className="flex flex-wrap gap-1">
            {Object.keys(data).map((s) => (
              <button
                key={s}
                aria-pressed={s === section}
                onClick={() => select(s)}
                className="text-sm px-3 py-2 rounded-md aria-pressed:bg-primary/15 aria-pressed:text-primary hover:bg-muted"
              >
                {s}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            {filters[section]
              ? 'Customers who joined in the period, grouped by current attributes. Links open the corresponding directory segment for this period.'
              : section === 'Signup forecast'
                ? 'Next week’s estimate uses the mean of the last four weeks. Error is the average absolute difference from actual signups across four historical predictions. This report always uses eight weeks of history.'
                : section === 'Daily retention'
                  ? 'Customers active 24–48 hours after signup, grouped by signup date.'
                  : section === 'Monthly retention'
                    ? 'Customers active on days 31–60 after signup. Choose a period longer than 60 days.'
                    : section === 'Stale listings'
                      ? 'Oldest available listings without recorded views, likes, callbacks or visits over this period.'
                      : section === 'Inventory gaps'
                        ? 'Available listings with recorded views and no callbacks in this period.'
                        : section === 'Response times'
                          ? 'Hours from each signed-in callback to the next recorded agent interaction, grouped by current agent.'
                          : section === 'Weekly retention'
                            ? 'Customers with activity on days 8–14 after signup, among cohorts with 14 days of history.'
                            : section === 'Signup funnel'
                              ? 'Customers who joined in the period and progressed through callback, visit creation and CRM conversion in order.'
                              : section === 'Local demand'
                                ? 'Search locations compared with current available inventory by exact city name. A locality can have no city match.'
                                : 'Recorded during the selected period.'}{' '}
            {rows.length === 50 ? 'Top 50 shown.' : ''}
          </p>
          {!rows.length ? (
            <p>
              {section === 'Signup forecast'
                ? 'Insufficient history. Estimates require eight weeks, 40 signups and at least six active weeks.'
                : 'No observations in this period.'}
            </p>
          ) : (
            <div className="overflow-auto max-h-96">
              <table className="w-full text-sm text-left tabular-nums whitespace-nowrap">
                <thead className="sticky top-0 bg-card z-10">
                  <tr>
                    {keys.map((k) => (
                      <th key={k} className="capitalize p-3">
                        {k.replaceAll('_', ' ')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className="border-t">
                      {keys.map((k, j) => (
                        <td key={k} className="px-3 py-3">
                          {j === 0 && ['Inventory gaps', 'Stale listings'].includes(section) ? (
                            <Link className="underline" to={'/properties/' + r.id + '/view'}>
                              #{r.id}
                            </Link>
                          ) : j === 0 &&
                            filters[section] &&
                            r[k] != null &&
                            r[k] !== '' &&
                            r[k] !== 'Unknown' ? (
                            <Link
                              className="text-primary"
                              to={
                                '/crm?joined_days=' +
                                days +
                                '&' +
                                filters[section] +
                                '=' +
                                encodeURIComponent(r[k] ?? '')
                              }
                            >
                              {r[k]} ↗
                            </Link>
                          ) : typeof r[k] === 'number' ? (
                            formatNumber(r[k])
                          ) : (
                            r[k]
                          )}
                          {j === 1 && typeof r[k] === 'number' && (
                            <div
                              className="mt-1 h-1 bg-primary/60 rounded"
                              style={{ width: (100 * r[k]) / max + '%' }}
                            />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}
