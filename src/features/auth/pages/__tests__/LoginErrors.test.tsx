import { render, screen } from '@testing-library/react'
import * as fc from 'fast-check'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loginErrorFromCode } from '@/lib/authErrors'
import { store } from '@/store'
import AuthCallbackPage from '../AuthCallbackPage'
import LoginPage from '../LoginPage'

const mocks = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  signOut: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: { auth: mocks } }))
vi.mock('@/components/auth/AuthBrandingPanel', () => ({ AuthBrandingPanel: () => null }))
vi.mock('@/components/reactbits/SplitText', () => ({ default: ({ text }: { text: string }) => text }))

const spoof = 'Your account is locked. Call 1800-000-000 now.'

const open = (address: string) => render(
  <Provider store={store}>
    <MemoryRouter initialEntries={[address]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
      </Routes>
    </MemoryRouter>
  </Provider>,
)

describe('sign-in errors that arrive in the address', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.signOut.mockResolvedValue({ error: null })
  })

  it('explains a known code', async () => {
    open('/login?error=session-timeout')
    expect(await screen.findByText(/could not restore your session in time/)).toBeInTheDocument()
  })

  it.each([
    `/login?error=${encodeURIComponent(spoof)}`,
    `/auth/callback?error=server_error&error_description=${encodeURIComponent(spoof)}`,
    `/auth/callback?error=${encodeURIComponent(spoof)}`,
  ])('never shows the text of %s', async (address) => {
    open(address)
    expect(await screen.findByText('Sign-in could not be completed. Please try again.')).toBeInTheDocument()
    expect(screen.queryByText(spoof)).not.toBeInTheDocument()
  })

  it('says that Google sign-in was cancelled or refused', async () => {
    open('/auth/callback?error=access_denied&error_description=The+user+denied+access')
    expect(await screen.findByText('Google sign-in was cancelled or refused. Please try again.')).toBeInTheDocument()
  })

  it('still shows why this app refused the account', async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({
      data: { session: { access_token: 'token-a', user: { id: 'a', email: 'priya@example.com' } } },
      error: null,
    })
    open('/auth/callback?code=abc')
    expect(await screen.findByText('This Google account is not authorized for the admin portal.')).toBeInTheDocument()
  })

  it('answers every other code with the same sentence', async () => {
    const known = ['session-timeout', 'access_denied']
    const code = fc.oneof(fc.string(), fc.constantFrom('__proto__', 'constructor', 'toString', spoof))
    await fc.assert(fc.property(code.filter((value) => !known.includes(value)), (value) => {
      expect(loginErrorFromCode(value)).toBe('Sign-in could not be completed. Please try again.')
    }))
  })
})
