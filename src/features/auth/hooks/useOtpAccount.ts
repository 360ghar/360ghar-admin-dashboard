import { useEffect, useState } from 'react'
import { requireSupabase } from '@/lib/auth'
import { isLoginInProgress } from '@/lib/loginState'
import { readVersionedJSON, removeStored, writeVersionedJSON } from '@/lib/storage'
import { supabase } from '@/lib/supabase'

const OTP_ACCOUNT_KEY = '360ghar:v1:otp-account'
const isAccountId = (value: unknown): value is string => typeof value === 'string' && value !== ''

/** The account whose code session was still waiting for a new password when the app was last open. */
export const readOtpAccount = () => readVersionedJSON(OTP_ACCOUNT_KEY, 1, isAccountId)

/** One tab at a time: a tab holds this lock during its password step, and the browser frees it when the tab reloads or closes. */
const withOtpLock = async (task: () => Promise<void>): Promise<void> => {
  if ('locks' in navigator) await navigator.locks.request(OTP_ACCOUNT_KEY, task)
  else await task()
}

/** Sign out a code session that never got its new password. The stored marker stays if that fails, so the next start tries again. */
async function endOtpSession(accountId: string): Promise<void> {
  if (!supabase) return
  try {
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    // Sign out only the OTP session. A different account may have replaced it meanwhile.
    if (data.session?.user.id === accountId) {
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' })
      if (signOutError) throw signOutError
    }
    if (readOtpAccount() === accountId) removeStored(OTP_ACCOUNT_KEY)
  } catch (error) {
    console.error('[auth] could not sign out the abandoned code session', error)
  }
}

/** For the start of the app: end a code session that was left behind, but wait while another tab is on its password step. */
export const endLeftOtpSession = (accountId: string) => withOtpLock(async () => {
  if (readOtpAccount() === accountId) await endOtpSession(accountId)
})

/**
 * Holds the account whose one-time-code session still waits for a new password.
 * Set it when the code is accepted; set it back to null when the flow ends. If the page
 * unmounts first, that session is signed out, so a code alone never becomes a login.
 * A reload does not unmount, so the account is also stored and App ends the session at the next start.
 */
export function useOtpAccount() {
  const [account] = useState(() => {
    let current: string | null = null
    let unlock: (() => void) | null = null
    const lock = () => {
      if (unlock) return
      const flowEnded = new Promise<void>((resolve) => { unlock = resolve })
      void withOtpLock(() => flowEnded)
    }
    return {
      get current() { return current },
      set current(accountId: string | null) {
        current = accountId
        if (accountId) {
          writeVersionedJSON(OTP_ACCOUNT_KEY, 1, accountId)
          lock()
        } else {
          removeStored(OTP_ACCOUNT_KEY)
          unlock?.()
          unlock = null
        }
      },
      /** Give up the code session. The stored marker stays until its sign-out succeeded. */
      abandon() {
        // The lock goes with the old session, so a new code meanwhile takes its own.
        if (current) void endOtpSession(current).finally(unlock)
        current = null
        unlock = null
      },
    }
  })

  useEffect(() => {
    return () => {
      // Never leave the global race flag stuck true for the rest of the SPA session.
      isLoginInProgress.current = false
      account.abandon()
    }
  }, [account])

  return account
}

/** Set the password of the account that entered the code. The session may belong to another account by now. */
export async function updateOtpAccountPassword(accountId: string | null, password: string): Promise<void> {
  const { auth } = requireSupabase()
  const { data } = await auth.getSession()
  if (!accountId || data.session?.user.id !== accountId) {
    throw new Error('Your session expired. Please sign in again.')
  }
  const { error } = await auth.updateUser({ password })
  if (error) throw error
}
