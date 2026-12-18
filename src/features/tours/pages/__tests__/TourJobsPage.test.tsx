import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminAIJob } from '@/types/tours'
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

const renderAt = (url = '/tours/jobs') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <TourJobsPage />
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

  it('shows the label, status, attempts, timing and GPU cost of a job', () => {
    renderAt()
    expect(screen.getByRole('heading', { level: 1, name: 'Tour jobs' })).toBeInTheDocument()
    const row = rowOf('Stitch panorama v3 (GPU)')
    expect(within(row).getByText('GPU')).toBeInTheDocument()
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
    fireEvent.click(cellOf(rowOf('Stitch panorama v3 (GPU)'), 'Created'))

    const dialog = await screen.findByRole('dialog')
    expect(mocks.jobArgs).toHaveBeenLastCalledWith('job-failed-1', { skip: false })
    expect(within(dialog).getByText(FULL_ERROR)).toBeInTheDocument()
    expect(within(dialog).getByText('Only the job owner can cancel a job. The admin API has no cancel or retry.')).toBeInTheDocument()
    expect(within(dialog).getByText('job-failed-1')).toBeInTheDocument()
  })
})
