import * as fc from 'fast-check'
import { renderHook, act } from '@testing-library/react'
import { useFilterPersistence } from '../useFilterPersistence'
import { scopedStorageKey } from '@/lib/storage'

const key = scopedStorageKey('filters_test', 'account-a')

describe('useFilterPersistence', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('returns default values initially', () => {
    const { result } = renderHook(() =>
      useFilterPersistence({
        key: 'test',
        accountId: 'account-a',
        defaultValue: { q: '', city: '' },
      }),
    )

    expect(result.current.filters).toEqual({ q: '', city: '' })
  })

  it('persists active filters to localStorage (debounced)', () => {
    vi.useFakeTimers()
    try {
      const { result } = renderHook(() =>
        useFilterPersistence({
          key: 'test',
          accountId: 'account-a',
          defaultValue: { q: '' },
          debounceMs: 0,
        }),
      )

      act(() => {
        result.current.setFilters({ q: 'search' })
      })
      act(() => {
        vi.advanceTimersByTime(5)
      })

      expect(localStorage.getItem(key)).toBe('{"q":"search"}')
    } finally {
      vi.useRealTimers()
    }
  })

  it('loads persisted filters from localStorage on mount', () => {
    localStorage.setItem(key, '{"q":"saved"}')

    const { result } = renderHook(() =>
      useFilterPersistence({
        key: 'test',
        accountId: 'account-a',
        defaultValue: { q: '' },
      }),
    )

    expect(result.current.filters.q).toBe('saved')
  })

  it('drops invalid elements from a saved numeric filter array', () => {
    localStorage.setItem(key, '{"amenities":[1,"2",{"id":3},2]}')
    const { result } = renderHook(() => useFilterPersistence({
      key: 'test',
      accountId: 'account-a',
      defaultValue: { amenities: [] as number[] },
      arrayItemTypes: { amenities: 'number' },
    }))
    expect(result.current.filters.amenities).toEqual([1, 2])
  })

  it('replaces an unsupported saved enum with the default', () => {
    localStorage.setItem(key, '{"status":"deleted"}')
    const { result } = renderHook(() => useFilterPersistence({
      key: 'test',
      accountId: 'account-a',
      defaultValue: { status: 'all' },
      allowedValues: { status: ['all', 'active'] },
    }))
    expect(result.current.filters.status).toBe('all')
  })

  it('keeps setter identity and skips unchanged filter updates', () => {
    let renders = 0
    const { result, rerender } = renderHook(() => {
      renders += 1
      return useFilterPersistence({ key: 'test', accountId: 'account-a', defaultValue: { amenities: [] as number[] } })
    })
    const setter = result.current.setFilters
    rerender()
    expect(result.current.setFilters).toBe(setter)
    const beforeNoop = renders
    act(() => result.current.setFilters({ amenities: [] }))
    expect(renders).toBe(beforeNoop)
  })

  it('does not expose saved filters from another account', () => {
    localStorage.setItem(key, '{"q":"private search"}')
    const { result, rerender } = renderHook(
      ({ accountId }) => useFilterPersistence({ key: 'test', accountId, defaultValue: { q: '' } }),
      { initialProps: { accountId: 'account-a' } },
    )
    expect(result.current.filters.q).toBe('private search')
    rerender({ accountId: 'account-b' })
    expect(result.current.filters.q).toBe('')
    expect(localStorage.getItem(scopedStorageKey('filters_test', 'account-b'))).toBeNull()
  })

  it('restores only values of the right kind, whatever an older version saved', async () => {
    const defaults = { q: '', status: 'all', page: 1, open: false, ids: [] as number[] }
    const old = fc.oneof(fc.anything(), fc.dictionary(fc.constantFrom(...Object.keys(defaults), 'gone'), fc.oneof(fc.anything(), fc.array(fc.oneof(fc.integer(), fc.string())), fc.constantFrom('active', 'all', 'deleted'))))
    await fc.assert(fc.property(old, (saved) => {
      localStorage.setItem(key, JSON.stringify(saved) ?? 'undefined')
      const { result, unmount } = renderHook(() => useFilterPersistence({
        key: 'test', accountId: 'account-a', defaultValue: defaults, arrayItemTypes: { ids: 'number' }, allowedValues: { status: ['all', 'active'] },
      }))
      const { filters } = result.current
      expect(Object.keys(filters).sort()).toEqual(Object.keys(defaults).sort())
      expect([typeof filters.q, typeof filters.page, typeof filters.open]).toEqual(['string', 'number', 'boolean'])
      expect(['all', 'active']).toContain(filters.status)
      expect(filters.ids.every((id) => Number.isFinite(id))).toBe(true)
      unmount()
    }))
  })
})
