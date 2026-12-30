import { Link } from 'react-router-dom'
import { formatDateTime, formatIndiaDateTime, formatCurrency as money, formatRelativeTime, humanize } from '@/lib/format'
import { Identity } from './Recent'
import { Action } from './Action'
import { actions } from './Detail'
import { type Data, type Row, url } from './api'
const routes: Record<string, string> = {
  Report: '/flatmates/reports',
  Match: '/flatmates/moderation',
  Rent: '/pm/rent-ledger',
  Maintenance: '/pm/maintenance',
  Bug: '/bug-reports',
  Post: '/blogs',
}
export function RecordView({ view, r, data }: { view: string; r: Row; data: Data }) {
  const time = view === 'calendar' ? formatIndiaDateTime : formatDateTime
  const access = data.access
  const admin = access.role !== 'agent'
  const home = view === 'properties'
  if (view === 'people' || home)
    return (
      <div className="space-y-2">
        <Identity r={r} home={home} />
        <div className="text-sm">
          {home ? (
            <>
              <p>
                {humanize(r.status)} · {humanize(r.type)} · {r.owner || 'Owner #' + r.owner_id} · {r.agent || 'Unassigned'}
              </p>
              <p>
                {r.views} views · {r.likes} likes · {r.enquiries} enquiries · {r.visits} visits · {r.bookings}{' '}
                bookings
              </p>
              <p className="text-muted-foreground">
                {r.has_tour ? 'Tour ready' : 'Missing tour'} · {r.image ? 'Photos' : 'Missing photos'}{' '}
                {r.possible_duplicate && ' · Possible duplicate'} · Updated {time(r.updated_at)}
              </p>
            </>
          ) : (
            <>
              <p>
                {r.score} points · {r.agent || 'Unassigned'} ·{' '}
                {r.email_verified || r.phone_verified ? 'Verified' : 'Unverified'} ·{' '}
                {r.onboarded ? 'Onboarded' : 'Onboarding pending'}
              </p>
              <p>
                {r.searches || 0} searches · {r.views || 0} views · {r.callbacks || 0} callbacks ·{' '}
                {humanize(r.platform, 'Unknown platform')}
                {r.campaign && ' · ' + r.campaign}
              </p>
              <p className="text-muted-foreground">
                Created {time(r.created_at)} · Last active {formatRelativeTime(r.last_active)}
              </p>
              <p className="text-muted-foreground">
                First recorded login {time(r.first_recorded_login)} · Latest {time(r.last_auth_method_at)}
                {r.last_auth_method && ' · ' + humanize(r.last_auth_method)}
              </p>
              {r.next_task && (
                <p>
                  {r.next_task} · {time(r.due)}
                </p>
              )}
            </>
          )}
        </div>
        <div className={actions}>
          <Link to={home ? '/properties/' + r.id + '/view' : '/users/' + r.id}>Open record</Link>
          <Action
            label="Create task"
            cmd={{ action: 'Create', ...(home ? { property_id: r.id } : { customer: r.id }) }}
          />
          {!home && (
            <Action label="Log contact" cmd={{ action: 'Contact', customer: r.id, agent: r.agent_id }} />
          )}
        </div>
      </div>
    )
  if (view === 'team')
    return (
      <>
        <strong>{r.name}</strong> · {r.is_active ? (r.is_available ? 'Available' : 'Away') : 'Inactive'} ·{' '}
        {r.territory || 'No territory'}
        <p>
          {r.customers} customers / {r.capacity || '–'} capacity · {r.converted} converted · {r.overdue}{' '}
          overdue
        </p>
        <p>
          This month · {r.contacts} contacts · {r.completed} / {r.monthly_target || '–'} visits completed
        </p>
        <div className={actions}>
          <Link to={url('people') + '&agent=' + r.id}>Customers</Link>
          {admin && (
            <>
              <Link to={'/agents/' + r.id + '/stats'}>Performance</Link>
              <Action row={r} label="Edit targets" cmd={{ action: 'Target', agent: r.id }} />
            </>
          )}
          {r.is_active && (
            <Action
              label={r.is_available ? 'Set away' : 'Set available'}
              cmd={{ action: 'Availability', agent: r.id, available: !r.is_available }}
            />
          )}
        </div>
      </>
    )
  if (view === 'staff') {
    const root = r.id != null && data.super_ids.includes(r.id)
    return (
      <>
        <strong>
          {r.full_name || 'Staff'} #{r.id}
        </strong>{' '}
        · {root ? 'Super admin' : r.role} · {r.is_active ? 'Active' : 'Inactive'}
        <p>Last authentication {time(r.last_auth_method_at)}</p>
        {!root && r.role === 'admin' && (
          <>
            <p>{r.modules?.join(' · ') || 'Core only'}</p>
            <Action row={r} cmd={{ action: 'Grant', target: r.id }} label="Edit modules" />
          </>
        )}
      </>
    )
  }
  if (view === 'market')
    return (
      <>
        <strong>
          {r.locality || 'Unspecified'} · {r.city}
        </strong>
        <p>
          {r.available} available of {r.listings} · Average {money(r.average_price)}
        </p>
        <p>
          {r.views} views · {r.enquiries} enquiries · {r.visits} visits
        </p>
        {r.city && (
          <Link className="text-primary" to={url('properties') + '&city=' + encodeURIComponent(r.city)}>
            City inventory →
          </Link>
        )}
      </>
    )
  if (view === 'finance')
    return (
      <>
        <Link className="font-medium text-primary" to={'/bookings/' + r.id}>
          {r.booking_reference}
        </Link>{' '}
        · {humanize(r.payment_status)}
        <p>
          {money(r.total_amount)} · Refund {money(r.refund_amount || 0)} · {time(r.created_at)}
        </p>
        <Action
          label="Request payment review"
          cmd={{ action: 'Create', title: 'Booking ' + r.booking_reference, category: 'Payment review' }}
        />
      </>
    )
  if (view === 'campaigns')
    return (
      <>
        <strong>{r.title}</strong> · {r.status} · {r.audience}
        <p>{r.body}</p>
        <p>
          {time(r.due)} · {r.processed ?? '–'} processed / {r.requested ?? '–'} requested
        </p>
        <div className={actions}>
          {data.enabled && r.status === 'Draft' && (
            <Action label="Approve delivery" cmd={{ action: 'Approve', target: r.id }} />
          )}
          {['Scheduled', 'Draft'].includes(r.status || '') && (
            <Action label="Cancel campaign" cmd={{ action: 'Cancel', target: r.id }} />
          )}
        </div>
      </>
    )
  if (view === 'health')
    return (
      <>
        <strong>
          {r.product} · {r.kind}
        </strong>
        <p>
          {r.records} {r.status} · Latest {time(r.latest)}
        </p>
      </>
    )
  if (view === 'audit')
    return (
      <>
        <strong>
          {r.action} · {r.actor ? 'Staff #' + r.actor : 'System'}
        </strong>
        <p>{r.detail}</p>
        <p>{time(r.created_at)}</p>
        {r.work_id && (
          <Link className="text-primary" to={url('work', r.work_id)}>
            Work #{r.work_id}
          </Link>
        )}
      </>
    )
  const to =
    r.product === 'Inbox'
      ? url('work', Number(r.ref))
      : r.kind === 'Visit'
        ? '/visits/' + r.ref
        : r.kind === 'Booking'
          ? '/bookings/' + r.ref
          : routes[r.kind || '']
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
        <span>
          {r.product} · {r.kind} #{r.ref}
        </span>
        <time>{time(r.created_at)}</time>
      </div>
      <h3 className="font-semibold">{humanize(r.label || r.kind)}</h3>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-muted px-2 py-1 text-xs">{humanize(r.status, 'Pending')}</span>
        {[r.priority, r.agent, r.city].filter(Boolean).join(' · ')}
        {(r.attention || r.due) && (
          <span
            className={
              r.attention && r.deadline && r.deadline < data.at
                ? 'font-semibold text-destructive'
                : 'text-muted-foreground'
            }
          >
            {r.attention ? 'Due' : 'Scheduled'} {time(view === 'calendar' ? r.due : r.deadline || r.due)}
          </span>
        )}
      </div>
      <div className={actions}>
        {to && <Link to={to}>Open {r.product === 'Inbox' ? 'task' : r.kind?.toLowerCase()}</Link>}
        {r.customer_id && <Link to={url('journey', r.customer_id)}>Customer #{r.customer_id}</Link>}
        {r.property_id && (
          <Link to={admin ? url('property', r.property_id) : '/properties/' + r.property_id + '/view'}>
            Property #{r.property_id}
          </Link>
        )}
        {r.product === 'Customers' && r.kind === 'Follow-up' && (
          <Action
            label="Complete"
            cmd={{ action: 'Complete', target: Number(r.ref), customer: r.customer_id }}
          />
        )}
        {r.kind === 'Callback' && r.customer_id && (
          <Action
            label="Log contact"
            cmd={{ action: 'Contact', target: Number(r.ref), customer: r.customer_id, agent: r.agent_id }}
          />
        )}
        {r.product !== 'Inbox' && (
          <Action
            label="Create task"
            cmd={{
              action: 'Create',
              customer: r.customer_id,
              property_id: admin ? r.property_id : undefined,
              title: (r.kind + ' #' + r.ref + ' · ' + (r.label || '')).slice(0, 140),
            }}
          />
        )}
      </div>
    </>
  )
}
