import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useCursorPagination } from '@/hooks/useCursorPagination'
import { formatDateTime, formatNumber, humanize } from '@/lib/format'
import { customers } from './api'
import { Pending, panel } from './shared'

export function Leads() {
  const pager = useCursorPagination()
  const q = customers.useCallbacksQuery(pager.cursor)
  const data = q.currentData
  if (!data || q.isError) return <Pending query={q} />
  return (
    <section className={panel}>
      <h2 className="font-semibold">Callback requests · {formatNumber(data.total)}</h2>
      <p className="text-sm text-muted-foreground">
        Newest first, including visitors who didn’t sign in. Open a linked customer to assign an agent or
        schedule a follow-up.
      </p>
      {!data.items.length && <p>No requests.</p>}
      <ul className="divide-y">
        {data.items.map((l) => (
          <li className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm" key={l.id}>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">
                #{l.id} · {formatDateTime(l.created_at)} · {humanize(l.source)}
              </p>
              <p className="font-medium">
                {l.user_id ? (
                  <Link className="text-primary" to={'/users/' + l.user_id}>
                    {l.name || 'Customer #' + l.user_id} ↗
                  </Link>
                ) : (
                  l.name || 'Guest'
                )}
              </p>
              {l.note && <p className="break-words">{l.note}</p>}
              {l.property_id && (
                <Link className="text-primary" to={'/properties/' + l.property_id + '/view'}>
                  Property #{l.property_id} ↗
                </Link>
              )}
            </div>
            <details>
              <summary className="cursor-pointer">Show callback number</summary>
              <a
                className="text-primary"
                href={'tel:' + (/^[6-9]\d{9}$/.test(l.phone) ? '+91' : '') + l.phone}
              >
                {l.phone}
              </a>
            </details>
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={!pager.canPrev} onClick={pager.prev}>
          Previous
        </Button>
        <Button variant="outline" disabled={!data.next_cursor} onClick={() => pager.next(data.next_cursor)}>
          Next
        </Button>
      </div>
    </section>
  )
}
