import { useEffect, useState } from 'react'
import { requireSupabase } from '@/lib/auth'
import { isLoginInProgress } from '@/lib/loginState'
import { readVersionedJSON, removeStored, writeVersionedJSON } from '@/lib/storage'
import { supabase } from '@/lib/supabase'

const OTP_ACCOUNT_KEY = '360ghar:v1:otp-account'
const isAccountId = (value: unknown): value is string => typeof value === 'string' && value !== ''

/** The account whose code session was still waiting for a new password when the app was last open. */
export const readOtpAccount = () => readVersionedJSON(OTP_ACCOUNT_KEY, 1, isAccountId)

/** Sign out a code session that never got its new password. The stored marker stays if that fails, so the next start tries again. */
export async function endOtpSession(accountId: string): Promise<void> {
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

/**
 * Holds the account whose one-time-code session still waits for a new password.
 * Set it when the code is accepted; set it back to null when the flow ends. If the page
 * unmounts first, that session is signed out, so a code alone never becomes a login.
 * A reload does not unmount, so the account is also stored and App ends the session at the next start.
 */
export function useOtpAccount() {
  const [account] = useState(() => {
    let current: string | null = null
    return {
      get current() { return current },
      set current(accountId: string | null) {
        current = accountId
        if (accountId) writeVersionedJSON(OTP_ACCOUNT_KEY, 1, accountId)
        else removeStored(OTP_ACCOUNT_KEY)
      },
      /** Give up the code session. The stored marker stays until its sign-out succeeded. */
      abandon() {
        if (current) void endOtpSession(current)
        current = null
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
