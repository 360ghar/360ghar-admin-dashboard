import { describe, expect, it, vi } from 'vitest'
import { fetchAllPages } from '../fetchAllPages'

const page = (items: number[], has_more: boolean, next_cursor: string | null) => ({ data: { items, has_more, next_cursor } })

describe('fetchAllPages', () => {
  it('follows next_cursor and joins every page', async () => {
    const baseQuery = vi.fn()
      .mockResolvedValueOnce(page([1], true, 'a'))
      .mockResolvedValueOnce(page([2], false, null))
    const result = await fetchAllPages<number>(baseQuery, '/x')
    expect(result).toEqual({ data: [1, 2] })
    expect(baseQuery.mock.calls[1][0]).toMatchObject({ params: { cursor: 'a' } })
  })

  it('fails when has_more is true without a cursor', async () => {
    const result = await fetchAllPages<number>(vi.fn().mockResolvedValue(page([1], true, null)), '/x')
    expect(result.error).toBeDefined()
  })

  it('preserves every ordered prefix and filter, failing on any repeated cursor', async () => {
    for (let n = 1; n <= 8; n++) {
      const prefix = Array.from({ length: n }, (_, i) => `opaque-${i}+/=`)
      const rows = Array.from({ length: n + 1 }, (_, i) => i)
      for (const tail of [null, ...prefix]) {
        const trace: unknown[] = []
        const result = await fetchAllPages<number>(async ({ params }) => {
          trace.push(params)
          const index = trace.length - 1
          const next = prefix[index] ?? tail
          return page([index], next !== null, next)
        }, '/x', { active: false })
        if (tail === null) expect(result).toEqual({ data: rows })
        else expect(result.error?.status).toBe('CUSTOM_ERROR')
        expect(trace).toEqual([null, ...prefix].map(cursor => ({ cursor, limit: 100, active: false })))
      }
    }
  })

  it.each(['', '  ', 42])('fails on unusable cursor %j before another request', async next_cursor => {
    const baseQuery = vi.fn().mockResolvedValue({ data: { items: [1], has_more: true, next_cursor } })
    const result = await fetchAllPages<number>(baseQuery, '/x')
    expect(result.error?.status).toBe('CUSTOM_ERROR')
    expect(baseQuery).toHaveBeenCalledTimes(1)
  })

  it('propagates a later error without exposing partial data', async () => {
    const error = { status: 503, data: null }
    const baseQuery = vi.fn().mockResolvedValueOnce(page([1], true, 'a')).mockResolvedValueOnce({ error })
    expect(await fetchAllPages<number>(baseQuery, '/x')).toEqual({ error })
    expect(baseQuery).toHaveBeenCalledTimes(2)
  })

  it('fails when the page cap is reached', async () => {
    let sequence = 0
    const baseQuery = vi.fn(async () => page([1], true, String(++sequence)))
    const result = await fetchAllPages<number>(baseQuery, '/x')
    expect(result.error?.status).toBe('CUSTOM_ERROR')
    expect(baseQuery).toHaveBeenCalledTimes(100)
  })
})
