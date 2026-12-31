import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CreateBugReportDialog } from '../CreateBugReportDialog'

const mocks = vi.hoisted(() => ({ send: vi.fn(), toast: vi.fn(), sending: null as 'json' | 'media' | null }))

vi.mock('@/features/core/api/coreApi', () => ({
  useCreateBugReportMutation: () => [mocks.send, { isLoading: mocks.sending === 'json' }],
  useCreateBugReportWithMediaMutation: () => [mocks.send, { isLoading: mocks.sending === 'media' }],
}))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }))

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverStub)

const openDialog = () => {
  render(<CreateBugReportDialog />)
  fireEvent.click(screen.getByRole('button', { name: 'Report Bug' }))
  return screen.getByRole('dialog')
}

const sendWithFile = async (answer: () => Promise<unknown>) => {
  mocks.send.mockImplementation(() => ({ unwrap: answer }))
  const dialog = openDialog()
  fireEvent.change(dialog.querySelector('#title')!, { target: { value: 'The map is empty' } })
  fireEvent.change(dialog.querySelector('#description')!, { target: { value: 'No pins are shown on the map' } })
  fireEvent.change(dialog.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'map.png', { type: 'image/png' })] } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit Report' }))
  await waitFor(() => expect(mocks.toast).toHaveBeenCalledOnce())
  expect(mocks.send.mock.calls[0][0]).toBeInstanceOf(FormData)
  return mocks.toast.mock.calls[0][0] as { title: string; description: string }
}

describe('CreateBugReportDialog', () => {
  beforeEach(() => {
    mocks.send.mockReset()
    mocks.toast.mockReset()
    mocks.sending = null
  })

  it.each(['json', 'media'] as const)('cannot be sent twice while the report is on its way: %s', (kind) => {
    mocks.sending = kind
    openDialog()
    expect(screen.getByRole('button', { name: /^Submit/ })).toBeDisabled()
  })

  it.each([
    { status: 'TIMEOUT_ERROR', error: 'TimeoutError' },
    { status: 'FETCH_ERROR', error: 'Failed to fetch' },
    { status: 502, data: { message: 'Application failed to respond' } },
  ])('says that the report may still be saved when no answer comes: $status', async (error) => {
    const notice = await sendWithFile(() => Promise.reject(error as unknown as Error))
    expect(notice.title).toBe('No answer yet')
    expect(notice.description).toMatch(/may still be saved/)
  })

  it("shows the server's reason when it refuses", async () => {
    const notice = await sendWithFile(() => Promise.reject({ status: 403, data: { error: { code: 'FORBIDDEN', message: 'Reports are closed' } } } as unknown as Error))
    expect(notice).toMatchObject({ title: 'Report Failed', description: 'Reports are closed' })
  })

  it.each([
    { status: 413, data: undefined },
    { status: 'PARSING_ERROR', originalStatus: 413, data: '<html>', error: 'SyntaxError' },
  ])('says that a proxy refused the files: $status', async (error) => {
    const notice = await sendWithFile(() => Promise.reject(error as unknown as Error))
    expect(notice.title).toBe('Report Failed')
  })

  it('says that the report is made', async () => {
    const notice = await sendWithFile(() => Promise.resolve({ id: 1 }))
    expect(notice.title).toBe('Bug Report Created')
  })
})
