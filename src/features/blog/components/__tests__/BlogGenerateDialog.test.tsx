import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BlogGenerateDialog from '../BlogGenerateDialog'

const mocks = vi.hoisted(() => ({ generate: vi.fn(), toast: vi.fn() }))

vi.mock('@/features/blog/api/blogsApi', () => ({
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

describe('BlogGenerateDialog', () => {
  beforeEach(() => {
    mocks.generate.mockReset()
    mocks.toast.mockReset()
  })

  it.each([
    ['single', 'a timeout', { status: 'TIMEOUT_ERROR', error: 'TimeoutError' }],
    ['bulk', 'a timeout', { status: 'TIMEOUT_ERROR', error: 'TimeoutError' }],
    ['bulk', 'a lost connection', { status: 'FETCH_ERROR', error: 'Failed to fetch' }],
    ['bulk', 'a proxy page', { status: 'PARSING_ERROR', originalStatus: 504, data: '<html>', error: 'SyntaxError' }],
    ['bulk', 'a proxy answer', { status: 502, data: { message: 'Application failed to respond' } }],
  ] as const)('says that drafts may exist already: %s, %s', async (mode, _name, error) => {
    const notice = await failWith(mode, error)
    expect(notice.description).toMatch(/may already have been made/)
    expect(notice.duration).toBe(Infinity)
  })

  it('shows the reason when the server refuses', async () => {
    const notice = await failWith('bulk', { status: 503, data: { error: { code: 'SERVICE_UNAVAILABLE', message: 'The AI service is not set up' } } })
    expect(notice).toMatchObject({ title: 'Generation failed', description: 'The AI service is not set up' })
  })
})
