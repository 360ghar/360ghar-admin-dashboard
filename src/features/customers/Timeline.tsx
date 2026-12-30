import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatDateTime, humanize } from '@/lib/format'
import { customers } from './api'
import { panel, Pending, Pager, Choice, kinds } from './shared'
export function Timeline({
  uid,
  initial = '',
  period = 0,
}: {
  uid?: number
  initial?: string
  period?: number
}) {
  const [kind, setKind] = useState(initial)
  const [product, setProduct] = useState('')
  const [days, setDays] = useState(period)
  const [offset, page] = useState(0)
  const q = customers.useTimelineQuery(
    { uid, kind, product, days, offset },
    { pollingInterval: offset ? 0 : 60000, skipPollingIfUnfocused: true },
  )
  const rows = q.currentData
  return (
    <div className={panel}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto font-semibold">Recent activity</h3>
        <Choice
          label="All actions"
          items={kinds}
          value={kind}
          onChange={(s) => {
            setKind(s)
            page(0)
          }}
        />
        <Choice
          label="All products"
          items={['Account', 'Ghar', 'Stays', 'Flatmates', 'Tours', 'CRM', 'PM']}
          value={product}
          onChange={(s) => {
            setProduct(s)
            page(0)
          }}
        />
        <Choice
          label="All dates"
          items={['1 day', '7 days', '30 days', '90 days', '180 days', '365 days']}
          value={days ? days + (days === 1 ? ' day' : ' days') : ''}
          onChange={(s) => {
            setDays(parseInt(s) || 0)
            page(0)
          }}
        />
      </div>
      {!rows || q.isError ? (
        <Pending query={q} />
      ) : (
        <>
          <ol className="divide-y">
            {rows.map((r, index) => (
              <li
                key={[r.user_id, r.kind, r.ref, r.created_at, index].join('-')}
                className="flex flex-wrap gap-x-4 gap-y-1 items-baseline py-3 text-sm"
              >
                <time className="text-muted-foreground text-xs sm:w-40">{formatDateTime(r.created_at)}</time>
                <div className="flex-1 min-w-44">
                  {!uid && (
                    <Link className="text-primary mr-2" to={'/users/' + r.user_id}>
                      {r.full_name || '#' + r.user_id}
                    </Link>
                  )}
                  {['Visit', 'Booking'].includes(r.kind) ? (
                    <Link className="underline" to={'/' + r.kind.toLowerCase() + 's/' + r.ref}>
                      {r.kind} #{r.ref}
                    </Link>
                  ) : (
                    <strong>{r.kind}</strong>
                  )}
                  {r.property_id && (
                    <Link className="ml-2 text-primary" to={'/properties/' + r.property_id + '/view'}>
                      {r.title || '#' + r.property_id}
                    </Link>
                  )}
                  <div className="text-muted-foreground break-words">{humanize(r.detail, '')}</div>
                </div>
                <small>{r.product}</small>
              </li>
            ))}
          </ol>
          {!rows.length && <p>No activity in this selection.</p>}
          <Pager offset={offset} count={rows.length} onChange={page} />
        </>
      )}
    </div>
  )
}
export function Audit({ uid }: { uid?: number }) {
  const [offset, page] = useState(0)
  const q = customers.useCustomerAuditQuery({ uid, offset })
  if (!q.currentData || q.isError) return <Pending query={q} />
  return (
    <div className={panel}>
      <h3 className="font-semibold">CRM audit history</h3>
      {q.currentData.map((a) => (
        <div key={a.id} className="border-t pt-3 text-sm break-words">
          <span className="text-muted-foreground">
            {formatDateTime(a.created_at)} · {a.operator || (a.actor ? '#' + a.actor : 'System')} →{' '}
            <Link className="text-primary" to={'/users/' + a.user_id}>
              Customer #{a.user_id}
            </Link>
          </span>
          <p>
            <strong>{a.kind}</strong> · {a.value} {a.due && ' · Due ' + formatDateTime(a.due)}
          </p>
          <p className="text-muted-foreground">{a.reason}</p>
        </div>
      ))}
      {!q.currentData.length && <p>No recorded changes.</p>}
      <Pager offset={offset} count={q.currentData.length} onChange={page} />
    </div>
  )
}
