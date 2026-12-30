import { afterEach, expect, it, vi } from 'vitest'

const loaded = vi.hoisted(() => [] as string[])
vi.mock('@/features/pm/pages/PmLeasesPage', () => { loaded.push('leases'); return { default: () => null } })
vi.mock('@/features/core/pages/DashboardPage', () => { loaded.push('dashboard'); return { default: () => null } })
vi.mock('@/features/users/pages/UsersPage', () => { loaded.push('users'); return { default: () => null } })

afterEach(() => {
  loaded.length = 0
  window.history.replaceState(null, '', '/')
  vi.resetModules()
})

// Nothing is rendered here: no account is checked yet when these downloads start.
it.each([['/pm/leases', 'leases'], ['/', 'dashboard'], ['/users/42?tab=1', 'users']])(
  'downloads only the page of %s before the account check is over', async (address, name) => {
    window.history.replaceState(null, '', address)
    await import('@/App')
    await vi.waitFor(() => expect(loaded).toEqual([name]))
  })
