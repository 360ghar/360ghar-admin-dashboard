import * as fc from 'fast-check'
import { configureStore } from '@reduxjs/toolkit'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import authReducer from '@/features/auth/slices/authSlice'
import { blogsApi } from '@/features/blog/api/blogsApi'
import { coreApi } from '@/features/core/api/coreApi'
import { uploadApi } from '@/features/core/api/uploadApi'
import { pmApi } from '@/features/pm/api/pmApi'
import { usersApi } from '@/features/users/api/usersApi'
import { api } from '@/store/api'

vi.mock('@/lib/supabase', () => ({ supabase: null }))

const makeStore = () => configureStore({
  reducer: { auth: authReducer, [api.reducerPath]: api.reducer },
  middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
})
type Store = ReturnType<typeof makeStore>

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
let answerAfterMs = Infinity
const fetchMock = vi.fn((request: Request) => {
  if (request.method === 'GET') return Promise.resolve(json({ items: [], next_cursor: null, has_more: false, limit: 20, total: null }))
  return new Promise<Response>((resolve, reject) => {
    if (answerAfterMs < Infinity) setTimeout(() => resolve(json({})), answerAfterMs)
    request.signal.addEventListener('abort', () => reject(request.signal.reason as Error))
  })
})

beforeEach(() => {
  vi.useFakeTimers()
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** The longest time the backend allows itself: 45 s for the topics, then 120 s of text and 60 s of images per post. */
const serverMaxMs = (posts: number) => (45 + posts * 180) * 1000
const PROXY_MAX_MS = 15 * 60_000

const requests: [string, number, (store: Store) => { unwrap: () => Promise<unknown> }][] = [
  ['one post', serverMaxMs(1) - 45_000, (store) => store.dispatch(blogsApi.endpoints.generateBlogFromTopic.initiate({ topic: 'Rent' }))],
  ['an upload', 4 * 60_000, (store) => store.dispatch(uploadApi.endpoints.uploadFile.initiate(new FormData()))],
  ['a document upload', 4 * 60_000, (store) => store.dispatch(pmApi.endpoints.uploadPmDocument.initiate(new FormData()))],
  ['a bug report with files', 4 * 60_000, (store) => store.dispatch(coreApi.endpoints.createBugReportWithMedia.initiate(new FormData()))],
  ['an avatar', 4 * 60_000, (store) => store.dispatch(usersApi.endpoints.uploadAvatar.initiate(new FormData()))],
]

describe('requests that take longer than 15 seconds', () => {
  it.each(requests)('waits for the server: %s', async (_name, serverMs, send) => {
    answerAfterMs = serverMs
    const result = send(makeStore()).unwrap()
    result.catch(() => undefined)
    await vi.advanceTimersByTimeAsync(serverMs)
    await expect(result).resolves.toEqual({})
  })

  it('waits long enough for any number of posts, up to the 15 minutes a request can last', async () => {
    await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 20 }), async (count) => {
      answerAfterMs = Math.min(serverMaxMs(count), PROXY_MAX_MS - 1)
      const result = makeStore().dispatch(blogsApi.endpoints.generateBulkBlogs.initiate({ count })).unwrap()
      result.catch(() => undefined)
      await vi.advanceTimersByTimeAsync(answerAfterMs)
      await expect(result).resolves.toEqual({})
    }))
  })

  it('sends a generation once and loads the list again when no answer comes', async () => {
    answerAfterMs = Infinity
    const store = makeStore()
    const list = store.dispatch(blogsApi.endpoints.getBlogPosts.initiate())
    await vi.advanceTimersByTimeAsync(0)
    const result = store.dispatch(blogsApi.endpoints.generateBulkBlogs.initiate({ count: 20 })).unwrap()
    const failure = expect(result).rejects.toMatchObject({ status: 'TIMEOUT_ERROR' })
    await vi.advanceTimersByTimeAsync(PROXY_MAX_MS)
    await failure
    await vi.advanceTimersByTimeAsync(100)
    expect(fetchMock.mock.calls.map(([request]) => request.method)).toEqual(['GET', 'POST', 'GET'])
    list.unsubscribe()
  })
})
