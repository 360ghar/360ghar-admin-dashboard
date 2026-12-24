import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminAIJob } from '@/types/tours'
import { tourJobColumns } from '../../components/tourJobColumns'
import TourJobsPage from '../TourJobsPage'

const FULL_ERROR =
  'not_implemented: the GPU provider is not configured in P0. Set TOURS_GPU_PROVIDER and the worker image, then enqueue the job again.'

const failedJob: AdminAIJob = {
  id: 'job-failed-1',
  job_type: 'pano_stitch_v3',
  status: 'failed',
  queue: 'gpu',
  user_id: 5,
  tour_id: '3f2b9c1e-0000-4000-8000-000000000001',
  scene_id: null,
  progress: 40,
  attempts: 2,
  max_attempts: 3,
  cost_credits: 4,
  gpu_seconds: 61,
  gpu_cost_usd: 0.0123,
  error_message: FULL_ERROR,
  created_at: '2026-12-18T09:00:00Z',
  started_at: '2026-12-18T09:00:04Z',
  completed_at: '2026-12-18T09:00:30Z',
  queue_wait_s: 4.2,
  run_s: 26,
}

const completedJob: AdminAIJob = {
  ...failedJob,
  id: 'job-done-2',
  job_type: 'analyze_scene',
  status: 'completed',
  queue: 'cpu',
  user_id: 8,
  attempts: 1,
  gpu_seconds: null,
  gpu_cost_usd: null,
  error_message: null,
}

type ListResult = {
  currentData?: { items: AdminAIJob[]; has_more: boolean; next_cursor: string | null; limit: number }
  isFetching: boolean
  error?: unknown
  refetch: () => void
}

const mocks = vi.hoisted(() => ({
  listArgs: vi.fn(),
  jobArgs: vi.fn(),
  refetch: vi.fn(),
  list: {} as ListResult,
  job: { currentData: undefined as AdminAIJob | undefined, error: undefined as unknown, refetch: vi.fn() },
}))

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverStub)

vi.mock('@/features/tours/api/toursAdminApi', () => ({
  useListTourJobsQuery: (args: unknown, options: unknown) => {
    mocks.listArgs(args, options)
    return mocks.list
  },
  useGetTourJobQuery: (id: unknown, options: unknown) => {
    mocks.jobArgs(id, options)
    return mocks.job
  },
}))
vi.mock('@/features/users/api/usersApi', () => ({
  useGetUsersQuery: () => ({ currentData: undefined, error: undefined }),
}))
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'admin' }) }))

const page = (items: AdminAIJob[], nextCursor: string | null = null) => ({
  items,
  has_more: nextCursor !== null,
  next_cursor: nextCursor,
  limit: 20,
})

/** Shows the URL search, and navigates from outside the page (as a link in another page does). */
function RouterProbe() {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <div data-testid="search">{location.search}</div>
      <button type="button" onClick={() => { void navigate('/tours/jobs?tour_id=tour-from-link') }}>Go to tour-from-link</button>
      <button type="button" onClick={() => { void navigate('/tours/jobs') }}>Go to all jobs</button>
    </>
  )
}

const renderAt = (url = '/tours/jobs') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <TourJobsPage />
      <RouterProbe />
    </MemoryRouter>,
  )

/** The table row of a job, found by its type label. */
const rowOf = (label: string) => {
  const row = screen.getByText(label).closest('tr')
  if (!row) throw new Error(`No table row for ${label}`)
  return row
}

/** The cell of a row under a column header. */
const cellOf = (row: HTMLElement, header: string) => {
  const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent)
  return within(row).getAllByRole('cell')[headers.indexOf(header)]
}

const lastListCall = () => mocks.listArgs.mock.lastCall as [Record<string, unknown>, Record<string, unknown>]

describe('TourJobsPage', () => {
  beforeAll(() => {
    // Desktop width (the table, not the cards) and reduced motion (plain title, no gsap).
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
    vi.clearAllMocks()
    window.localStorage.clear()
    mocks.list = { currentData: page([failedJob, completedJob]), isFetching: false, error: undefined, refetch: mocks.refetch }
    mocks.job = { currentData: undefined, error: undefined, refetch: vi.fn() }
  })

  it('shows the original queue, timing and cost of a historical GPU stitch', () => {
    renderAt()
    expect(screen.getByRole('heading', { level: 1, name: 'Tour jobs' })).toBeInTheDocument()
    const row = rowOf('Stitch panorama v3')
    expect(within(row).getByText('GPU')).toBeInTheDocument()
    expect(cellOf(row, 'Credits')).toHaveTextContent(/^4$/)
    expect(within(row).getByText('Failed')).toBeInTheDocument()
    expect(within(row).getByText('2 / 3')).toBeInTheDocument()
    expect(cellOf(row, 'Wait')).toHaveTextContent('4.2 s')
    expect(cellOf(row, 'Run')).toHaveTextContent('26 s')
    expect(cellOf(row, 'GPU')).toHaveTextContent('1 min 01 s')
    expect(cellOf(row, 'GPU')).toHaveTextContent('$0.0123')
    expect(within(row).getByRole('link', { name: '#5' })).toHaveAttribute('href', '/tours/credits/5')
    // The row shows only the start of the error.
    expect(within(row).queryByText(FULL_ERROR)).not.toBeInTheDocument()
  })

  it.each([
    ['cpu', null, '—'],
    ['cpu', 0, '$0.00'],
    ['gpu', null, '—'],
  ] as const)('shows the %s stitch queue with GPU cost %s', (queue, gpu_cost_usd, cost) => {
    const stitch: AdminAIJob = {
      ...completedJob, job_type: 'pano_stitch_v3', queue, max_attempts: 2, cost_credits: 5, gpu_cost_usd,
    }
    mocks.list.currentData = page([stitch])
    renderAt()
    const row = rowOf('Stitch panorama v3')
    expect(within(cellOf(row, 'Type')).getByText(queue.toUpperCase())).toBeInTheDocument()
    expect(cellOf(row, 'Credits')).toHaveTextContent(/^5$/)
    expect(within(cellOf(row, 'GPU')).getByText(cost)).toBeInTheDocument()
  })

  it('shows zero credits for panorama preprocessing on the CPU queue', () => {
    mocks.list.currentData = page([{ ...completedJob, job_type: 'pano_preprocess', cost_credits: 0 }])
    renderAt()
    const row = rowOf('Prepare panorama')
    expect(within(cellOf(row, 'Type')).getByText('CPU')).toBeInTheDocument()
    expect(cellOf(row, 'Credits')).toHaveTextContent(/^0$/)
    expect(cellOf(row, 'GPU')).toHaveTextContent(/^—$/)
  })

  it('shows a dash for a job with no GPU time and no GPU cost', () => {
    renderAt()
    const row = rowOf('Analyze scene')
    expect(cellOf(row, 'GPU')).toHaveTextContent(/^—$/)
    expect(within(row).getByText('Completed')).toBeInTheDocument()
  })

  it('sends the URL filters and the polling options to the list query', () => {
    renderAt('/tours/jobs?user_id=5&status=failed')
    expect(mocks.listArgs).toHaveBeenLastCalledWith(
      { status: 'failed', user_id: 5, cursor: null, limit: 20 },
      { pollingInterval: 15_000, skipPollingIfUnfocused: true },
    )
    expect(screen.getByText('User #5')).toBeInTheDocument()
  })

  it('goes back to the first page when the status filter changes', async () => {
    mocks.list = { ...mocks.list, currentData: page([failedJob], 'c2') }
    renderAt()
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(lastListCall()[0]).toEqual({ cursor: 'c2', limit: 20 })

    // Radix Select opens on the keyboard (jsdom has no pointer capture).
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Job status' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('option', { name: 'Completed' }))
    await waitFor(() => expect(lastListCall()[0]).toEqual({ status: 'completed', cursor: null, limit: 20 }))
  })

  it('shows the empty state when no job matches', () => {
    mocks.list = { ...mocks.list, currentData: page([]) }
    renderAt('/tours/jobs?status=cancelled')
    expect(screen.getByText('No jobs match these filters')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('does not say that no job matches when a later page is empty', () => {
    const firstPage = { ...mocks.list, currentData: page([failedJob], 'c2') }
    mocks.list = firstPage
    renderAt('/tours/jobs?status=pending')
    // The jobs of page 2 left the status filter, for example because they finished.
    mocks.list = { ...firstPage, currentData: page([]) }
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(lastListCall()[0]).toEqual({ status: 'pending', cursor: 'c2', limit: 20 })

    expect(screen.getByText('No more jobs on this page')).toBeInTheDocument()
    expect(screen.queryByText('No jobs match these filters')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeEnabled()

    mocks.list = firstPage
    fireEvent.click(screen.getByRole('button', { name: 'Go to the first page' }))
    expect(lastListCall()[0]).toEqual({ status: 'pending', cursor: null, limit: 20 })
    expect(screen.getByRole('table')).toBeInTheDocument()
  })

  it('shows a loading table with one column for each column of the jobs table', () => {
    mocks.list = { currentData: undefined, isFetching: true, error: undefined, refetch: mocks.refetch }
    renderAt()
    const loading = screen.getByText('Loading content…').closest('[role="status"]')
    const headerRow = loading?.querySelector('[aria-hidden="true"] > div > div')
    expect(headerRow?.children).toHaveLength(tourJobColumns(() => undefined).length)
  })

  it.each([
    ['a page with jobs', [failedJob], 'No jobs match these filters', false],
    ['an empty page', [], 'No jobs match these filters', true],
  ] as const)('says that %s can be out of date when a refresh fails', (_label, items, emptyTitle, empty) => {
    mocks.list = {
      currentData: page([...items]),
      isFetching: false,
      error: { status: 500, data: { error: { code: 'INTERNAL_ERROR', message: 'Database is busy' } } },
      refetch: mocks.refetch,
    }
    renderAt()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Could not refresh the list')
    expect(alert).toHaveTextContent('The results below can be out of date.')
    if (empty) expect(screen.getByText(emptyTitle)).toBeInTheDocument()
    else expect(screen.getByRole('table')).toBeInTheDocument()
    fireEvent.click(within(alert).getByRole('button', { name: 'Refresh list' }))
    expect(mocks.refetch).toHaveBeenCalledOnce()
  })

  it('shows the error state and retries', () => {
    mocks.list = {
      currentData: undefined,
      isFetching: false,
      error: { status: 403, data: { error: { code: 'ADMIN_REQUIRED', message: 'Admin role required' } } },
      refetch: mocks.refetch,
    }
    renderAt()
    expect(screen.getByText('Could not load tour jobs')).toBeInTheDocument()
    // The filters stay on the page.
    expect(screen.getByRole('combobox', { name: 'Job status' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(mocks.refetch).toHaveBeenCalledOnce()
  })

  it('opens the job on a row click and shows the full error', async () => {
    mocks.job = { currentData: failedJob, error: undefined, refetch: vi.fn() }
    renderAt()
    fireEvent.click(cellOf(rowOf('Stitch panorama v3'), 'Created'))

    const dialog = await screen.findByRole('dialog')
    // A fresh read on each open. A failed job is final, so no polling.
    expect(mocks.jobArgs).toHaveBeenLastCalledWith('job-failed-1', {
      skip: false,
      refetchOnMountOrArgChange: true,
      pollingInterval: 0,
      skipPollingIfUnfocused: true,
    })
    expect(within(dialog).getByText(FULL_ERROR)).toBeInTheDocument()
    expect(within(dialog).getByText('Only the job owner can cancel a job. The admin API has no cancel or retry.')).toBeInTheDocument()
    expect(within(dialog).getByText('job-failed-1')).toBeInTheDocument()
  })

  it('polls the detail of a processing job like the list', async () => {
    mocks.job = { currentData: { ...failedJob, status: 'processing', error_message: null }, error: undefined, refetch: vi.fn() }
    renderAt()
    fireEvent.click(cellOf(rowOf('Stitch panorama v3'), 'Created'))
    await screen.findByRole('dialog')
    expect(mocks.jobArgs).toHaveBeenLastCalledWith('job-failed-1', {
      skip: false,
      refetchOnMountOrArgChange: true,
      pollingInterval: 15_000,
      skipPollingIfUnfocused: true,
    })
  })

  describe('tour id filter', () => {
    const TOUR_ID = '3f2b9c1e-0000-4000-8000-000000000001'
    const tourIdInput = () => screen.getByLabelText('Tour id')
    const search = () => screen.getByTestId('search').textContent
    /** Move the fake clock inside act, so the debounce timer and its render run now. */
    const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

    beforeEach(() => {
      // Fake timers only here: waitFor and findBy stall under fake timers.
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('writes the typed tour id to the URL and the query only after 300 ms, and starts again at page 1', () => {
      mocks.list = { ...mocks.list, currentData: page([failedJob], 'c2') }
      renderAt()
      fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
      expect(lastListCall()[0]).toEqual({ cursor: 'c2', limit: 20 })

      fireEvent.change(tourIdInput(), { target: { value: ` ${TOUR_ID} ` } })
      advance(299)
      expect(search()).toBe('')
      expect(lastListCall()[0]).toEqual({ cursor: 'c2', limit: 20 })

      advance(1)
      expect(search()).toBe(`?tour_id=${TOUR_ID}`)
      expect(lastListCall()[0]).toEqual({ tour_id: TOUR_ID, cursor: null, limit: 20 })
    })

    it('does not write a tour id that was typed and cleared before 300 ms', () => {
      renderAt('/tours/jobs?status=failed')
      fireEvent.change(tourIdInput(), { target: { value: 'abc' } })
      advance(100)
      fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
      advance(1000)
      expect(search()).toBe('')
      expect(tourIdInput()).toHaveValue('')
      expect(lastListCall()[0]).toEqual({ cursor: null, limit: 20 })
    })

    it('does not write a settled tour id back after Clear filters', () => {
      renderAt()
      fireEvent.change(tourIdInput(), { target: { value: TOUR_ID } })
      advance(300)
      expect(search()).toBe(`?tour_id=${TOUR_ID}`)

      fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
      expect(search()).toBe('')
      expect(tourIdInput()).toHaveValue('')
      // The debounced value is still the old id for 300 ms. It must not come back.
      advance(1000)
      expect(search()).toBe('')
      expect(tourIdInput()).toHaveValue('')
      expect(lastListCall()[0]).toEqual({ cursor: null, limit: 20 })
    })

    it('shows the tour id of a URL change from outside, and an empty input when the URL drops it', () => {
      renderAt()
      fireEvent.click(screen.getByRole('button', { name: 'Go to tour-from-link' }))
      expect(tourIdInput()).toHaveValue('tour-from-link')
      advance(1000)
      expect(search()).toBe('?tour_id=tour-from-link')
      expect(lastListCall()[0]).toEqual({ tour_id: 'tour-from-link', cursor: null, limit: 20 })

      fireEvent.click(screen.getByRole('button', { name: 'Go to all jobs' }))
      expect(tourIdInput()).toHaveValue('')
      advance(1000)
      // The old id does not come back from the pending debounce.
      expect(search()).toBe('')
      expect(lastListCall()[0]).toEqual({ cursor: null, limit: 20 })
    })
  })
})
