import { configureStore } from '@reduxjs/toolkit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import authReducer from '@/features/auth/slices/authSlice'
import { api } from '@/store/api'
import { toursAdminApi } from '../api/toursAdminApi'

function makeStore() {
  return configureStore({
    reducer: { auth: authReducer, [api.reducerPath]: api.reducer },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
  })
}

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { 'Content-Type': 'application/json' },
})

const page = (items: unknown[], next_cursor: string | null = null) => ({
  items, next_cursor, has_more: next_cursor !== null, limit: 20, total: null,
})

/** Method, path, query and parsed JSON body of the n-th request. */
async function sent(fetchMock: ReturnType<typeof vi.fn>, index = 0) {
  const request = fetchMock.mock.calls[index][0] as Request
  const url = new URL(request.url)
  const text = await request.clone().text()
  return {
    method: request.method,
    path: url.pathname.replace('/api/v1', ''),
    query: Object.fromEntries(url.searchParams.entries()),
    body: text ? (JSON.parse(text) as unknown) : undefined,
  }
}

const requestCount = (fetchMock: ReturnType<typeof vi.fn>, method: string, path: string) =>
  fetchMock.mock.calls.filter((call: unknown[]) => {
    const request = call[0]
    return request instanceof Request && request.method === method && new URL(request.url).pathname.endsWith(path)
  }).length

const job = {
  id: 'job-1', job_type: 'pano_stitch_v3', status: 'failed', queue: 'gpu', user_id: 5, progress: 0,
  attempts: 2, max_attempts: 2, cost_credits: 10, created_at: '2026-12-18T10:00:00Z',
}
const credits = {
  user_id: 5, tier: 'agent', monthly_grant: 100, period: '2026-12', balance: 80, used: 30, refunded: 10,
  adjusted: 0, resets_at: '2027-01-01T00:00:00Z', costs: { pano_stitch_v3: 10 }, granted_by: null,
}
const moderationItem = {
  tour_id: 't-1', title: 'Flat 4B', user_id: 5, status: 'published', visibility: 'public',
  moderation_status: 'flagged', updated_at: '2026-12-18T10:00:00Z',
}

describe('tours admin API request shapes', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists jobs with every filter, the cursor and the page size', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json(page([job]))))
    vi.stubGlobal('fetch', fetchMock)
    const request = makeStore().dispatch(toursAdminApi.endpoints.listTourJobs.initiate({
      status: 'failed', job_type: 'pano_stitch_v3', queue: 'gpu', user_id: 5, tour_id: 't-1',
      cursor: 'c1', limit: 50, include_total: false,
    }))
    const result = await request
    expect(result.data?.items[0].id).toBe('job-1')
    expect(await sent(fetchMock)).toEqual({
      method: 'GET',
      path: '/admin/tours/jobs',
      query: {
        status: 'failed', job_type: 'pano_stitch_v3', queue: 'gpu', user_id: '5', tour_id: 't-1',
        cursor: 'c1', limit: '50', include_total: 'false',
      },
      body: undefined,
    })
    request.unsubscribe()
  })

  it('does not send empty, null or undefined job filters, and sends limit 20 by default', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json(page([]))))
    vi.stubGlobal('fetch', fetchMock)
    const request = makeStore().dispatch(toursAdminApi.endpoints.listTourJobs.initiate({
      status: undefined, job_type: null, queue: null, user_id: undefined, tour_id: '', cursor: null,
    }))
    await request
    expect((await sent(fetchMock)).query).toEqual({ limit: '20' })
    request.unsubscribe()
  })

  it('reads one job by its encoded id', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json(job)))
    vi.stubGlobal('fetch', fetchMock)
    const request = makeStore().dispatch(toursAdminApi.endpoints.getTourJob.initiate('a/b c'))
    await request
    expect(await sent(fetchMock)).toEqual({ method: 'GET', path: '/admin/tours/jobs/a%2Fb%20c', query: {}, body: undefined })
    request.unsubscribe()
  })

  it('reads the credits of a user from the entitlements path', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json(credits)))
    vi.stubGlobal('fetch', fetchMock)
    const request = makeStore().dispatch(toursAdminApi.endpoints.getTourCredits.initiate(5))
    const result = await request
    expect(result.data?.balance).toBe(80)
    expect(await sent(fetchMock)).toEqual({ method: 'GET', path: '/admin/tours/entitlements/5', query: {}, body: undefined })
    request.unsubscribe()
  })

  it('sets the tier and grant with PUT, and sends a null grant for the tier default', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json({ user_id: 5, tier: 'builder', monthly_grant: null, granted_by: 1 })))
    vi.stubGlobal('fetch', fetchMock)
    const result = await makeStore().dispatch(toursAdminApi.endpoints.setTourEntitlement.initiate({
      userId: 5, body: { tier: 'builder', monthly_grant: null },
    })).unwrap()
    expect(result.tier).toBe('builder')
    expect(await sent(fetchMock)).toEqual({
      method: 'PUT', path: '/admin/tours/entitlements/5', query: {}, body: { tier: 'builder', monthly_grant: null },
    })
  })

  it('adjusts credits with POST and a delta and note body', async () => {
    const entry = { id: 9, user_id: 5, delta: -20, reason: 'adjust', period: '2026-12', note: 'Bad stitch', created_by: 1, created_at: '2026-12-18T10:00:00Z' }
    const fetchMock = vi.fn(() => Promise.resolve(json(entry, 201)))
    vi.stubGlobal('fetch', fetchMock)
    const result = await makeStore().dispatch(toursAdminApi.endpoints.adjustTourCredits.initiate({
      userId: 5, body: { delta: -20, note: 'Bad stitch' },
    })).unwrap()
    expect(result.reason).toBe('adjust')
    expect(await sent(fetchMock)).toEqual({
      method: 'POST', path: '/admin/tours/credits/5/adjust', query: {}, body: { delta: -20, note: 'Bad stitch' },
    })
  })

  it('lists flagged tours when no moderation status is given', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json(page([moderationItem]))))
    vi.stubGlobal('fetch', fetchMock)
    const request = makeStore().dispatch(toursAdminApi.endpoints.listTourModeration.initiate({ cursor: '' }))
    await request
    expect(await sent(fetchMock)).toEqual({
      method: 'GET', path: '/admin/tours/moderation', query: { status: 'flagged', limit: '20' }, body: undefined,
    })
    request.unsubscribe()
  })

  it('lists another moderation status with the cursor and the page size', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json(page([]))))
    vi.stubGlobal('fetch', fetchMock)
    const request = makeStore().dispatch(toursAdminApi.endpoints.listTourModeration.initiate({
      status: 'rejected', cursor: 'c2', limit: 10, include_total: true,
    }))
    await request
    expect((await sent(fetchMock)).query).toEqual({ status: 'rejected', cursor: 'c2', limit: '10', include_total: 'true' })
    request.unsubscribe()
  })

  it('moderates a tour with POST to its encoded id', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json({ ...moderationItem, moderation_status: 'rejected' })))
    vi.stubGlobal('fetch', fetchMock)
    await makeStore().dispatch(toursAdminApi.endpoints.moderateTour.initiate({
      tourId: 'tour 1/x', body: { action: 'reject', note: 'Spam images' },
    })).unwrap()
    expect(await sent(fetchMock)).toEqual({
      method: 'POST', path: '/admin/tours/tour%201%2Fx/moderation', query: {}, body: { action: 'reject', note: 'Spam images' },
    })
  })
})

describe('tours admin API errors', () => {
  afterEach(() => vi.unstubAllGlobals())

  const forbidden = () => json({ error: { code: 'ADMIN_REQUIRED', message: 'Admin role required' } }, 403)

  it('reports 403 ADMIN_REQUIRED on a list as an error, once, with no data', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(forbidden()))
    vi.stubGlobal('fetch', fetchMock)
    const request = makeStore().dispatch(toursAdminApi.endpoints.listTourJobs.initiate({}))
    const result = await request
    expect(result.error).toMatchObject({ status: 403, data: { error: { code: 'ADMIN_REQUIRED' } } })
    expect(result.data).toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    request.unsubscribe()
  })

  it('rejects a mutation with 403 ADMIN_REQUIRED', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(forbidden()))
    vi.stubGlobal('fetch', fetchMock)
    await expect(makeStore().dispatch(toursAdminApi.endpoints.adjustTourCredits.initiate({
      userId: 5, body: { delta: 5, note: 'Bonus' },
    })).unwrap()).rejects.toMatchObject({ status: 403, data: { error: { code: 'ADMIN_REQUIRED' } } })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('tours admin API cache invalidation', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('fetches the credits of the user again after an adjustment and after a new entitlement, but not of another user', async () => {
    const fetchMock = vi.fn((request: Request) => Promise.resolve(request.method === 'GET'
      ? json(credits)
      : json({ id: 1, user_id: 5, delta: 5, reason: 'adjust', period: '2026-12', created_at: '2026-12-18T10:00:00Z' })))
    vi.stubGlobal('fetch', fetchMock)
    const store = makeStore()
    const userFive = store.dispatch(toursAdminApi.endpoints.getTourCredits.initiate(5))
    const userSix = store.dispatch(toursAdminApi.endpoints.getTourCredits.initiate(6))
    await Promise.all([userFive, userSix])

    await store.dispatch(toursAdminApi.endpoints.adjustTourCredits.initiate({ userId: 5, body: { delta: 5, note: 'Bonus' } })).unwrap()
    await vi.waitFor(() => expect(requestCount(fetchMock, 'GET', '/admin/tours/entitlements/5')).toBe(2))

    await store.dispatch(toursAdminApi.endpoints.setTourEntitlement.initiate({ userId: 5, body: { tier: 'team', monthly_grant: 500 } })).unwrap()
    await vi.waitFor(() => expect(requestCount(fetchMock, 'GET', '/admin/tours/entitlements/5')).toBe(3))

    expect(requestCount(fetchMock, 'GET', '/admin/tours/entitlements/6')).toBe(1)
    userFive.unsubscribe()
    userSix.unsubscribe()
  })

  it('fetches the moderation queue again after a moderation action', async () => {
    const fetchMock = vi.fn((request: Request) => Promise.resolve(request.method === 'GET'
      ? json(page([moderationItem]))
      : json({ ...moderationItem, moderation_status: 'approved' })))
    vi.stubGlobal('fetch', fetchMock)
    const store = makeStore()
    const queue = store.dispatch(toursAdminApi.endpoints.listTourModeration.initiate({}))
    await queue

    await store.dispatch(toursAdminApi.endpoints.moderateTour.initiate({ tourId: 't-1', body: { action: 'approve' } })).unwrap()
    await vi.waitFor(() => expect(requestCount(fetchMock, 'GET', '/admin/tours/moderation')).toBe(2))

    // A tour that is not on the loaded page also refreshes the list (the LIST tag).
    await store.dispatch(toursAdminApi.endpoints.moderateTour.initiate({ tourId: 't-9', body: { action: 'reject', note: 'Spam' } })).unwrap()
    await vi.waitFor(() => expect(requestCount(fetchMock, 'GET', '/admin/tours/moderation')).toBe(3))
    queue.unsubscribe()
  })
})
