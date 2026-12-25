import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isLoginInProgress } from '@/lib/loginState'
import { store } from '@/store'
import { readOtpAccount } from '../../hooks/useOtpAccount'
import ForgotPasswordPage from '../ForgotPasswordPage'
import LoginPage from '../LoginPage'
import SignupPage from '../SignupPage'

const mocks = vi.hoisted(() => ({
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
  getSession: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  fetchProfile: vi.fn(),
  identifierStatus: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: { auth: mocks } }))
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  checkIdentifierStatus: mocks.identifierStatus,
  fetchUserProfileWithStatus: mocks.fetchProfile,
}))
vi.mock('@/components/auth/AuthBrandingPanel', () => ({ AuthBrandingPanel: () => null }))
vi.mock('@/components/reactbits/SplitText', () => ({ default: ({ text }: { text: string }) => text }))

vi.stubGlobal('ResizeObserver', class {
  observe() {}
  unobserve() {}
  disconnect() {}
})
// input-otp probes the page for password-manager badges.
document.elementFromPoint = () => null

const session = (id: string) => ({ access_token: 'token-a', user: { id } })

const mount = (page: React.ReactNode) => render(
  <Provider store={store}><MemoryRouter>{page}</MemoryRouter></Provider>,
)

const enterCode = async (button: RegExp) => {
  const input = await waitFor(() => {
    const element = document.querySelector('input[autocomplete="one-time-code"]')
    expect(element).not.toBeNull()
    return element as HTMLInputElement
  })
  fireEvent.change(input, { target: { value: '123456' } })
  fireEvent.click(screen.getByRole('button', { name: button }))
}

const reachRecoveryPassword = async () => {
  const view = mount(<ForgotPasswordPage />)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'priya@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: /send/i }))
  await enterCode(/verify/i)
  await screen.findByPlaceholderText('Enter new password')
  return view
}

const reachSignupPassword = async () => {
  const view = mount(<SignupPage />)
  fireEvent.change(screen.getByPlaceholderText('John Doe'), { target: { value: 'Priya Singh' } })
  fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'priya@example.com' } })
  fireEvent.change(screen.getByPlaceholderText('+91XXXXXXXXXX'), { target: { value: '+919876543210' } })
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByRole('button', { name: 'Send Verification Code' }))
  await enterCode(/verify/i)
  await waitFor(() => expect(document.querySelectorAll('input[type="password"]')).toHaveLength(2))
  return view
}

const reachLoginPassword = async () => {
  mocks.identifierStatus.mockResolvedValue({ exists: true, verified: true, has_password: false, channel: 'email', next_step: 'otp' })
  const view = mount(<LoginPage />)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'priya@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: /continue/i }))
  await enterCode(/verify/i)
  await waitFor(() => expect(document.querySelectorAll('input[type="password"]')).toHaveLength(2))
  return view
}

const submitPassword = () => {
  document.querySelectorAll('input[type="password"]').forEach((input) => {
    fireEvent.change(input, { target: { value: 'Password1' } })
  })
  fireEvent.submit(document.querySelector('form') as HTMLFormElement)
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
  mocks.signInWithOtp.mockResolvedValue({ error: null })
  mocks.verifyOtp.mockResolvedValue({ data: { session: session('account-a') }, error: null })
  mocks.getSession.mockResolvedValue({ data: { session: session('account-a') } })
  mocks.updateUser.mockResolvedValue({ error: null })
  mocks.identifierStatus.mockResolvedValue({ exists: true, verified: true, has_password: true, channel: 'email', next_step: 'password' })
  mocks.signOut.mockResolvedValue({ error: null })
  isLoginInProgress.current = false
  localStorage.clear()
})

describe.each([
  ['forgot password', reachRecoveryPassword],
  ['signup', reachSignupPassword],
  ['login', reachLoginPassword],
])('leaving %s before the new password is set', (_name, reachPassword) => {
  it('signs out the code session', async () => {
    const view = await reachPassword()
    view.unmount()
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' }))
    expect(isLoginInProgress.current).toBe(false)
    await waitFor(() => expect(readOtpAccount()).toBeNull())
  })

  it('remembers the account for the next start until its session has ended', async () => {
    const view = await reachPassword()
    expect(readOtpAccount()).toBe('account-a')
    mocks.signOut.mockResolvedValue({ error: new Error('offline') })
    vi.spyOn(console, 'error').mockImplementationOnce(() => undefined)
    view.unmount()
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalled())
    await flush()
    expect(readOtpAccount()).toBe('account-a')
  })

  it('keeps the session of another account that signed in meanwhile', async () => {
    const view = await reachPassword()
    mocks.getSession.mockResolvedValue({ data: { session: session('account-b') } })
    view.unmount()
    await flush()
    expect(mocks.signOut).not.toHaveBeenCalled()
  })

  it('does not change the password of another account that signed in meanwhile', async () => {
    await reachPassword()
    mocks.getSession.mockResolvedValue({ data: { session: session('account-b') } })
    submitPassword()
    await waitFor(() => expect(mocks.getSession.mock.calls.length + mocks.updateUser.mock.calls.length).toBeGreaterThan(0))
    await flush()
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })
})

it('keeps the session of a finished signup', async () => {
  mocks.fetchProfile.mockResolvedValue({ status: 200, user: { id: 1, supabase_user_id: 'account-a', role: 'agent', is_active: true } })
  const view = await reachSignupPassword()
  submitPassword()
  await waitFor(() => expect(store.getState().auth.profileStatus).toBe('verified'))
  expect(readOtpAccount()).toBeNull()
  view.unmount()
  await flush()
  expect(mocks.signOut).not.toHaveBeenCalled()
})

it.each([
  ['login', reachLoginPassword, [/my account/i]],
  ['signup', reachSignupPassword, [/back/i, /back/i]],
])('giving up the code of %s with the page buttons ends that session on this device only', async (_name, reachPassword, buttons) => {
  await reachPassword()
  for (const name of buttons) fireEvent.click(screen.getByRole('button', { name }))
  await waitFor(() => expect(readOtpAccount()).toBeNull())
  expect(mocks.signOut.mock.calls).toEqual([[{ scope: 'local' }]])
  expect(isLoginInProgress.current).toBe(false)
})

it('does not let the first code log in after a wrong second code', async () => {
  await reachSignupPassword()
  fireEvent.click(screen.getByRole('button', { name: /back/i }))
  mocks.verifyOtp.mockResolvedValue({ data: { session: null }, error: new Error('Invalid code') })
  await enterCode(/verify/i)
  await screen.findByText('Invalid code')
  // App.tsx verifies any live session as soon as this flag is down.
  expect(isLoginInProgress.current).toBe(true)
})
