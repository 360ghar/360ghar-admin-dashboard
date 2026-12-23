import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminUser } from '@/types'
import type { AdminTourCreditSummary, CreditLedgerEntry } from '@/types/tours'
import TourCreditsPage from '../TourCreditsPage'

const summaryOf = (userId: number, patch: Partial<AdminTourCreditSummary> = {}): AdminTourCreditSummary => ({
  user_id: userId,
  tier: 'agent',
  monthly_grant: 200,
  period: '2026-12',
  // 200 granted - 60 used + 5 refunded + 10 adjusted.
  balance: 155,
  used: 60,
  refunded: 5,
  adjusted: 10,
  resets_at: '2027-01-01T00:00:00Z',
  costs: { analyze_scene: 1, pano_stitch_v3: 5, pano_preprocess: 0 },
  granted_by: null,
  ...patch,
})

const userOf = (id: number): AdminUser => ({
  id,
  full_name: `Ravi ${id}`,
  email: `user${id}@example.com`,
  role: 'agent',
  is_active: true,
  is_verified: true,
  created_at: '2026-12-01T00:00:00Z',
})

const ledgerEntry: CreditLedgerEntry = {
  id: 91,
  user_id: 5,
  delta: -10,
  reason: 'adjust',
  period: '2026-12',
  job_id: null,
  note: 'Refund was paid twice',
  created_by: 1,
  created_at: '2026-12-19T10:00:00Z',
}

type CreditsResult = {
  currentData?: AdminTourCreditSummary
  error?: unknown
  refetch: () => void
  isFetching?: boolean
  startedTimeStamp?: number
}

const mocks = vi.hoisted(() => ({
  history: vi.fn<() => {
    currentData: { items: CreditLedgerEntry[]; next_cursor: string | null }
    error?: unknown
    refetch?: () => void
  }>(),
  creditsArgs: vi.fn(),
  userArgs: vi.fn(),
  setEntitlement: vi.fn(),
  adjust: vi.fn(),
  toast: vi.fn(),
  refetch: vi.fn(),
  credits: (() => ({ refetch: () => undefined })) as (userId: number) => CreditsResult,
}))

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverStub)

vi.mock('@/features/tours/api/toursAdminApi', () => ({
  useGetCreditLedgerQuery: () => mocks.history(),
  useGetTourCreditsQuery: (userId: number, options: unknown) => {
    mocks.creditsArgs(userId, options)
    return mocks.credits(userId)
  },
  useSetTourEntitlementMutation: () => [mocks.setEntitlement, { isLoading: false }],
  useAdjustTourCreditsMutation: () => [mocks.adjust, { isLoading: false }],
}))
vi.mock('@/features/users/api/usersApi', () => ({
  useGetUserQuery: (id: number, options: { skip?: boolean }) => {
    mocks.userArgs(id, options)
    return { currentData: options.skip ? undefined : userOf(id) }
  },
  useGetUsersQuery: () => ({ currentData: undefined, error: undefined }),
}))
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'admin' }) }))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }))
// CountUp runs a spring. The stub prints the final value with the same formatter and class.
vi.mock('@/components/reactbits/CountUp', () => ({
  default: ({ to, format, className }: { to: number; format?: (n: number) => string; className?: string }) => (
    <span className={className}>{format ? format(to) : to}</span>
  ),
}))

function LocationProbe() {
  return <div data-testid="location">{useLocation().pathname}</div>
}

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/tours/credits" element={<TourCreditsPage />} />
        <Route path="/tours/credits/:userId" element={<TourCreditsPage />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  )

const resolved = <T,>(value: T) => ({ unwrap: () => Promise.resolve(value) })
const rejected = (error: unknown) => ({ unwrap: () => Promise.reject(error) })

const pickUserId = (id: number) => {
  fireEvent.change(screen.getByLabelText('User'), { target: { value: `#${id}` } })
  fireEvent.click(screen.getByRole('button', { name: `Use user #${id}` }))
}

const ledgerSums = () => screen.getByLabelText('Ledger sums of 2026-12')
const sumOf = (label: string) => within(ledgerSums()).getByText(label).nextElementSibling
/** The balance tile of the summary card. */
const balanceTile = () => within(screen.getByLabelText('Credit totals')).getByText('Balance').nextElementSibling as HTMLElement

describe('TourCreditsPage', () => {
  beforeAll(() => {
    // Reduced motion: plain title and content, no gsap.
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia
    // Radix Select scrolls the chosen option into view.
    Element.prototype.scrollIntoView = vi.fn()
  })

  beforeEach(() => {
    mocks.history.mockReturnValue({ currentData: { items: [], next_cursor: null } })
    vi.clearAllMocks()
    mocks.credits = (userId) => ({ currentData: summaryOf(userId), error: undefined, refetch: mocks.refetch })
    mocks.setEntitlement.mockImplementation(({ userId, body }: { userId: number; body: { tier: string; monthly_grant: number | null } }) =>
      resolved({ user_id: userId, ...body, granted_by: 1 }),
    )
    mocks.adjust.mockImplementation(() => resolved(ledgerEntry))
  })

  it('shows the picker and an empty state when the URL has no user id', () => {
    renderAt('/tours/credits')
    expect(screen.getByRole('heading', { level: 1, name: 'Tour credits' })).toBeInTheDocument()
    expect(screen.getByLabelText('User')).toBeInTheDocument()
    expect(screen.getByText('Find a user to see tour credits')).toBeInTheDocument()
    expect(mocks.creditsArgs).not.toHaveBeenCalled()
    expect(mocks.userArgs).toHaveBeenLastCalledWith(0, { skip: true })
    expect(screen.queryByRole('link', { name: 'Jobs of this user' })).not.toBeInTheDocument()
  })

  it('goes to the credits of the picked user', () => {
    renderAt('/tours/credits')
    pickUserId(7)
    expect(screen.getByTestId('location')).toHaveTextContent('/tours/credits/7')
    expect(mocks.creditsArgs).toHaveBeenLastCalledWith(7, undefined)
    expect(screen.getByText('Ravi 7 · #7 · agent')).toBeInTheDocument()
  })

  it('names the user in the last breadcrumb and links back to the credits page', () => {
    renderAt('/tours/credits/5')
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(crumbs).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard')
    expect(within(crumbs).getByRole('link', { name: 'Tour Credits' })).toHaveAttribute('href', '/tours/credits')
    expect(within(crumbs).getByText('User #5')).toHaveAttribute('aria-current', 'page')
    // Not the page title again ("Tour credits") as the last crumb.
    expect(within(crumbs).queryByText('Tour credits')).not.toBeInTheDocument()
  })

  it('shows the summary, the ledger sums, the job costs and the jobs link', () => {
    renderAt('/tours/credits/5')
    expect(mocks.userArgs).toHaveBeenLastCalledWith(5, { skip: false })
    expect(screen.getByText('Ravi 5 · #5 · agent')).toBeInTheDocument()
    // The tier badge sits next to the card title (the tier select also shows "Agent").
    expect(within(screen.getByText('Credits this month').parentElement as HTMLElement).getByText('Agent')).toBeInTheDocument()
    expect(screen.getByText(/^Follows the user role/)).toBeInTheDocument()

    const balance = balanceTile()
    expect(balance).toHaveTextContent('155')
    expect(within(balance).getByText('155')).not.toHaveClass('text-destructive')

    expect(sumOf('Monthly grant')).toHaveTextContent('+200')
    expect(sumOf('Used by jobs')).toHaveTextContent('-60')
    expect(sumOf('Refunds')).toHaveTextContent('+5')
    expect(sumOf('Admin adjustments')).toHaveTextContent('+10')
    expect(screen.queryByText(/starts on/)).not.toBeInTheDocument()

    const costs = screen.getByRole('table', { name: 'Credit cost of each job type' })
    expect(within(costs).getByRole('row', { name: 'Stitch panorama v3 5' })).toBeInTheDocument()
    expect(within(costs).getByRole('row', { name: 'Prepare panorama 0' })).toBeInTheDocument()
    expect(within(costs).getByText('Analyze scene')).toBeInTheDocument()

    expect(screen.getByRole('link', { name: 'Jobs of this user' })).toHaveAttribute('href', '/tours/jobs?user_id=5')
    expect(screen.getByText('Ledger history')).toBeInTheDocument()
    expect(screen.getByText('No adjustments in this session')).toBeInTheDocument()
  })

  it('shows a negative balance in the destructive color and a grant that starts next month', () => {
    mocks.credits = (userId) => ({
      // The user got 200 this month. An admin then set 500, which starts next month.
      currentData: summaryOf(userId, { monthly_grant: 500, granted_by: 1, balance: -20, used: 220, refunded: 0, adjusted: 0 }),
      refetch: mocks.refetch,
    })
    renderAt('/tours/credits/5')
    expect(screen.getByText(/^Set by admin #1/)).toBeInTheDocument()
    expect(within(balanceTile()).getByText('-20')).toHaveClass('text-destructive')
    expect(sumOf('Monthly grant')).toHaveTextContent('+200')
    expect(sumOf('Balance')).toHaveTextContent('-20')
    expect(screen.getByText(/This month's grant was 200 credits\. The grant of 500 credits starts on/)).toBeInTheDocument()
  })

  it('shows an empty state when the API gives no job costs, and keeps each hint in a dd', () => {
    mocks.credits = (userId) => ({ currentData: summaryOf(userId, { costs: {} }), refetch: mocks.refetch })
    renderAt('/tours/credits/5')
    expect(screen.queryByRole('table', { name: 'Credit cost of each job type' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'No job costs' })).toBeInTheDocument()
    expect(screen.getByText('The API returned no credit cost for any job type.')).toBeInTheDocument()
    // A div group in a dl can hold only dt and dd elements.
    const totals = screen.getByLabelText('Credit totals')
    expect(within(totals).getByText('Credits left').tagName).toBe('DD')
    expect(balanceTile()).toHaveTextContent('155')
  })

  it('sends a null grant for an empty input and the number for 500', async () => {
    renderAt('/tours/credits/5')
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    await waitFor(() =>
      expect(mocks.setEntitlement).toHaveBeenCalledWith({ userId: 5, body: { tier: 'agent', monthly_grant: null } }),
    )

    // Radix Select opens on the keyboard (jsdom has no pointer capture).
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Tier' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('option', { name: 'Builder' }))
    fireEvent.change(screen.getByLabelText('Monthly grant'), { target: { value: ' 500 ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    await waitFor(() =>
      expect(mocks.setEntitlement).toHaveBeenLastCalledWith({ userId: 5, body: { tier: 'builder', monthly_grant: 500 } }),
    )
    expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Tier saved' }))
    expect(
      screen.getByText(/After you save, the tier no longer follows the user role\. .*Use Adjust credits to give credits now\./),
    ).toBeInTheDocument()
  })

  it('shows the current grant next to the grant input', () => {
    renderAt('/tours/credits/5')
    expect(screen.getByText('Current grant: 200 credits a month. Leave it empty to use the tier default.')).toBeInTheDocument()
  })

  it('asks to confirm before an empty grant replaces a grant that an admin set', async () => {
    mocks.credits = (userId) => ({
      currentData: summaryOf(userId, { tier: 'team', monthly_grant: 5000, granted_by: 1 }),
      refetch: mocks.refetch,
    })
    renderAt('/tours/credits/5')
    expect(screen.getByText(/^Current grant: 5,000 credits a month\./)).toBeInTheDocument()

    // Change only the tier and save. The empty grant would send null (the tier default).
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Tier' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('option', { name: 'Builder' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))

    const confirm = await screen.findByRole('alertdialog')
    expect(within(confirm).getByRole('heading', { name: 'Use the tier default grant?' })).toBeInTheDocument()
    expect(confirm).toHaveTextContent('The current grant is 5,000 credits a month.')
    expect(confirm).toHaveTextContent('An empty grant gives the default grant of the Builder tier.')
    expect(mocks.setEntitlement).not.toHaveBeenCalled()

    // Cancel sends nothing.
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(mocks.setEntitlement).not.toHaveBeenCalled()

    // Confirm sends the tier default.
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Use tier default' }))
    await waitFor(() =>
      expect(mocks.setEntitlement).toHaveBeenCalledWith({ userId: 5, body: { tier: 'builder', monthly_grant: null } }),
    )
    expect(mocks.setEntitlement).toHaveBeenCalledOnce()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Tier saved' }))
  })

  it('says that the current grant of an admin-set tier can be the tier default', async () => {
    mocks.credits = (userId) => ({
      currentData: summaryOf(userId, { tier: 'team', monthly_grant: 5000, granted_by: 1 }),
      refetch: mocks.refetch,
    })
    renderAt('/tours/credits/5')
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    const confirm = await screen.findByRole('alertdialog')
    expect(confirm).toHaveTextContent('An admin set the tier of user #5.')
    expect(confirm).toHaveTextContent('It can be a grant that an admin typed or the default grant of the tier.')
    expect(confirm).toHaveTextContent('To set a specific grant, select Cancel and type the number in Monthly grant.')
    expect(confirm).not.toHaveTextContent('An admin set the grant')
  })

  it('keeps the confirm dialog open when the confirmed save fails, and saves on the next try', async () => {
    mocks.credits = (userId) => ({
      currentData: summaryOf(userId, { tier: 'team', monthly_grant: 5000, granted_by: 1 }),
      refetch: mocks.refetch,
    })
    mocks.setEntitlement.mockImplementationOnce(() =>
      rejected({ status: 500, data: { error: { code: 'INTERNAL_ERROR', message: 'Database is busy' } } }),
    )
    renderAt('/tours/credits/5')
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    const confirm = await screen.findByRole('alertdialog')
    fireEvent.click(within(confirm).getByRole('button', { name: 'Use tier default' }))

    expect(await within(confirm).findByRole('alert')).toHaveTextContent('Database is busy')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Could not save the tier', variant: 'destructive' }))

    fireEvent.click(within(confirm).getByRole('button', { name: 'Use tier default' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(mocks.setEntitlement).toHaveBeenCalledTimes(2)
    expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Tier saved' }))
  })

  it('asks to confirm an empty grant after this form saved a grant, also when the summary is not refreshed', async () => {
    // The summary stays at granted_by null: the refetch after the save failed or did not end.
    renderAt('/tours/credits/5')
    const grant = screen.getByLabelText('Monthly grant')
    fireEvent.change(grant, { target: { value: '500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    await waitFor(() => expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Tier saved' })))

    fireEvent.change(grant, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    const confirm = await screen.findByRole('alertdialog')
    expect(confirm).toHaveTextContent('The current grant is 500 credits a month.')
    expect(mocks.setEntitlement).toHaveBeenCalledOnce()
  })

  /** Saves a grant of 500 for user 5. */
  const saveGrant500 = async () => {
    renderAt('/tours/credits/5')
    fireEvent.change(screen.getByLabelText('Monthly grant'), { target: { value: '500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    await waitFor(() => expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Tier saved' })))
  }
  /** Gives the page `next` and renders it again through a credit adjustment. */
  const readAgain = async (next: Omit<CreditsResult, 'refetch'>) => {
    mocks.credits = () => ({ ...next, refetch: mocks.refetch })
    const adjusted = mocks.adjust.mock.calls.length
    const delta = screen.getByLabelText('Credits to add or take away')
    fireEvent.change(delta, { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Goodwill credits' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adjust credits' }))
    await waitFor(() => expect(mocks.adjust).toHaveBeenCalledTimes(adjusted + 1))
    // The form is empty again after the session row is added, so the page rendered again.
    await waitFor(() => expect(delta).toHaveValue(''))
  }
  /** Sends an empty grant and returns the confirm dialog. */
  const confirmEmptyGrant = () => {
    fireEvent.change(screen.getByLabelText('Monthly grant'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    return screen.findByRole('alertdialog')
  }
  const saveThenRead = async (next: Omit<CreditsResult, 'refetch'>) => {
    await saveGrant500()
    await readAgain(next)
    return confirmEmptyGrant()
  }
  // Another admin set 800.
  const otherAdminGrant = summaryOf(5, { monthly_grant: 800, granted_by: 2 })

  it('reads a newer summary after a save, not the saved grant (another admin set 800)', async () => {
    // The read started after the save succeeded.
    const confirm = await saveThenRead({ currentData: otherAdminGrant, isFetching: false, startedTimeStamp: Number.MAX_SAFE_INTEGER - 1 })
    expect(confirm).toHaveTextContent('The current grant is 800 credits a month.')
    expect(confirm).not.toHaveTextContent('500')
  })

  it('uses the read that populated the cache even if its successor already started', async () => {
    const currentData = { ...otherAdminGrant, readId: Number.MAX_SAFE_INTEGER - 1 }
    const confirm = await saveThenRead({ currentData, isFetching: true, startedTimeStamp: Number.MAX_SAFE_INTEGER })
    expect(confirm).toHaveTextContent('The current grant is 800 credits a month.')
  })

  it('rejects a stale summary read while the PUT was pending even if the invalidation failed', async () => {
    const currentData = { ...otherAdminGrant, readId: 101 }
    mocks.setEntitlement.mockReturnValueOnce(resolved({ ...otherAdminGrant, monthly_grant: 500, savedAt: 102 }))
    const confirm = await saveThenRead({ currentData, error: { status: 500 }, isFetching: false, startedTimeStamp: 103 })
    expect(confirm).toHaveTextContent('The current grant is 500 credits a month.')
  })

  it('keeps the saved grant when a read that started before the save ends after it', async () => {
    const confirm = await saveThenRead({ currentData: otherAdminGrant, isFetching: false, startedTimeStamp: Date.now() - 1000 })
    expect(confirm).toHaveTextContent('The current grant is 500 credits a month.')
  })

  it.each([
    ['runs', { isFetching: true }],
    ['fails', { isFetching: false, error: { status: 500, data: { error: { code: 'INTERNAL_ERROR', message: 'Database is busy' } } } }],
  ] as const)('keeps a newer summary when a later read %s', async (_label, state) => {
    await saveGrant500()
    await readAgain({ currentData: otherAdminGrant, isFetching: false, startedTimeStamp: Number.MAX_SAFE_INTEGER - 1 })
    // The next read runs or fails. RTK Query keeps the summary of the newer read.
    await readAgain({ currentData: otherAdminGrant, startedTimeStamp: Number.MAX_SAFE_INTEGER, ...state })
    const confirm = await confirmEmptyGrant()
    expect(confirm).toHaveTextContent('The current grant is 800 credits a month.')
    expect(confirm).not.toHaveTextContent('500')
  })

  it.each([
    ['still runs', { isFetching: true }],
    ['failed', { isFetching: false, error: { status: 500, data: { error: { code: 'INTERNAL_ERROR', message: 'Database is busy' } } } }],
  ] as const)('keeps the saved grant while the read after the save %s', async (_label, state) => {
    const confirm = await saveThenRead({ currentData: otherAdminGrant, startedTimeStamp: Number.MAX_SAFE_INTEGER - 1, ...state })
    expect(confirm).toHaveTextContent('The current grant is 500 credits a month.')
  })

  it('names no number after a save of the tier default grant, while the summary is not refreshed', async () => {
    // The summary stays at 200 credits and granted_by null. The save sends and returns a null grant.
    renderAt('/tours/credits/5')
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    await waitFor(() => expect(mocks.setEntitlement).toHaveBeenCalledWith({ userId: 5, body: { tier: 'agent', monthly_grant: null } }))
    await waitFor(() => expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Tier saved' })))

    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    const confirm = await screen.findByRole('alertdialog')
    expect(confirm).toHaveTextContent('The current grant is the default grant of the Agent tier.')
    expect(confirm).not.toHaveTextContent('200 credits')
    expect(mocks.setEntitlement).toHaveBeenCalledOnce()
  })

  it('asks to confirm an empty grant after a save whose response has no granted_by', async () => {
    mocks.setEntitlement.mockImplementation(({ userId, body }: { userId: number; body: { tier: string; monthly_grant: number | null } }) =>
      resolved({ user_id: userId, ...body }),
    )
    renderAt('/tours/credits/5')
    const grant = screen.getByLabelText('Monthly grant')
    fireEvent.change(grant, { target: { value: '500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    await waitFor(() => expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Tier saved' })))

    fireEvent.change(grant, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('The current grant is 500 credits a month.')
    expect(mocks.setEntitlement).toHaveBeenCalledOnce()
  })

  it('links the grant error and the tier error to their fields', async () => {
    renderAt('/tours/credits/5')
    const grant = screen.getByLabelText('Monthly grant')
    fireEvent.change(grant, { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    await waitFor(() =>
      expect(grant).toHaveAccessibleDescription(
        'Current grant: 200 credits a month. Leave it empty to use the tier default. Enter a whole number from 0 to 1,000,000, or leave it empty',
      ),
    )

    mocks.setEntitlement.mockImplementationOnce(() =>
      rejected({
        status: 422,
        data: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Validation failed',
            details: { fields: [{ field: 'body.tier', msg: 'input should be a known tier', type: 'enum' }] },
          },
        },
      }),
    )
    fireEvent.change(grant, { target: { value: '500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Tier' })).toHaveAccessibleDescription('Input should be a known tier'),
    )
  })

  it('saves a typed grant at once, also when an admin set the grant before', async () => {
    mocks.credits = (userId) => ({
      currentData: summaryOf(userId, { tier: 'team', monthly_grant: 5000, granted_by: 1 }),
      refetch: mocks.refetch,
    })
    renderAt('/tours/credits/5')
    fireEvent.change(screen.getByLabelText('Monthly grant'), { target: { value: '5000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    await waitFor(() =>
      expect(mocks.setEntitlement).toHaveBeenCalledWith({ userId: 5, body: { tier: 'team', monthly_grant: 5000 } }),
    )
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('shows 0 with no sign when no job used credits this month', () => {
    mocks.credits = (userId) => ({
      currentData: summaryOf(userId, { used: 0, refunded: 0, adjusted: 0, balance: 200 }),
      refetch: mocks.refetch,
    })
    renderAt('/tours/credits/5')
    expect(sumOf('Used by jobs')).toHaveTextContent(/^0$/)
    expect(sumOf('Refunds')).toHaveTextContent(/^0$/)
    expect(sumOf('Monthly grant')).toHaveTextContent(/^\+200$/)
  })

  it('shows the delta message for 0 and does not call the API', async () => {
    renderAt('/tours/credits/5')
    fireEvent.change(screen.getByLabelText('Credits to add or take away'), { target: { value: '0' } })
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adjust credits' }))
    expect(await screen.findByText('Enter a whole number from -100,000 to 100,000, not 0')).toBeInTheDocument()
    expect(mocks.adjust).not.toHaveBeenCalled()
  })

  it('keeps history on refresh failure without repeating the latest adjustment', async () => {
    const refetch = vi.fn()
    mocks.history.mockReturnValue({
      currentData: { items: [ledgerEntry, { ...ledgerEntry, id: 90, note: 'Earlier adjustment' }], next_cursor: null },
      error: { status: 503 },
      refetch,
    })
    renderAt('/tours/credits/5')
    fireEvent.change(screen.getByLabelText('Credits to add or take away'), { target: { value: '-10' } })
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Refund was paid twice' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adjust credits' }))
    await screen.findByRole('table', { name: 'Adjustments in this session' })
    expect(screen.getAllByText('Refund was paid twice')).toHaveLength(1)
    expect(screen.getByText('Earlier adjustment')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Retry ledger' }))
    expect(refetch).toHaveBeenCalledOnce()
  })

  it('sends a negative delta with the note and adds the row to the session table', async () => {
    renderAt('/tours/credits/5')
    const delta = screen.getByLabelText('Credits to add or take away')
    fireEvent.change(delta, { target: { value: '-10' } })
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: '  Refund was paid twice ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adjust credits' }))

    await waitFor(() =>
      expect(mocks.adjust).toHaveBeenCalledWith({ userId: 5, body: { delta: -10, note: 'Refund was paid twice' } }),
    )
    const table = await screen.findByRole('table', { name: 'Adjustments in this session' })
    const row = within(table).getByText('Admin adjustment').closest('tr') as HTMLElement
    expect(row).toHaveTextContent('-10')
    expect(row).toHaveTextContent('Refund was paid twice')
    expect(row).toHaveTextContent('Admin #1')
    // The form is empty again.
    await waitFor(() => expect(delta).toHaveValue(''))

    // Another user starts with no session rows.
    pickUserId(7)
    expect(screen.getByTestId('location')).toHaveTextContent('/tours/credits/7')
    expect(screen.queryByRole('table', { name: 'Adjustments in this session' })).not.toBeInTheDocument()
    expect(screen.getByText('No adjustments in this session')).toBeInTheDocument()
  })

  it('links each adjust error to its field and marks both fields as required', async () => {
    renderAt('/tours/credits/5')
    fireEvent.click(screen.getByRole('button', { name: 'Adjust credits' }))
    const delta = screen.getByLabelText('Credits to add or take away')
    const reason = screen.getByLabelText('Reason')
    await waitFor(() => expect(delta).toHaveAccessibleDescription('Enter a whole number from -100,000 to 100,000, not 0'))
    expect(reason).toHaveAccessibleDescription('Give a reason of 3 to 500 characters')
    expect(delta).toBeRequired()
    expect(reason).toBeRequired()
    expect(mocks.adjust).not.toHaveBeenCalled()
  })

  it('keeps an adjustment that the admin types while the previous one is saved', async () => {
    let finish: (entry: CreditLedgerEntry) => void = () => undefined
    mocks.adjust.mockImplementation(() => ({ unwrap: () => new Promise<CreditLedgerEntry>((resolve) => { finish = resolve }) }))
    renderAt('/tours/credits/5')
    const delta = screen.getByLabelText('Credits to add or take away')
    const reason = screen.getByLabelText('Reason')
    fireEvent.change(delta, { target: { value: '-10' } })
    fireEvent.change(reason, { target: { value: 'Refund was paid twice' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adjust credits' }))
    await waitFor(() => expect(mocks.adjust).toHaveBeenCalledOnce())

    fireEvent.change(delta, { target: { value: '25' } })
    fireEvent.change(reason, { target: { value: 'Goodwill credits' } })
    act(() => { finish(ledgerEntry) })

    expect(await screen.findByRole('table', { name: 'Adjustments in this session' })).toBeInTheDocument()
    expect(delta).toHaveValue('25')
    expect(reason).toHaveValue('Goodwill credits')
  })

  it.each([
    ['the reason', '-10', 'Goodwill credits', '', 'Goodwill credits'],
    ['the delta', '25', 'Refund was paid twice', '25', ''],
  ] as const)('clears only the unchanged field when the admin changes %s during the save', async (_label, deltaNow, noteNow, deltaAfter, noteAfter) => {
    let finish: (entry: CreditLedgerEntry) => void = () => undefined
    mocks.adjust.mockImplementation(() => ({ unwrap: () => new Promise<CreditLedgerEntry>((resolve) => { finish = resolve }) }))
    renderAt('/tours/credits/5')
    const delta = screen.getByLabelText('Credits to add or take away')
    const reason = screen.getByLabelText('Reason')
    fireEvent.change(delta, { target: { value: '-10' } })
    fireEvent.change(reason, { target: { value: 'Refund was paid twice' } })
    fireEvent.click(screen.getByRole('button', { name: 'Adjust credits' }))
    await waitFor(() => expect(mocks.adjust).toHaveBeenCalledOnce())

    fireEvent.change(delta, { target: { value: deltaNow } })
    fireEvent.change(reason, { target: { value: noteNow } })
    act(() => { finish(ledgerEntry) })

    expect(await screen.findByRole('table', { name: 'Adjustments in this session' })).toBeInTheDocument()
    await waitFor(() => expect(delta).toHaveValue(deltaAfter))
    expect(reason).toHaveValue(noteAfter)
  })

  it('offers a retry when a refresh of the cached credits fails, and keeps the numbers', () => {
    const cached = summaryOf(5)
    mocks.credits = () => ({
      currentData: cached,
      error: { status: 500, data: { error: { code: 'INTERNAL_ERROR', message: 'Database is busy' } } },
      refetch: mocks.refetch,
    })
    renderAt('/tours/credits/5')
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Could not refresh the credits')
    expect(alert).toHaveTextContent('The numbers below can be out of date.')
    expect(balanceTile()).toHaveTextContent('155')
    fireEvent.click(within(alert).getByRole('button', { name: 'Refresh credits' }))
    expect(mocks.refetch).toHaveBeenCalledOnce()
  })

  it('maps a 422 field error onto the grant input', async () => {
    mocks.setEntitlement.mockImplementation(() =>
      rejected({
        status: 422,
        data: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Validation failed',
            details: { fields: [{ field: 'body.monthly_grant', msg: 'input should be 1000000 or less', type: 'less_than_equal' }] },
          },
        },
      }),
    )
    renderAt('/tours/credits/5')
    fireEvent.change(screen.getByLabelText('Monthly grant'), { target: { value: '500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))

    expect(await screen.findByText('Input should be 1000000 or less')).toBeInTheDocument()
    expect(screen.getByLabelText('Monthly grant')).toHaveAttribute('aria-invalid', 'true')
    expect(mocks.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Could not save the tier', variant: 'destructive' }),
    )
  })

  it('shows an error state for an unknown user and keeps the picker', () => {
    mocks.credits = () => ({
      currentData: undefined,
      error: { status: 404, data: { error: { code: 'USER_NOT_FOUND', message: 'User not found' } } },
      refetch: mocks.refetch,
    })
    renderAt('/tours/credits/404')
    expect(screen.getByRole('heading', { name: 'User not found' })).toBeInTheDocument()
    expect(screen.getByText('No user has the id #404. Find another user above.')).toBeInTheDocument()
    expect(screen.getByLabelText('User')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save tier' })).not.toBeInTheDocument()
  })

  it.each(['abc', '9876543210'])('shows the picker only for the user id %j', (userId) => {
    // 9876543210 is larger than the int4 maximum of the tours tables, so no tour data can belong to it.
    renderAt(`/tours/credits/${userId}`)
    expect(screen.getByLabelText('User')).toBeInTheDocument()
    expect(screen.getByText('Find a user to see tour credits')).toBeInTheDocument()
    expect(mocks.creditsArgs).not.toHaveBeenCalled()
  })
})
