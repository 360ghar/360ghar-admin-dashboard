import * as fc from 'fast-check'
import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { mapSupabaseAuthError } from '@/lib/authErrors'

describe('mapSupabaseAuthError', () => {
  it('names the connection when the sign-in service cannot be reached, in every browser', () => {
    for (const text of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'fetch failed']) {
      for (const where of ['login', 'otp', 'forgot_password'] as const) {
        expect(mapSupabaseAuthError(new AuthRetryableFetchError(text, 0), where)).toBe('Network error. Check your connection and try again.')
      }
    }
  })

  it('reads a wrong password the same with and without an error code', () => {
    const plain = mapSupabaseAuthError(new AuthApiError('Invalid login credentials', 400, undefined))
    expect(plain).toBe(mapSupabaseAuthError(new AuthApiError('Invalid login credentials', 400, 'invalid_credentials')))
    expect(plain).toBe('Invalid email/phone or password.')
  })

  it('always gives some text, whatever was thrown', async () => {
    const thrown = fc.oneof(
      fc.anything(),
      fc.record({ code: fc.string(), message: fc.string(), status: fc.integer({ min: 0, max: 599 }) }, { requiredKeys: [] }),
    )
    await fc.assert(fc.property(thrown, fc.constantFrom('login' as const, 'otp' as const, 'forgot_password' as const), (error, where) => {
      expect(mapSupabaseAuthError(error, where)).toEqual(expect.stringMatching(/\S/))
    }), { examples: [[{ message: ' ' }, 'login']] })
  })
})
