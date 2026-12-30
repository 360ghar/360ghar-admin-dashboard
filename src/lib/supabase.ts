import { AuthClient, type GoTrueClient } from '@supabase/auth-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabasePublishableKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
const isTestMode =
  (import.meta.env.MODE as string | undefined) === 'test' ||
  (import.meta.env.VITEST as string | undefined) === 'true'

if (!isTestMode && (!supabaseUrl || !supabasePublishableKey)) {
  throw new Error(
    'Missing Supabase configuration. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.'
  )
}

/**
 * Sign-in only. `createClient` of `@supabase/supabase-js` also brings the database, storage, functions and
 * realtime clients, which the portal never uses. The address, key and storage key are the ones it gives.
 */
export const supabase: { auth: GoTrueClient } | null =
  supabaseUrl && supabasePublishableKey
    ? {
        auth: new AuthClient({
          url: new URL('auth/v1', supabaseUrl.trim().replace(/\/*$/, '/')).href,
          headers: { Authorization: `Bearer ${supabasePublishableKey}`, apikey: supabasePublishableKey },
          storageKey: `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`,
          flowType: 'pkce',
          detectSessionInUrl: false,
          persistSession: true,
          autoRefreshToken: true,
        }),
      }
    : null
