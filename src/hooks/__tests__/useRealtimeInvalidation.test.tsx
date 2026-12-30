import { configureStore } from '@reduxjs/toolkit'
import { renderHook } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import authReducer from '@/features/auth/slices/authSlice'
import { bookingsApi } from '@/features/bookings/api/bookingsApi'
import { visitsApi } from '@/features/visits/api/visitsApi'
import { api } from '@/store/api'
import { useRealtimeInvalidation } from '../useRealtimeInvalidation'

vi.mock('@/lib/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/config')>()),
  REALTIME_URL: 'http://realtime.test/events',
}))

afterEach(() => vi.unstubAllGlobals())

const open = { list: '/bookings/all', first: '/bookings/5', second: '/bookings/6', visit: '/visits/5' }
const bookings = ['list', 'first', 'second']

it.each([
  [{ tags: ['Booking'] }, bookings],
  [{ tag: 'Booking' }, bookings],
  [{ tags: [{ type: 'Booking' }] }, bookings],
  [{ tags: [{ type: 'Booking', id: null }] }, bookings],
  [{ tags: ['Booking', 'Visit'] }, [...bookings, 'visit']],
  [{ tags: [{ type: 'Booking', id: 5 }] }, ['first']],
  [{ tags: [{ type: 'Booking', id: 'LIST' }] }, ['list']],
  [{ tags: ['Unknown'] }, []],
  [{}, []],
])('after the message %j fetches again: %j', async (message, refreshed) => {
  const fetched: string[] = []
  vi.stubGlobal('fetch', vi.fn((request: Request) => {
    const { pathname } = new URL(request.url)
    fetched.push(pathname)
    const body = pathname.endsWith('/all') ? { items: [], has_more: false, next_cursor: null } : { id: 5 }
    return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
  }))
  let deliver = (_event: { data: string }) => {}
  vi.stubGlobal('EventSource', class {
    set onmessage(handler: typeof deliver) { deliver = handler }
    close() {}
  })
  const store = configureStore({
    reducer: { auth: authReducer, [api.reducerPath]: api.reducer },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
  })
  const view = renderHook(() => useRealtimeInvalidation(), {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
  })
  await Promise.all([
    store.dispatch(bookingsApi.endpoints.getAllBookings.initiate({ limit: 20 })),
    store.dispatch(bookingsApi.endpoints.getBooking.initiate(5)),
    store.dispatch(bookingsApi.endpoints.getBooking.initiate(6)),
    store.dispatch(visitsApi.endpoints.getVisit.initiate(5)),
  ])
  fetched.length = 0

  deliver({ data: JSON.stringify(message) })
  await new Promise((resolve) => setTimeout(resolve, 20))

  const names = Object.entries(open).filter(([, path]) => fetched.some((url) => url.endsWith(path))).map(([name]) => name)
  expect(names).toEqual(refreshed)
  view.unmount()
  store.dispatch(api.util.resetApiState())
})
