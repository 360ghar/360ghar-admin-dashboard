import { configureStore } from '@reduxjs/toolkit'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import authReducer from '@/features/auth/slices/authSlice'
import { api } from '@/store/api'
import type { AdminAIJob } from '@/types/tours'
import '../../api/toursAdminApi'
import { TOUR_JOB_DETAIL_POLLING_MS, TourJobDetailDialog } from '../TourJobDetailDialog'

// A real store and a stubbed fetch: the test checks the requests that RTK Query sends, not hook options.

const FULL_ERROR = 'not_implemented: the GPU provider is not configured in P0.'

const processingJob: AdminAIJob = {
  id: 'job-1',
  job_type: 'pano_stitch_v3',
  status: 'processing',
  queue: 'gpu',
  user_id: 5,
  progress: 10,
  attempts: 1,
  max_attempts: 3,
  cost_credits: 4,
  error_message: null,
  created_at: '2026-12-18T09:00:00Z',
  started_at: '2026-12-18T09:00:04Z',
  completed_at: null,
  queue_wait_s: 4,
  run_s: null,
}

const failedJob: AdminAIJob = {
  ...processingJob,
  status: 'failed',
  progress: 40,
  error_message: FULL_ERROR,
  completed_at: '2026-12-18T09:00:30Z',
  run_s: 26,
}

function makeStore() {
  return configureStore({
    reducer: { auth: authReducer, [api.reducerPath]: api.reducer },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
  })
}

const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200,
  headers: { 'Content-Type': 'application/json' },
})

/** A fetch stub that answers each job read with the next job of the list (the last one repeats). */
function stubJobReads(...jobs: AdminAIJob[]) {
  let index = 0
  const fetchMock = vi.fn(() => {
    const job = jobs[Math.min(index, jobs.length - 1)]
    index += 1
    return Promise.resolve(json(job))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const jobReads = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.filter((call: unknown[]) => {
    const request = call[0]
    return request instanceof Request && request.method === 'GET' && new URL(request.url).pathname.endsWith('/admin/tours/jobs/job-1')
  }).length

/** The real `setTimeout`, kept before a test installs fake timers. */
const realSetTimeout = globalThis.setTimeout

/**
 * Move the fake clock and let the stubbed responses settle. A turn of the real clock lets the response body
 * parse. The store tells React about a change on a short timer (the Redux Toolkit auto-batch), so each turn
 * also moves the fake clock by 20 ms.
 */
async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  for (let turn = 0; turn < 5; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => realSetTimeout(resolve, 0))
      await vi.advanceTimersByTimeAsync(20)
    })
  }
}

function renderDialog(store: ReturnType<typeof makeStore>, jobId: string | null) {
  const ui = (id: string | null) => (
    <Provider store={store}>
      <MemoryRouter>
        <TourJobDetailDialog jobId={id} onOpenChange={() => undefined} />
      </MemoryRouter>
    </Provider>
  )
  const view = render(ui(jobId))
  return { ...view, show: (id: string | null) => view.rerender(ui(id)) }
}

describe('TourJobDetailDialog', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('reads the job again when it opens again within the cache time', async () => {
    const fetchMock = stubJobReads(processingJob, failedJob)
    const store = makeStore()
    const { show } = renderDialog(store, 'job-1')

    const first = await screen.findByRole('dialog')
    expect(await within(first).findByText('Processing')).toBeInTheDocument()
    expect(within(first).getByText('No error')).toBeInTheDocument()
    expect(jobReads(fetchMock)).toBe(1)

    // Close, then open the same job again. The cached result is still fresh, but the dialog's
    // refetchOnMountOrArgChange makes RTK Query read the job again.
    show(null)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    show('job-1')

    const second = await screen.findByRole('dialog')
    expect(await within(second).findByText(FULL_ERROR)).toBeInTheDocument()
    expect(within(second).getByText('Failed')).toBeInTheDocument()
    expect(within(second).queryByText('No error')).not.toBeInTheDocument()
    expect(jobReads(fetchMock)).toBe(2)
  })

  it('polls a processing job and stops when the job is final', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    const fetchMock = stubJobReads(processingJob, failedJob)
    const store = makeStore()
    renderDialog(store, 'job-1')

    await advance(0)
    expect(jobReads(fetchMock)).toBe(1)
    expect(within(screen.getByRole('dialog')).getByText('Processing')).toBeInTheDocument()

    await advance(TOUR_JOB_DETAIL_POLLING_MS)
    expect(jobReads(fetchMock)).toBe(2)
    expect(within(screen.getByRole('dialog')).getByText(FULL_ERROR)).toBeInTheDocument()

    // The job is failed (final), so no more reads.
    await advance(TOUR_JOB_DETAIL_POLLING_MS * 3)
    expect(jobReads(fetchMock)).toBe(2)
  })

  it('keeps the cached job after a failed poll, says that it can be out of date, and retries', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    const failure = () => new Response(JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Database is busy' } }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
    // Read 1 gives the job. The poll (read 2) and its 3 retries of a 5xx fail. Read 6 gives the failed job.
    let reads = 0
    const fetchMock = vi.fn(() => {
      reads += 1
      return Promise.resolve(reads === 1 ? json(processingJob) : reads <= 5 ? failure() : json(failedJob))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderDialog(makeStore(), 'job-1')

    await advance(0)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()

    await advance(TOUR_JOB_DETAIL_POLLING_MS)
    // The fifth read starts before its rejection reaches React. Wait for the alert
    // through the randomized retry backoff, bounded by the next poll.
    const alert = await within(dialog).findByRole('alert', undefined, {
      timeout: TOUR_JOB_DETAIL_POLLING_MS,
      interval: 250,
    })
    expect(jobReads(fetchMock)).toBe(5)
    expect(within(alert).getByRole('heading', { name: 'Could not refresh the job' })).toBeInTheDocument()
    expect(alert).toHaveTextContent('The details below can be out of date.')
    // The cached job stays.
    expect(within(dialog).getByText('Processing')).toBeInTheDocument()

    fireEvent.click(within(alert).getByRole('button', { name: 'Refresh job' }))
    expect(await within(dialog).findByText(FULL_ERROR)).toBeInTheDocument()
    expect(jobReads(fetchMock)).toBe(6)
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not poll a job that is already final', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    const fetchMock = stubJobReads(failedJob)
    renderDialog(makeStore(), 'job-1')

    await advance(0)
    expect(jobReads(fetchMock)).toBe(1)
    await advance(TOUR_JOB_DETAIL_POLLING_MS * 3)
    expect(jobReads(fetchMock)).toBe(1)
  })
})
