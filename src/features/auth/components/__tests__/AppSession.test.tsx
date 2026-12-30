import { act, render, renderHook, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthChangeEvent, Session } from '@supabase/auth-js'
import type { SelfUser } from '@/types'
import { clearCredentials, setCredentials } from '@/features/auth/slices/authSlice'
import { useOtpAccount } from '@/features/auth/hooks/useOtpAccount'
import { isLoginInProgress } from '@/lib/loginState'
import { store } from '@/store'
import App from '@/App'

const auth = vi.hoisted(() => ({
  listener: null as ((event: AuthChangeEvent, session: Session | null) => void) | null,
  fetchProfile: vi.fn(),
  getSession: vi.fn(),
  signOut: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: (listener: typeof auth.listener) => {
        auth.listener = listener
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      },
      getSession: auth.getSession,
      signOut: auth.signOut,
    },
  },
}))
vi.mock('@/lib/auth', () => ({ fetchUserProfileWithStatus: auth.fetchProfile }))
vi.mock('@/features/auth/pages/LoginPage', () => ({ default: () => 'Login' }))

const session = { user: { id: 'account-a' }, access_token: 'token-a' } as Session
const user: SelfUser = {
  id: 1,
  supabase_user_id: 'account-a',
  full_name: 'Staff A',
  email: 'staff@example.com',
  role: 'admin',
  is_active: true,
  is_verified: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

function mountApp() {
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/login']}>
        <App />
      </MemoryRouter>
    </Provider>,
  )
}

function emit(event: AuthChangeEvent, currentSession = session) {
  if (!auth.listener) throw new Error('Auth listener was not registered')
  auth.listener(event, currentSession)
}

describe('App session verification', () => {
  beforeEach(() => {
    auth.listener = null
    auth.fetchProfile.mockReset()
    auth.getSession.mockReset().mockResolvedValue({ data: { session }, error: null })
    auth.signOut.mockReset().mockResolvedValue({ error: null })
    isLoginInProgress.current = false
    localStorage.clear()
    store.dispatch(clearCredentials())
  })

  afterEach(() => {
    store.dispatch(clearCredentials())
    isLoginInProgress.current = false
  })

  it('applies a denial when SIGNED_IN repeats during a verified recheck', async () => {
    store.dispatch(setCredentials({ token: session.access_token, user }))
    let completeProfile: ((value: { user: null; status: number }) => void) | undefined
    auth.fetchProfile.mockImplementation(() => new Promise((resolve) => { completeProfile = resolve }))
    const view = mountApp()

    act(() => {
      emit('SIGNED_IN')
      emit('SIGNED_IN')
    })
    expect(auth.fetchProfile).toHaveBeenCalledTimes(1)

    await act(() => {
      completeProfile?.({ user: null, status: 403 })
      return Promise.resolve()
    })
    await waitFor(() => expect(store.getState().auth.profileStatus).toBe('none'))
    // Only here: a customer who opened the portal by mistake stays signed in on the phone.
    expect(auth.signOut.mock.calls).toEqual([[{ scope: 'local' }]])
    view.unmount()
  })

  it('shares a pending verification across focus and online retries', async () => {
    let completeProfile: ((value: { user: SelfUser; status: number }) => void) | undefined
    auth.fetchProfile.mockImplementation(() => new Promise((resolve) => { completeProfile = resolve }))
    const view = mountApp()

    await act(() => {
      emit('INITIAL_SESSION')
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('online'))
      return Promise.resolve()
    })
    expect(auth.fetchProfile).toHaveBeenCalledTimes(1)

    await act(() => {
      completeProfile?.({ user, status: 200 })
      return Promise.resolve()
    })
    await waitFor(() => expect(store.getState().auth.profileStatus).toBe('verified'))
    view.unmount()
  })

  it('uses a new token from SIGNED_IN while the same account is pending', async () => {
    const refreshedSession = { ...session, access_token: 'token-b' }
    let completeOldProfile: ((value: { user: null; status: number }) => void) | undefined
    auth.fetchProfile.mockImplementation((token: string) => token === session.access_token
      ? new Promise<{ user: null; status: number }>((resolve) => { completeOldProfile = resolve })
      : Promise.resolve({ user, status: 200 }))
    const view = mountApp()

    await act(() => {
      emit('INITIAL_SESSION')
      emit('SIGNED_IN', refreshedSession)
      return Promise.resolve()
    })
    expect(auth.fetchProfile).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(store.getState().auth.profileStatus).toBe('verified'))
    expect(store.getState().auth.token).toBe('token-b')

    await act(() => {
      completeOldProfile?.({ user: null, status: 403 })
      return Promise.resolve()
    })
    expect(store.getState().auth.profileStatus).toBe('verified')
    expect(auth.signOut).not.toHaveBeenCalled()
    view.unmount()
  })

  // A reload drops all memory without unmounting, so only what is stored can end the code session.
  it.each([['account-a', 1], ['account-b', 0]])('after a reload on the password step of %s signs out %i sessions', async (codeAccount, signOuts) => {
    auth.fetchProfile.mockResolvedValue({ user, status: 200 })
    renderHook(() => useOtpAccount()).result.current.current = codeAccount
    const view = mountApp()

    await act(async () => {
      emit('INITIAL_SESSION')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(auth.signOut).toHaveBeenCalledTimes(signOuts)
    expect(auth.fetchProfile).toHaveBeenCalledTimes(1 - signOuts)
    expect(store.getState().auth.profileStatus).toBe(signOuts ? 'none' : 'verified')
    expect(store.getState().auth.initialized).toBe(true)

    // The marker is used once: the next start with a full login is left alone.
    await act(async () => {
      emit('INITIAL_SESSION')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(auth.signOut).toHaveBeenCalledTimes(signOuts)
    expect(store.getState().auth.profileStatus).toBe('verified')
    view.unmount()
  })

  it('leaves the code session to another tab that is still on its password step', async () => {
    // jsdom has no Web Locks. This one is held until its callback settles, as in a browser.
    let last: Promise<unknown> = Promise.resolve()
    const request = (_name: string, callback: () => Promise<void>) => (last = last.then(callback))
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } })
    try {
      const otherTab = renderHook(() => useOtpAccount()).result.current
      otherTab.current = 'account-a'
      const view = mountApp()

      await act(async () => {
        emit('INITIAL_SESSION')
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(store.getState().auth.profileStatus).toBe('none')
      expect(auth.signOut).not.toHaveBeenCalled()

      // The password is saved: nothing is left to sign out.
      otherTab.current = null
      await last
      expect(auth.signOut).not.toHaveBeenCalled()
      view.unmount()
    } finally {
      Reflect.deleteProperty(navigator, 'locks')
    }
  })

  it('does not verify a code session on focus while its password step is open', async () => {
    auth.fetchProfile.mockResolvedValue({ user, status: 200 })
    const view = mountApp()

    await act(async () => {
      isLoginInProgress.current = true
      emit('SIGNED_IN')
      window.dispatchEvent(new Event('focus'))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(auth.fetchProfile).not.toHaveBeenCalled()
    expect(store.getState().auth.profileStatus).toBe('pending')
    view.unmount()
  })

  // Another tab entered the code. This tab gets its session through the shared storage, and the stored marker
  // may arrive only while the profile request already runs.
  it.each([
    ['nobody', 'before', 200], ['nobody', 'before', 403], ['nobody', 'during', 200], ['nobody', 'during', 403],
    ['account-b', 'before', 200], ['account-b', 'before', 403], ['account-b', 'during', 200], ['account-b', 'during', 403],
  ])('with %s signed in and the marker set %s the check (answer %i), stays closed until the other tab saved the password', async (signedIn, marker, status) => {
    const otherTab = renderHook(() => useOtpAccount()).result.current
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
    auth.fetchProfile.mockImplementation(async () => {
      otherTab.current = 'account-a'
      await settle()
      return { user: status === 200 ? user : null, status }
    })
    if (signedIn !== 'nobody') store.dispatch(setCredentials({ token: 'token-other', user: { ...user, supabase_user_id: signedIn } }))
    if (marker === 'before') otherTab.current = 'account-a'
    const view = mountApp()

    await act(async () => {
      emit('SIGNED_IN')
      await settle()
      await settle()
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('online'))
      emit('TOKEN_REFRESHED', { ...session, access_token: 'token-b' })
      await settle()
      await settle()
    })
    expect(store.getState().auth.profileStatus).toBe('pending')
    // A sign-out here would also end the password step of the other tab.
    expect(auth.signOut).not.toHaveBeenCalled()

    otherTab.current = null
    auth.fetchProfile.mockResolvedValue({ user, status: 200 })
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await settle()
      await settle()
    })
    expect(store.getState().auth.profileStatus).toBe('verified')
    view.unmount()
  })

  it('still rechecks an account that was already signed in here while another tab resets its password', async () => {
    store.dispatch(setCredentials({ token: session.access_token, user }))
    renderHook(() => useOtpAccount()).result.current.current = 'account-a'
    auth.fetchProfile.mockResolvedValue({ user: null, status: 403 })
    const view = mountApp()

    act(() => emit('SIGNED_IN'))
    await waitFor(() => expect(store.getState().auth.profileStatus).toBe('none'))
    view.unmount()
  })
})
