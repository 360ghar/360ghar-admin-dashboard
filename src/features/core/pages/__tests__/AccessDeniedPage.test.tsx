import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { clearCredentials, setCredentials } from '@/features/auth/slices/authSlice'
import { store } from '@/store'
import type { SelfUser } from '@/types'
import AccessDeniedPage from '../AccessDeniedPage'

vi.mock('@/components/reactbits/GlitchText', () => ({ default: ({ children }: { children: string }) => children }))

const open = (role?: string) => {
  store.dispatch(role
    ? setCredentials({ token: 'token', user: { id: 1, supabase_user_id: 'account-a', role, is_active: true } as SelfUser })
    : clearCredentials())
  render(<Provider store={store}><MemoryRouter initialEntries={['/access-denied']}><AccessDeniedPage /></MemoryRouter></Provider>)
}

it.each([
  ['admin', 'Access Denied'],
  ['agent', 'Access Denied'],
  ['user', 'Staff Access Only'],
  [undefined, 'Sign In Required'],
])('tells a visitor with role %s who opens the address directly: %s', (role, title) => {
  open(role)
  expect(screen.getByText(title)).toBeInTheDocument()
})
