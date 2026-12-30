import { Link } from 'react-router-dom'
import { formatCurrency as price, formatDateTime as time, humanize } from '@/lib/format'
import { Pending, panel } from '../customers/shared'
import { ops, url } from './api'
import { Action } from './Action'
export const actions = 'flex flex-wrap items-center gap-2 text-sm text-primary'
export function Detail({ view, id, standalone = false }: { view: string; id: number; standalone?: boolean }) {
  const query = ops.useOperationsQuery({ section: view, params: { target: id } })
  ops.useOperationsQuery({ section: 'access' }) // For the buttons below: asked beside the record, not after it.
  const data = query.currentData
  if (!data || query.isError) return <Pending query={query} />
  const { person: p, listing: l, work: w, items, access } = data
  if (!p && !l && !w) return null
  const agent = access.role === 'agent'
  const cmd = p ? { customer: p.id } : { property_id: l?.id }
  return (
    <section className={panel + ' text-sm'}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {standalone ? (
            <>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                {p ? 'Customer journey' : l ? 'Property 360°' : w?.category + ' · #' + id}
              </p>
              <h2 className="mt-1 text-xl font-semibold">
                {p ? p.full_name || 'Customer #' + id : l ? l.title : w?.title}
              </h2>
            </>
          ) : (
            // Inside a record page, the page title already names the person or the listing.
            <h2 className="text-lg font-semibold">{p ? 'Customer journey' : 'Property 360°'}</h2>
          )}
        </div>
        <div className={actions}>
          {standalone && <Link to={url(p ? 'people' : l ? 'properties' : 'inbox')}>Back to list</Link>}
          {standalone && !w && (
            <Link to={p ? '/users/' + id : '/properties/' + id + '/view'}>Full record</Link>
          )}
          {w ? (
            !['Approved', 'Rejected', 'Resolved'].includes(w.status ?? '') && (
              <Action label="Update work" row={w} cmd={{ action: 'Update', target: id }} />
            )
          ) : (
            <Action label="Create task" cmd={{ action: 'Create', ...cmd }} />
          )}
          {p && (
            <>
              <Action label="Log contact" cmd={{ action: 'Contact', customer: id, agent: p.agent_id }} />
              <Link to={'/visits/new?customer=' + id}>Schedule visit</Link>
            </>
          )}
          {l && <Action label="Review listing" cmd={{ action: 'Review', property_id: id }} />}
        </div>
      </header>
      {w && (
        <div>
          <p>
            {w.status} · {w.priority} · Due {time(w.due)} ·{' '}
            {w.agent_id ? 'Agent #' + w.agent_id : 'Unassigned'}
          </p>
          <div className={actions}>
            {w.customer_id && <Link to={url('journey', w.customer_id)}>Customer #{w.customer_id}</Link>}
            {w.property_id && <Link to={url('property', w.property_id)}>Property #{w.property_id}</Link>}
          </div>
        </div>
      )}
      {l && (
        <div className="grid gap-2 sm:grid-cols-2">
          <p>
            {l.locality} · {l.city} · {price(l.base_price)} · {humanize(l.purpose)} · {humanize(l.status)}
          </p>
          <p>
            {data.peers} comparable listings · Median {price(data.median)}
          </p>
          <p>
            {l.views} views · {l.likes} likes · {l.enquiries} enquiries · {l.visits} visits · {l.bookings}{' '}
            bookings
          </p>
          <p>
            {l.image ? 'Photos' : 'Missing photos'} · {l.has_tour ? 'Tour ready' : 'No tour'}
            {l.possible_duplicate ? ' · Possible duplicate' : ''}
          </p>
          <p>
            Owner · {l.owner || '#' + l.owner_id} · {l.agent || 'Unassigned'}
          </p>
        </div>
      )}
      {p && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <p>
              {humanize(p.intent)} · {p.city || 'City unknown'} · {price(p.budget_min)} – {price(p.budget_max)}
            </p>
            <p>
              {p.stage} · {p.score} points · {p.agent || 'Unassigned'}
            </p>
            <p>
              {p.source} · {p.campaign || 'No campaign'} · {humanize(p.platform, 'Unknown platform')}
            </p>
            <p>
              Joined {time(p.created_at)} · Active {time(p.last_active)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {data.milestones.map((r) => (
              <div key={r.kind} className="rounded-lg border bg-muted/30 p-3">
                <strong>
                  {r.kind} · {r.total}
                </strong>
                <div className="text-xs text-muted-foreground">
                  {r.days} active days · First {time(r.first_at)}
                </div>
              </div>
            ))}
          </div>
          {data.interests.map((r) => (
            <p key={r.city}>
              {r.city || 'Other'} · {r.views} views across {r.properties} properties · Mean asking price{' '}
              {price(r.mean_price)}
            </p>
          ))}
        </>
      )}
      {!w && (
        <details open={standalone}>
          <summary className="cursor-pointer font-semibold">
            {l ? 'Matching customers' : 'Suggested properties'} · {data.matches.length}
          </summary>
          <p className="py-2 text-xs text-muted-foreground">
            Based on city, purpose and available budget data{agent ? ' within your assignments' : ''}.
          </p>
          {data.matches.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2">
              <Link className="text-primary" to={url(l ? 'journey' : 'property', r.id)}>
                {l
                  ? (r.full_name || 'Customer #' + r.id) + ' · ' + r.score + ' points'
                  : r.title + ' · ' + price(r.base_price)}
              </Link>
              <Action
                label="Staff shortlist"
                cmd={{ action: 'Shortlist', property_id: l ? id : r.id, customer: l ? r.id : id }}
              />
            </div>
          ))}
        </details>
      )}
      {[items, data.history].map((list, i) =>
        list?.length ? (
          <details key={i} open={standalone || !!w}>
            <summary className="cursor-pointer font-semibold">
              {i || w ? 'Operations history' : l ? 'Customer engagement' : 'Recent activity'} · {list.length}
            </summary>
            <div className="mt-2 max-h-80 divide-y overflow-auto">
              {list.map((r, j) => (
                <div key={j} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="break-words">
                    {l && !i && (
                      <Link className="text-primary" to={url('journey', r.id)}>
                        {r.full_name || 'User #' + r.id} ·{' '}
                      </Link>
                    )}
                    {r.kind || r.action} {r.total ? '× ' + r.total : ''} {humanize(r.detail, '')}{' '}
                    {r.property_id && (
                      <Link className="text-primary" to={url('property', r.property_id)}>
                        Listing #{r.property_id}
                      </Link>
                    )}
                  </span>
                  <time className="text-xs text-muted-foreground">{time(r.created_at || r.latest)}</time>
                </div>
              ))}
            </div>
          </details>
        ) : null,
      )}
    </section>
  )
}
