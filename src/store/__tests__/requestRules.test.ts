import * as fc from 'fast-check'
import { configureStore, type UnknownAction } from '@reduxjs/toolkit'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import authReducer, { clearCredentials, setAccessToken, setCredentials, setPendingSession } from '@/features/auth/slices/authSlice'
import { api, sanitizeFetchArgs } from '@/store/api'
import type { SelfUser } from '@/types'

const auth = vi.hoisted(() => ({ refreshSession: vi.fn(), getSession: vi.fn(), signOut: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth } }))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))

const probe = api.injectEndpoints({
  endpoints: (build) => ({
    probeRead: build.query<unknown, number>({ query: (id) => `/probe/${id}` }),
    probeWrite: build.mutation<unknown, { method: string; id: number }>({ query: ({ method, id }) => ({ url: `/probe/${id}`, method }) }),
  }),
})

const account = (accountId: string): SelfUser => ({
  id: 1, supabase_user_id: accountId, role: 'admin', is_active: true, is_verified: true, created_at: '2026-01-01T00:00:00Z',
})
const makeStore = () => configureStore({
  reducer: { auth: authReducer, [api.reducerPath]: api.reducer },
  middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
})
const answer = (status: number, body: unknown = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  auth.refreshSession.mockReset()
  auth.getSession.mockReset().mockResolvedValue({ data: { session: null } })
  auth.signOut.mockReset().mockResolvedValue({})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('sanitizeFetchArgs', () => {
  it('drops only what the backend rejects, and holds the limit to 100', async () => {
    const value = fc.oneof(fc.constantFrom(null, undefined, '', 0, false, 'x'), fc.integer(), fc.string())
    const params = fc.dictionary(fc.constantFrom('cursor', 'limit', 'q', 'status', 'as_tenant'), value)
    await fc.assert(fc.property(params, (given) => {
      const before = { ...given }
      const args = sanitizeFetchArgs({ url: '/x', params: given }) as { params: Record<string, unknown> }
      expect(given).toEqual(before)
      for (const [key, original] of Object.entries(given)) {
        const dropped = original === null || original === undefined || (key === 'cursor' && original === '')
        expect(key in args.params).toBe(!dropped)
        if (dropped) continue
        if (key === 'limit' && Number(original) > 100) expect(args.params[key]).toBe(100)
        else expect(args.params[key]).toBe(original)
      }
    }))
  })
})

describe('retry policy, for every method and status', () => {
  const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
  type Result = number | 'network'

  /** Send one request, give it these answers in turn (then 200), and count how often it was sent. */
  async function timesSent(method: string, results: (sent: number) => Result, session: { signedIn: boolean; rotates?: boolean }) {
    let calls = 0
    let tokens = 1
    const store = makeStore()
    if (session.signedIn) store.dispatch(setCredentials({ token: 'a-1', user: account('a') }))
    auth.refreshSession.mockImplementation(() =>
      Promise.resolve({ data: { session: { access_token: `a-${++tokens}`, user: { id: 'a' } } }, error: null }))
    vi.stubGlobal('fetch', () => {
      const result = results(calls)
      calls += 1
      // The token rotates while the request is on its way, so the refused token is an old one.
      if (session.rotates) store.dispatch(setAccessToken({ token: `a-${++tokens}`, accountId: 'a' }))
      return result === 'network' ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(answer(result))
    })
    const request = method === 'GET'
      ? store.dispatch(probe.endpoints.probeRead.initiate(1))
      : store.dispatch(probe.endpoints.probeWrite.initiate({ method, id: 1 }))
    await vi.runAllTimersAsync()
    await request
    return calls
  }

  it('repeats only a read when the server or the network failed, and any request once with a fresh token', async () => {
    vi.useFakeTimers()
    for (const signedIn of [false, true]) {
      for (const method of methods) {
        for (const status of ['network', 200, 204, 400, 401, 403, 404, 409, 410, 422, 429, 500, 502, 503, 504, 599] as const) {
          let expected = 1
          if (method === 'GET' && (status === 'network' || status >= 500)) expected = 4
          if (signedIn && status === 401) expected = 2
          expect([signedIn, method, status, await timesSent(method, () => status, { signedIn })]).toEqual([signedIn, method, status, expected])
        }
      }
    }
  })

  // Every order of 200, 503 and 401 that the code asks for, to the end.
  it.each([
    { name: 'the refused token is the current one', rotates: false, freshTokens: 1, most: { GET: 8, POST: 2 } },
    { name: 'the token rotates during every request', rotates: true, freshTokens: 2, most: { GET: 12, POST: 3 } },
  ])('sends a write again only after a 401, and no request without end, when $name', async ({ rotates, freshTokens, most }) => {
    vi.useFakeTimers()
    for (const method of ['GET', 'POST'] as const) {
      let longest = 0
      const orders: number[][] = [[]]
      for (let order = orders.pop(); order; order = orders.pop()) {
        const given = order
        const sent = await timesSent(method, (index) => given[index] ?? 200, { signedIn: true, rotates })
        const last = given[given.length - 1]
        const failuresInARow = given.length - 1 - given.lastIndexOf(401)
        const again = given.length === 0 ||
          (last === 401 && given.filter((status) => status === 401).length <= freshTokens) ||
          (last === 503 && method === 'GET' && failuresInARow <= 3)
        expect([method, given, sent]).toEqual([method, given, given.length + (again ? 1 : 0)])
        longest = Math.max(longest, sent)
        if (again) orders.push([...given, 200], [...given, 503], [...given, 401])
      }
      expect(longest).toBe(most[method])
    }
  })
})

describe('requests, answers and account changes in any order', () => {
  type Step = { do: 'ask' } | { do: 'account'; to: 'a' | 'b' | null } | { do: 'answer'; pick: number; status: number } | { do: 'refresh'; pick: number; ok: boolean }
  const step: fc.Arbitrary<Step> = fc.oneof(
    { weight: 3, arbitrary: fc.constant<Step>({ do: 'ask' }) },
    { weight: 2, arbitrary: fc.record({ do: fc.constant('account' as const), to: fc.constantFrom('a' as const, 'b' as const, 'a' as const, 'b' as const, null) }) },
    { weight: 4, arbitrary: fc.record({ do: fc.constant('answer' as const), pick: fc.nat(9), status: fc.constantFrom(200, 401, 401) }) },
    { weight: 2, arbitrary: fc.record({ do: fc.constant('refresh' as const), pick: fc.nat(3), ok: fc.boolean() }) },
  )
  const ask: Step = { do: 'ask' }
  const refused: Step = { do: 'answer', pick: 0, status: 401 }
  const refreshed: Step = { do: 'refresh', pick: 0, ok: true }
  const to = (id: 'a' | 'b'): Step => ({ do: 'account', to: id })
  // Orders that once went wrong, or would without the rule they are named after.
  const knownOrders: [Step[]][] = [
    [[ask, refused, to('b'), ask, refused, refreshed, ask]], // the refresh of another account is still open
    [[ask, ask, refused, refused, refreshed, refreshed]], // two requests refused at once
    [[ask, refused, to('b'), ask, refused, to('a'), ask, refused, refreshed, ask, refused]], // back to the first account, whose old refresh ends first
  ]
  const settle = () => new Promise((resolve) => { setTimeout(resolve, 0) })

  it('never sends the token of one account for another, nor gives one account the data of another', async () => {
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 8, maxLength: 40, size: 'max' }), async (steps) => {
      let tokens = 0
      const store = makeStore()
      const owner = () => store.getState().auth.accountId
      const foreign: string[] = []
      const late = new Set<string>()
      const versions = new Map<string, number>()
      const open: { url: string; token: string | null; reply: (r: Response) => void }[] = []
      const refreshes: { version: number; finish: (ok: boolean) => void }[] = []
      vi.stubGlobal('fetch', (request: Request) => new Promise<Response>((reply) => {
        const token = request.headers.get('Authorization')?.replace('Bearer ', '') ?? null
        // The token of the account that is signed in at the moment of sending.
        if ((token?.split('-')[0] ?? null) !== owner()) foreign.push(`${token} sent for ${owner()}`)
        open.push({ url: new URL(request.url).pathname, token, reply })
      }))
      auth.refreshSession.mockImplementation(() => new Promise((resolve) => {
        const forAccount = owner()
        refreshes.push({
          version: store.getState().auth.sessionVersion,
          finish: (ok) => resolve(ok
            ? { data: { session: { access_token: `${forAccount}-${++tokens}`, user: { id: forAccount } } }, error: null }
            : { data: { session: null }, error: { message: 'expired' } }),
        })
      }))
      const reply = (request: (typeof open)[number], status: number) => {
        if (versions.get(request.url) !== store.getState().auth.sessionVersion) late.add(request.url)
        request.reply(answer(status, status === 200 ? { of: request.token?.split('-')[0] ?? null } : { error: { code: 'TOKEN_EXPIRED', message: 'x' } }))
      }
      const asked: Promise<void>[] = []
      let id = 0
      store.dispatch(setCredentials({ token: `a-${++tokens}`, user: account('a') }))
      try {
        for (const drawn of steps) {
          // Every step does something: one that is not possible yet becomes the one that leads to it.
          let next = drawn
          if (next.do === 'refresh' && !refreshes.length) next = refused
          if (next.do === 'answer' && !open.length) next = ask
          if (next.do === 'account') {
            store.dispatch(next.to === null ? clearCredentials() : setCredentials({ token: `${next.to}-${++tokens}`, user: account(next.to) }))
          } else if (next.do === 'ask') {
            const askedBy = owner()
            const url = `/api/v1/probe/${++id}`
            versions.set(url, store.getState().auth.sessionVersion)
            asked.push(store.dispatch(probe.endpoints.probeRead.initiate(id)).then((result) => {
              if (!result.isSuccess) return
              expect((result.data as { of: string | null }).of).toBe(askedBy)
              expect(late.has(url)).toBe(false)
            }))
          } else if (next.do === 'answer') {
            const [request] = open.splice(next.pick % open.length, 1)
            reply(request, next.status)
          } else {
            refreshes.splice(next.pick % refreshes.length, 1)[0].finish(next.ok)
          }
          await settle()
          // Refresh tokens rotate: two refreshes of one account at once would end its session.
          const now = store.getState().auth.sessionVersion
          expect(refreshes.filter((r) => r.version === now).length).toBeLessThanOrEqual(1)
        }
      } finally {
        // Also after a failure: a refresh left open would be shared with the next run.
        store.dispatch(clearCredentials())
        while (open.length || refreshes.length) {
          open.splice(0).forEach((request) => reply(request, 200))
          refreshes.splice(0).forEach((r) => r.finish(false))
          await settle()
        }
      }
      await Promise.all(asked)
      expect(foreign).toEqual([])
    }), { numRuns: 60, examples: knownOrders })
  })
})

describe('auth state after any actions', () => {
  it('has a user only when verified, for the same account, and a new session number for a new scope', async () => {
    const who = fc.constantFrom('a', 'b')
    const action: fc.Arbitrary<UnknownAction> = fc.oneof(
      fc.record({ id: who, role: fc.constantFrom('admin' as const, 'agent' as const), agent: fc.constantFrom(null, 1, 2), token: fc.constantFrom(undefined, 't') })
        .map(({ id, role, agent, token }) => setCredentials({ token, user: { ...account(id), role, agent_id: agent } })),
      who.map((accountId) => setPendingSession({ token: 't', accountId })),
      fc.constant(clearCredentials()),
    )
    await fc.assert(fc.property(fc.array(action, { maxLength: 20 }), (actions) => {
      let state = authReducer(undefined, { type: 'start' })
      for (const each of actions) {
        const next = authReducer(state, each)
        expect(next.user !== null).toBe(next.profileStatus === 'verified')
        expect(next.accountId === null).toBe(next.profileStatus === 'none')
        if (next.user) expect(next.user.supabase_user_id).toBe(next.accountId)
        const scopeChanged = next.accountId !== state.accountId ||
          (next.user && state.user && (next.user.role !== state.user.role || next.user.agent_id !== state.user.agent_id))
        if (scopeChanged) expect(next.sessionVersion).toBeGreaterThan(state.sessionVersion)
        else expect(next.sessionVersion).toBeGreaterThanOrEqual(state.sessionVersion)
        state = next
      }
    }))
  })
})
