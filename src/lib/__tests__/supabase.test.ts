import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
  localStorage.clear()
})

it('keeps the saved session of the project and signs in at its auth address with its key', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://project.supabase.co')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test-key')
  const now = Math.floor(Date.now() / 1000)
  localStorage.setItem('sb-project-auth-token', JSON.stringify({
    access_token: 'saved-access', refresh_token: 'saved-refresh', token_type: 'bearer',
    expires_in: 3600, expires_at: now + 3600, user: { id: 'account-a' },
  }))
  const fetchMock = vi.fn((_url: string, _init: RequestInit) =>
    Promise.resolve(new Response(JSON.stringify({ code: 400, msg: 'no' }), { status: 400 })))
  vi.stubGlobal('fetch', fetchMock)
  vi.resetModules()
  const { supabase } = await import('@/lib/supabase')

  const { data } = await supabase!.auth.getSession()
  expect(data.session?.access_token).toBe('saved-access')

  await supabase!.auth.signInWithPassword({ email: 'a@example.com', password: 'x' })
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe('https://project.supabase.co/auth/v1/token?grant_type=password')
  expect(new Headers(init.headers).get('apikey')).toBe('test-key')
  expect(new Headers(init.headers).get('authorization')).toBe('Bearer test-key')
  expect(JSON.parse(init.body as string)).toMatchObject({ email: 'a@example.com' })
})
