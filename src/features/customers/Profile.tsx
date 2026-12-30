import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { formatDateTime, formatRelativeTime, formatNumber, humanize } from '@/lib/format'
import { customers } from './api'
import { Actions } from './Actions'
import { Timeline, Audit } from './Timeline'
import { panel, Pending, budget } from './shared'
export function Profile({ uid }: { uid: number }) {
  const [tab, set] = useState('Overview')
  const query = customers.useCustomerProfileQuery(uid)
  const access = customers.useCustomerAccessQuery()
  const [brief, summary] = customers.useBriefMutation()
  const data = query.currentData
  if (!data || query.isError) return <Pending query={query} />
  const p = data.person
  const signals = {
    Searches: p.searches,
    Views: p.views,
    Likes: p.likes,
    Callbacks: p.callbacks,
    Visits: p.visits,
    Bookings: p.bookings,
  }
  const fields = {
    'Primary intent': p.intent,
    'Preferred locations': p.locations?.length ? p.locations : p.city,
    Budget: budget(p),
    'Property types': p.types?.length ? p.types : null,
    'Minimum bedrooms': p.bedrooms,
    'Move timeline': p.moving,
    Joined: formatDateTime(p.created_at),
    'Last login method': p.last_auth_method && humanize(p.last_auth_method),
    'Method recorded': formatDateTime(p.last_auth_method_at),
    'Phone verified': p.phone_verified,
    'Email verified': p.email_verified,
    'Estate onboarding': p.estate_onboarding_completed,
    'Flatmates onboarding': p.flatmates_onboarding_completed,
    'Stays onboarding': p.stays_onboarding_completed,
  }
  return (
    <section className={panel}>
      <div className="flex items-center flex-wrap gap-3">
        <h2 className="text-lg font-semibold">User 360°</h2>
        <span className="rounded-full px-3 py-1 text-xs text-foreground bg-cohere-coral/15">{p.stage}</span>
        <span className="text-sm text-muted-foreground mr-auto">
          Last activity {formatRelativeTime(p.last_active)} · {p.source} · {humanize(p.intent)}
        </span>
        <Link className="text-primary text-sm" to={'/visits/new?customer=' + uid}>
          Schedule visit
        </Link>
        <Actions people={[p]} />
      </div>
      <div className="flex gap-1 overflow-auto">
        {['Overview', 'Activity', 'Preferences & account', 'Acquisition', 'Notes & tasks', 'Audit'].map(
          (t) => (
            <button
              key={t}
              aria-pressed={t === tab}
              className="shrink-0 text-sm py-2 px-3 rounded-md hover:bg-muted aria-pressed:bg-primary/15 aria-pressed:text-primary"
              onClick={() => set(t)}
            >
              {t}
            </button>
          ),
        )}
      </div>
      {tab === 'Overview' && (
        <>
          <div className="grid grid-cols-3 gap-2 lg:grid-cols-6">
            {Object.entries(signals).map(([name, n]) => (
              <div key={name} className="p-3 rounded-md bg-muted/40">
                <span className="text-xs text-muted-foreground">{name}</span>
                <div className="text-xl font-semibold">{formatNumber(n)}</div>
              </div>
            ))}
          </div>
          <div className="grid md:grid-cols-2 gap-4 text-sm">
            <div className="space-y-2">
              <h3 className="font-semibold">Engagement · {p.score} points</h3>
              <div className="h-1.5 rounded-full bg-muted">
                <div className="h-full rounded-full bg-cohere-coral" style={{ width: p.score + '%' }} />
              </div>
              <p>
                Last 30 days · Callbacks +{p.callback_points}, visits +{p.visit_points}, property likes +
                {p.like_points}
              </p>
              <p>
                Onboarding +{p.onboarding_points} · Inactivity {p.inactivity_points}
              </p>
              <p className="text-muted-foreground">
                {p.city || 'Location unknown'} · {budget(p)} · {p.labels || 'No tags'}
              </p>
              {data.benchmark && (
                <p>
                  Among {formatNumber(data.benchmark.sample)} customers with this intent,{' '}
                  {formatNumber(data.benchmark.rate)}% created a visit within 30 days of joining.
                </p>
              )}
              {access.data?.actions.includes('Brief') && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void brief(uid)}
                  disabled={summary.isLoading}
                >
                  {summary.isLoading ? 'Summarizing…' : 'Generate AI brief'}
                </Button>
              )}
              {summary.data && <p>{summary.data.summary}</p>}
              {summary.isError && (
                <p role="alert">AI brief unavailable. You can still use the activity history.</p>
              )}
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold">Suggested next step</h3>
              <p>
                {['Lost', 'Converted', 'Inactive'].includes(p.stage) && !p.next_task
                  ? 'Review the last recorded outcome'
                  : p.next_task
                    ? p.next_task + ' · ' + formatDateTime(p.due)
                    : !p.is_active
                      ? 'Check account status'
                      : !p.agent_id
                        ? 'Assign an available agent'
                        : p.callbacks && p.stage === 'New'
                          ? 'Review callback requests'
                          : 'Review preferences before the next follow-up'}
              </p>
              {data.picks.length > 0 && <h3 className="font-semibold">Available properties by interest</h3>}
              {data.picks.map((a) => (
                <Link className="block text-primary" key={a.id} to={'/properties/' + a.id + '/view'}>
                  {a.title} · {a.interactions} interactions ↗
                </Link>
              ))}
            </div>
          </div>
        </>
      )}
      {tab === 'Activity' && <Timeline uid={uid} />}
      {tab === 'Audit' && <Audit uid={uid} />}
      {tab === 'Preferences & account' && (
        <dl className="grid sm:grid-cols-3 gap-4 text-sm">
          {Object.entries(fields).map(([k, v]) => (
            <div key={k}>
              <dt className="text-muted-foreground">{k}</dt>
              <dd>
                {typeof v === 'boolean'
                  ? v
                    ? 'Yes'
                    : 'No'
                  : Array.isArray(v)
                    ? v.join(', ')
                    : (v ?? 'Unknown')}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {tab === 'Acquisition' && (
        <div className="grid sm:grid-cols-2 gap-3">
          {!data.touches.length && <p>Unknown · No attributed session recorded.</p>}
          {data.touches.map((t, i) => (
            <div className={panel} key={i}>
              <h3>{i ? 'Latest' : 'First'} recorded touch</h3>
              <dl className="text-sm">
                {[
                  'created_at',
                  'source',
                  'medium',
                  'campaign',
                  'content',
                  'term',
                  'referral',
                  'landing',
                  'platform',
                  'product',
                ].map((k) => (
                  <div key={k} className="flex gap-3 justify-between py-1">
                    <dt className="text-muted-foreground capitalize">{k.replace('_', ' ')}</dt>
                    <dd className="break-all">
                      {k === 'created_at' ? formatDateTime(String(t[k] ?? '')) : k === 'platform' ? humanize(String(t[k] ?? '')) : t[k] || '—'}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      )}
      {tab === 'Notes & tasks' && (
        <div className="space-y-3 text-sm">
          <h3 className="font-semibold">Open tasks ({data.tasks.length})</h3>
          {data.tasks.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-2 border-b pb-2">
              <p>
                {t.value} · {formatDateTime(t.due)}
              </p>
              <Actions people={[p]} task={t.id} />
            </div>
          ))}
          <h3 className="font-semibold">Notes from the latest 50 changes</h3>
          {data.actions
            .filter((a) => a.kind === 'Note')
            .map((a) => (
              <p key={a.id}>
                {a.operator} · {formatDateTime(a.created_at)} · {a.value}
              </p>
            ))}
          <p className="text-muted-foreground">
            Use Actions to add notes and tasks. Older notes are in Audit.
          </p>
        </div>
      )}
    </section>
  )
}
