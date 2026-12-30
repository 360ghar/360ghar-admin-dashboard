import { configureStore } from '@reduxjs/toolkit'
import { render, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '@/store/api'
import authReducer from '@/features/auth/slices/authSlice'
import PropertiesPage from '@/features/properties/pages/PropertiesPage'
import UsersPage from '@/features/users/pages/UsersPage'

vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'admin', user: { id: 1, supabase_user_id: 'a' } }) }))

let asked: string[] = []

beforeEach(() => {
  asked = []
  // No answer ever comes, so only the requests that wait for nothing are seen.
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    asked.push(url.pathname.replace('/api/v1', '') + url.search)
    return new Promise<Response>(() => undefined)
  }))
})
afterEach(() => vi.unstubAllGlobals())

function open(path: string, address: string, page: ReactElement) {
  const store = configureStore({
    reducer: { auth: authReducer, [api.reducerPath]: api.reducer },
    middleware: (gdm) => gdm().concat(api.middleware),
  })
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[address]}><Routes><Route path={path} element={page} /></Routes></MemoryRouter>
    </Provider>,
  )
}

it('asks for no portal totals on the page of one user', async () => {
  open('/users/:id', '/users/42', <UsersPage mode="detail" />)
  await waitFor(() => expect(asked).toContain('/users/42'))
  expect(asked.sort()).toEqual(['/notifications/users/42', '/users/42'])
})

it('asks for the 360 panel and the permissions beside the property, not after it', async () => {
  open('/properties/:id/view', '/properties/5/view', <PropertiesPage mode="view" />)
  await waitFor(() => expect(asked.length).toBeGreaterThan(2))
  expect(asked.sort()).toEqual(['/operations/access', '/operations/property?target=5', '/properties/5'])
})
