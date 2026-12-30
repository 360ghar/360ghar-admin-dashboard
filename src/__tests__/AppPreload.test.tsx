import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const PAGES = {
  dashboard: '@/features/core/pages/DashboardPage',
  leases: '@/features/pm/pages/PmLeasesPage',
  users: '@/features/users/pages/UsersPage',
  preferences: '@/features/core/pages/UserPreferencesPage',
  'user profile': '@/features/users/pages/UserProfilePage',
  agents: '@/features/agents/pages/AgentsPage',
  'agent profile': '@/features/agents/pages/AgentProfilePage',
  blogs: '@/features/blog/pages/BlogsPage',
  categories: '@/features/blog/pages/categories/CategoriesPage',
  tags: '@/features/blog/pages/tags/TagsPage',
}
let loaded: string[] = []

beforeEach(() => {
  loaded = []
  vi.resetModules()
  // Registered again for every test: a mock runs its factory once, and resetModules does not forget that.
  for (const [name, path] of Object.entries(PAGES)) {
    vi.doMock(path, () => { loaded.push(name); return { default: () => null } })
  }
})

afterEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

// Nothing is rendered here: no account is checked yet when these downloads start.
const open = async (address: string) => {
  window.history.replaceState(null, '', address)
  await import('@/App')
  await vi.dynamicImportSettled()
}

it.each([
  ['/pm/leases', 'leases'], ['/', 'dashboard'], ['/users/42?tab=1', 'users'],
  ['/users/preferences', 'preferences'], ['/users/profile', 'user profile'],
  ['/agents/42', 'agents'], ['/agents/me', 'agent profile'],
  ['/blogs/some-post', 'blogs'], ['/blogs/categories', 'categories'], ['/blogs/tags', 'tags'],
])('downloads only the page of %s before the account check is over', async (address, name) => {
  localStorage.setItem('sb-test-auth-token', '{}')
  await open(address)
  expect(loaded).toEqual([name])
})

it.each(['/', '/users/42', '/pm/leases'])('downloads no staff page for a signed-out visitor of %s', async (address) => {
  localStorage.setItem('sb-test-auth-token-code-verifier', '"left by a sign-in that was not finished"')
  await open(address)
  expect(loaded).toEqual([])
})
