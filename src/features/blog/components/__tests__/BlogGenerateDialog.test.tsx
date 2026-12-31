import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import * as fc from 'fast-check'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BlogGenerateDialog from '../BlogGenerateDialog'

const mocks = vi.hoisted(() => ({ generate: vi.fn(), toast: vi.fn() }))

vi.mock('@/lib/supabase', () => ({ supabase: null }))
vi.mock('@/features/blog/api/blogsApi', async (importOriginal) => ({
  ...await importOriginal<object>(),
  useGenerateBlogFromTopicMutation: () => [mocks.generate, { isLoading: false }],
  useGenerateBulkBlogsMutation: () => [mocks.generate, { isLoading: false }],
}))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }))

const failWith = async (mode: 'single' | 'bulk', error: unknown) => {
  mocks.generate.mockImplementation(() => ({ unwrap: () => Promise.reject(error as Error) }))
  render(<MemoryRouter><BlogGenerateDialog open onOpenChange={vi.fn()} /></MemoryRouter>)
  if (mode === 'bulk') fireEvent.click(screen.getByRole('button', { name: 'Bulk plan' }))
  else fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Rent in Gurgaon' } })
  fireEvent.click(screen.getByRole('button', { name: mode === 'bulk' ? 'Generate drafts' : 'Generate draft' }))
  await waitFor(() => expect(mocks.toast).toHaveBeenCalled())
  return mocks.toast.mock.calls[0][0] as { title: string; description: string; duration?: number }
}

const submitButton = () => screen.getByRole<HTMLButtonElement>('button', { name: /^Generate drafts?$/ })
const openBulk = (count: number) => {
  render(<MemoryRouter><BlogGenerateDialog open onOpenChange={vi.fn()} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Bulk plan' }))
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: String(count) } })
}

describe('BlogGenerateDialog', () => {
  afterEach(() => { vi.useRealTimers() })
  beforeEach(() => {
    sessionStorage.clear()
    mocks.generate.mockReset()
    mocks.toast.mockReset()
  })

  it.each([
    ['single', 'a timeout', { status: 'TIMEOUT_ERROR', error: 'TimeoutError' }],
    ['bulk', 'a timeout', { status: 'TIMEOUT_ERROR', error: 'TimeoutError' }],
    ['bulk', 'a lost connection', { status: 'FETCH_ERROR', error: 'Failed to fetch' }],
    ['bulk', 'a proxy page', { status: 'PARSING_ERROR', originalStatus: 504, data: '<html>', error: 'SyntaxError' }],
    ['bulk', 'a proxy answer', { status: 502, data: { message: 'Application failed to respond' } }],
  ] as const)('says that an empty list proves nothing, and waits: %s, %s', async (mode, _name, error) => {
    const notice = await failWith(mode, error)
    // The server saves all drafts at the end, so the list is empty while it works.
    expect(notice.description).toMatch(/appear only when the whole generation is finished/)
    expect(notice.description).toMatch(/empty list does not mean that it failed/)
    expect(notice.duration).toBe(Infinity)
    expect(submitButton()).toBeDisabled()
  })

  it('blocks a second generation for as long as the server can work, also after a reload', async () => {
    vi.useFakeTimers()
    await fc.assert(fc.asyncProperty(
      // The connection can be lost at any time before the request's own limit.
      fc.integer({ min: 1, max: 20 }), fc.integer({ min: 0, max: 99 }), fc.boolean(),
      async (count, lostAtPercent, reloadFirst) => {
        cleanup()
        sessionStorage.clear()
        const serverMs = (45 + count * 180) * 1000
        const lostMs = Math.min(serverMs, 15 * 60_000) * lostAtPercent / 100
        mocks.generate.mockImplementation(() => ({
          unwrap: () => new Promise((_resolve, reject) => { setTimeout(() => reject({ status: 'FETCH_ERROR', error: 'Failed to fetch' } as unknown as Error), lostMs) }),
        }))
        openBulk(count)
        fireEvent.click(submitButton())
        // A reload while the request runs loses the answer too.
        if (!reloadFirst) await act(() => vi.advanceTimersByTimeAsync(lostMs))
        cleanup()
        openBulk(count)
        await act(() => vi.advanceTimersByTimeAsync(serverMs - (reloadFirst ? 0 : lostMs) - 1))
        expect(submitButton()).toBeDisabled()
        await act(() => vi.advanceTimersByTimeAsync(3 * 60_000))
        expect(submitButton()).toBeEnabled()
      },
    ), { numRuns: 25 })
  })

  it('lets the user go on once the drafts are in the list', async () => {
    await failWith('bulk', { status: 'FETCH_ERROR', error: 'Failed to fetch' })
    fireEvent.click(screen.getByRole('button', { name: 'The drafts are in the list' }))
    expect(submitButton()).toBeEnabled()
    expect(sessionStorage).toHaveLength(0)
  })

  it('does not block after a success', async () => {
    mocks.generate.mockImplementation(() => ({ unwrap: () => Promise.resolve({ items: [] }) }))
    openBulk(2)
    fireEvent.click(submitButton())
    await waitFor(() => expect(mocks.toast).toHaveBeenCalled())
    expect(submitButton()).toBeEnabled()
  })

  it('shows the reason when the server refuses', async () => {
    const notice = await failWith('bulk', { status: 503, data: { error: { code: 'SERVICE_UNAVAILABLE', message: 'The AI service is not set up' } } })
    expect(notice).toMatchObject({ title: 'Generation failed', description: 'The AI service is not set up' })
    expect(submitButton()).toBeEnabled()
  })
})
