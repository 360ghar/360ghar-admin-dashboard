import { useEffect, useRef } from 'react'
import { requireSupabase } from '@/lib/auth'
import { isLoginInProgress } from '@/lib/loginState'
import { supabase } from '@/lib/supabase'

/**
 * Holds the account whose one-time-code session still waits for a new password.
 * Set it when the code is accepted; set it back to null when the flow ends. If the page
 * unmounts first, that session is signed out, so a code alone never becomes a login.
 */
export function useOtpAccount() {
  const accountId = useRef<string | null>(null)

  useEffect(() => {
    return () => {
      // Never leave the global race flag stuck true for the rest of the SPA session.
      isLoginInProgress.current = false
      const abandoned = accountId.current
      accountId.current = null
      if (!abandoned || !supabase) return
      const { auth } = supabase
      // Sign out only the OTP session. A different account may have replaced it meanwhile.
      void auth.getSession()
        .then(({ data }) => data.session?.user.id === abandoned ? auth.signOut({ scope: 'local' }) : undefined)
        .catch((error: unknown) => console.error('[auth] could not sign out the abandoned code session', error))
    }
  }, [])

  return accountId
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
