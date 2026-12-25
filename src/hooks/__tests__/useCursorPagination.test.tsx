import { StrictMode } from 'react'
import { renderHook, act } from '@testing-library/react'
import * as fc from 'fast-check'
import { useCursorPagination } from '../useCursorPagination'

describe('useCursorPagination', () => {
  it('starts on the first page', () => {
    const { result } = renderHook(() => useCursorPagination('filters-a'))
    expect(result.current.cursor).toBeNull()
    expect(result.current.canPrev).toBe(false)
  })

  it('advances and rewinds through the history stack', () => {
    const { result } = renderHook(() => useCursorPagination('filters-a'))

    act(() => {
      result.current.next('cursor-1')
    })
    expect(result.current.cursor).toBe('cursor-1')
    expect(result.current.canPrev).toBe(true)

    act(() => {
      result.current.next('cursor-2')
    })
    expect(result.current.cursor).toBe('cursor-2')

    act(() => {
      result.current.prev()
    })
    expect(result.current.cursor).toBe('cursor-1')

    act(() => {
      result.current.prev()
    })
    expect(result.current.cursor).toBeNull()
    expect(result.current.canPrev).toBe(false)
  })

  it('ignores next() without a cursor (prevents false advance)', () => {
    const { result } = renderHook(() => useCursorPagination('filters-a'))

    act(() => {
      result.current.next(null)
      result.current.next(undefined)
      result.current.next('')
    })
    expect(result.current.cursor).toBeNull()
    expect(result.current.canPrev).toBe(false)
  })

  it('resets cursor synchronously when resetKey changes (no stale page request)', () => {
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) => useCursorPagination(key),
      { initialProps: { key: 'q=a' } },
    )

    act(() => {
      result.current.next('page-2')
    })
    expect(result.current.cursor).toBe('page-2')
    expect(result.current.canPrev).toBe(true)

    // Same render where key changes must expose cursor=null to the consumer.
    rerender({ key: 'q=b' })
    expect(result.current.cursor).toBeNull()
    expect(result.current.canPrev).toBe(false)
  })

  it('manual reset clears stack', () => {
    const { result } = renderHook(() => useCursorPagination('x'))
    act(() => {
      result.current.next('c1')
      result.current.reset()
    })
    expect(result.current.cursor).toBeNull()
    expect(result.current.canPrev).toBe(false)
  })

  // Page n is opened with cursor `pn`. The model is one number: how many pages deep the list is.
  it('is on the page a plain counter is on, for any clicks, also a second click before the next page loads', async () => {
    const step = fc.oneof(
      { weight: 4, arbitrary: fc.record({ do: fc.constant('next' as const), clicks: fc.integer({ min: 1, max: 3 }), together: fc.boolean() }) },
      { weight: 3, arbitrary: fc.record({ do: fc.constant('prev' as const) }) },
      fc.record({ do: fc.constantFrom('reset' as const, 'filter' as const, 'no cursor' as const) }),
    )
    const cursorAt = (depth: number) => (depth === 0 ? null : `p${depth}`)
    await fc.assert(fc.property(fc.array(step, { maxLength: 12 }), (steps) => {
      let key = 0
      let depth = 0
      const { result, rerender, unmount } = renderHook(() => useCursorPagination(key), { wrapper: StrictMode })
      for (const s of steps) {
        if (s.do === 'next') {
          const cursor = cursorAt(depth + 1)
          if (s.together) act(() => { for (let i = 0; i < s.clicks; i += 1) result.current.next(cursor) })
          else for (let i = 0; i < s.clicks; i += 1) act(() => result.current.next(cursor))
          depth += 1
        } else if (s.do === 'prev') {
          act(() => result.current.prev())
          depth = Math.max(0, depth - 1)
        } else if (s.do === 'no cursor') {
          act(() => result.current.next(null))
        } else {
          if (s.do === 'reset') act(() => result.current.reset())
          else { key += 1; rerender() }
          depth = 0
        }
        expect(result.current).toMatchObject({ cursor: cursorAt(depth), canPrev: depth > 0 })
      }
      unmount()
    }))
  })
})
