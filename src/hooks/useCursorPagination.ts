import { useCallback, useState } from 'react'

/**
 * Cursor-based pagination helper for list pages that navigate one page at a
 * time (Prev/Next) using opaque backend cursors.
 *
 * The backend returns `{items, next_cursor, has_more, limit}`. `next_cursor`
 * is opaque base64 and is never decoded on the client. Because the backend
 * does not support a "previous" cursor, backwards navigation is implemented
 * with a client-side stack of the cursors opened so far: `next()` pushes the
 * new cursor, `prev()` pops it, and an empty stack is the first page.
 *
 * Pass `resetKey` (filter/limit identity) so the cursor resets **during render**
 * when filters change. Using `useEffect(() => reset())` is too late — RTK Query
 * would fire one request with the new filters + the old page cursor.
 *
 * Usage:
 *   const pager = useCursorPagination(`${dq}|${status}|${pageSize}`)
 *   const { data } = useListXQuery({ cursor: pager.cursor, ... })
 *   pager.next(data.next_cursor)
 *   pager.prev()
 */
export interface CursorPager {
  /** Cursor for the currently displayed page (null = first page). */
  cursor: string | null
  /** True when there is a previous page in the cursor stack. */
  canPrev: boolean
  /** Advance to the next page using the `next_cursor` from the current response. */
  next: (nextCursor: string | null | undefined) => void
  /** Pop the cursor stack and return to the previous page. */
  prev: () => void
  /** Reset to the first page (clears cursor and history). Prefer resetKey over manual reset. */
  reset: () => void
}

export function useCursorPagination(resetKey?: unknown): CursorPager {
  const [stack, setStack] = useState<string[]>([])
  const [prevKey, setPrevKey] = useState(resetKey)

  // Effective value for THIS render (so queries never see a stale cursor after a filter change).
  let shown = stack
  if (!Object.is(resetKey, prevKey)) {
    setPrevKey(resetKey)
    setStack([])
    shown = []
  }

  const next = useCallback((nextCursor: string | null | undefined) => {
    // Never advance without a real cursor — avoids looping back to page 1 mid-session.
    if (!nextCursor) return
    // A second click before the new page renders brings the same cursor: it opens that page once.
    setStack((s) => (s[s.length - 1] === nextCursor ? s : [...s, nextCursor]))
  }, [])

  const prev = useCallback(() => setStack((s) => s.slice(0, -1)), [])

  const reset = useCallback(() => setStack([]), [])

  return {
    cursor: shown[shown.length - 1] ?? null,
    canPrev: shown.length > 0,
    next,
    prev,
    reset,
  }
}
