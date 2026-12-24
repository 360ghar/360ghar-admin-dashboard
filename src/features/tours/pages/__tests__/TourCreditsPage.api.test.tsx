import { configureStore } from '@reduxjs/toolkit'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import authReducer from '@/features/auth/slices/authSlice'
import { api } from '@/store/api'
import type { AdminTourCreditSummary, CreditLedgerEntry } from '@/types/tours'
import TourCreditsPage from '../TourCreditsPage'

vi.mock('@/lib/supabase', () => ({ supabase: null }))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }), toast: vi.fn() }))

const summary: AdminTourCreditSummary = {
  user_id: 5, tier: 'agent', monthly_grant: 200, granted_by: null, period: '2026-12',
  balance: 200, used: 0, refunded: 0, adjusted: 0, resets_at: '2027-01-01T00:00:00Z', costs: {},
}
const saved = { user_id: 5, tier: 'agent', monthly_grant: 500, granted_by: 1 }
const otherGrant = { ...summary, monthly_grant: 800, granted_by: 2 }
const adjustment: CreditLedgerEntry = {
  id: 91, user_id: 5, delta: -10, reason: 'adjust', period: '2026-12',
  note: 'Refund was paid twice', job_id: null, created_by: 1, created_at: '2026-12-19T10:00:00Z',
}
const page = (...items: CreditLedgerEntry[]) =>
  Response.json({ items, next_cursor: null, has_more: false, limit: 20, total: null })
// 429 reaches the retry button immediately, without automatic GET retries.
const failedRefresh = () => Response.json({ error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Try later' } }, { status: 429 })

type Reply = () => Response | Promise<Response>

function deferredReply() {
  let send: (value: Response) => void
  const pending = new Promise<Response>(resolve => { send = resolve })
  return {
    reply: () => pending,
    finish: (value: unknown) => act(async () => { send(Response.json(value)); await pending }),
  }
}

async function openCredits({
  credits = () => Response.json(summary),
  save = () => Response.json(saved),
  ledger = () => page(),
}: { credits?: Reply; save?: Reply; ledger?: Reply }) {
  const store = configureStore({
    reducer: { auth: authReducer, [api.reducerPath]: api.reducer },
    middleware: defaults => defaults().concat(api.middleware),
  })
  vi.stubGlobal('fetch', (request: Request) => {
    const route = request.method + ' ' + new URL(request.url).pathname
    switch (route) {
      case 'GET /api/v1/users/5': return Response.json({ id: 5, full_name: 'Ravi', role: 'agent' })
      case 'GET /api/v1/admin/tours/entitlements/5': return credits()
      case 'PUT /api/v1/admin/tours/entitlements/5': return save()
      case 'GET /api/v1/admin/tours/credits/5/ledger': return ledger()
      case 'POST /api/v1/admin/tours/credits/5/adjust': return Response.json(adjustment, { status: 201 })
      default: throw new Error('Unexpected request ' + route)
    }
  })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/tours/credits/5']}>
        <Routes>
          <Route path="/tours/credits/:userId" element={<TourCreditsPage />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  )
  await screen.findByLabelText('Monthly grant')
}

function adjustCredits() {
  fireEvent.change(screen.getByLabelText('Credits to add or take away'), { target: { value: '-10' } })
  fireEvent.change(screen.getByLabelText('Reason'), { target: { value: adjustment.note } })
  fireEvent.click(screen.getByRole('button', { name: 'Adjust credits' }))
}

function submitGrant(value: string) {
  fireEvent.change(screen.getByLabelText('Monthly grant'), { target: { value } })
  fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    matches: query.includes('prefers-reduced-motion'),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => vi.unstubAllGlobals())

describe('Tour credits through the API store', () => {
  it('keeps cached rows on adjustment refresh failure and deduplicates the successful retry', async () => {
    const earlier = { ...adjustment, id: 90, note: 'Earlier adjustment' }
    const recovered = { ...adjustment, id: 92, note: 'Adjustment by another admin', created_by: 2 }
    const ledger = vi.fn<Reply>()
      .mockReturnValueOnce(page(earlier))
      .mockImplementationOnce(failedRefresh)
      .mockReturnValueOnce(page(recovered, adjustment, earlier))
    await openCredits({ ledger })
    await screen.findByText('Earlier adjustment')
    adjustCredits()

    await screen.findByText('Ledger refresh failed')
    const history = screen.getByRole('table', { name: 'Ledger history' })
    const session = screen.getByRole('table', { name: 'Adjustments in this session' })
    expect(within(history).getByText('Earlier adjustment')).toBeVisible()
    expect(within(session).getByText('Refund was paid twice')).toBeVisible()
    expect(screen.getAllByText('Refund was paid twice')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Retry ledger' }))
    expect(await within(history).findByText('Adjustment by another admin')).toBeVisible()
    expect(within(history).getByText('Earlier adjustment')).toBeVisible()
    expect(screen.getAllByText('Refund was paid twice')).toHaveLength(1)
    expect(screen.queryByText('Ledger refresh failed')).not.toBeInTheDocument()
    expect(ledger).toHaveBeenCalledTimes(3)
  })

  it('keeps the saved grant when a GET spans the PUT response and the invalidation GET fails', async () => {
    const pendingSave = deferredReply()
    const staleRead = deferredReply()
    const save = vi.fn(pendingSave.reply)
    const credits = vi.fn<Reply>()
      .mockReturnValueOnce(Response.json(summary))
      .mockImplementationOnce(failedRefresh)
      .mockImplementationOnce(staleRead.reply)
      .mockImplementationOnce(failedRefresh)
    await openCredits({ credits, save })

    // An adjustment exposes the manual refresh control. Start that GET while the PUT is pending.
    adjustCredits()
    const refresh = await screen.findByRole('button', { name: 'Refresh credits' })
    submitGrant('500')
    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    fireEvent.click(refresh)
    await waitFor(() => expect(credits).toHaveBeenCalledTimes(3))
    await pendingSave.finish(saved)
    await screen.findByRole('button', { name: 'Save tier' })
    await staleRead.finish(otherGrant)
    await waitFor(() => expect(credits).toHaveBeenCalledTimes(4))
    await screen.findByText(/^Current grant: 800 credits/)
    await screen.findByRole('button', { name: 'Refresh credits' })

    submitGrant('')
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('The current grant is 500 credits a month.')
  })

  it('retains the newer grant after the next adjustment refresh fails', async () => {
    const credits = vi.fn<Reply>()
      .mockReturnValueOnce(Response.json(summary))
      .mockReturnValueOnce(Response.json(otherGrant))
      .mockImplementationOnce(failedRefresh)
    await openCredits({ credits })
    submitGrant('500')
    await screen.findByText(/^Current grant: 800 credits/)
    adjustCredits()
    await screen.findByRole('button', { name: 'Refresh credits' })
    submitGrant('')
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('The current grant is 800 credits a month.')
    expect(credits).toHaveBeenCalledTimes(3)
  })
})
