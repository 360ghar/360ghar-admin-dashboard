import { configureStore } from '@reduxjs/toolkit'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { api } from '@/store/api'
import authReducer from '@/features/auth/slices/authSlice'

vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'admin', user: { id: 1 } }) }))
vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => true }))
// The chart library never arrives.
vi.mock('@/features/core/components/dashboard/DashboardCharts', () => new Promise(() => undefined))

it('opens while the charts are still on their way', async () => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => undefined)))
  const { default: DashboardPage } = await import('../DashboardPage')
  const store = configureStore({
    reducer: { auth: authReducer, [api.reducerPath]: api.reducer },
    middleware: (gdm) => gdm().concat(api.middleware),
  })
  render(<Provider store={store}><MemoryRouter><DashboardPage /></MemoryRouter></Provider>)

  expect(await screen.findByText('Properties Listed')).toBeInTheDocument()
  vi.unstubAllGlobals()
})
