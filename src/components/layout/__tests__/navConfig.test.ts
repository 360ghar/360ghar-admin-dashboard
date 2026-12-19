import { inferPageBreadcrumbs } from '../pageBreadcrumbs'
import { filterByRole, flattenRoutes, NAV_ROUTES } from '../navConfig'

const TOUR_ROUTES = [
  { href: '/tours/jobs', name: 'Tour Jobs' },
  { href: '/tours/credits', name: 'Tour Credits' },
  { href: '/tours/moderation', name: 'Tour Moderation' },
]

it('offers each destination once with distinct property list labels', () => {
  const routes = flattenRoutes(filterByRole(NAV_ROUTES, 'admin'))
  expect(new Set(routes.map((route) => route.href)).size).toBe(routes.length)
  expect(routes.find((route) => route.href === '/properties')?.name).toBe('All Properties')
  expect(routes.find((route) => route.href === '/pm/properties')?.name).toBe('Managed Properties')
  expect(routes.find((route) => route.href === '/pm/dashboard')?.name).toBe('Overview')
})

it('omits admin routes for agents', () => {
  const routes = flattenRoutes(filterByRole(NAV_ROUTES, 'agent'))
  expect(routes.some((route) => route.href === '/pm/audit')).toBe(false)
  expect(routes.some((route) => route.href === '/agents')).toBe(false)
})

it('offers each 360 Tours page to admins once, under Admin Tools', () => {
  const routes = flattenRoutes(filterByRole(NAV_ROUTES, 'admin'))
  for (const { href, name } of TOUR_ROUTES) {
    const matches = routes.filter((route) => route.href === href)
    expect(matches).toHaveLength(1)
    expect(matches[0].name).toBe(name)
  }
  // The command palette and the sidebar show every child of Admin Tools.
  const adminTools = flattenRoutes(NAV_ROUTES.find((route) => route.name === 'Admin Tools')?.children ?? [])
  expect(adminTools.map((route) => route.href)).toEqual(expect.arrayContaining(TOUR_ROUTES.map((route) => route.href)))
})

it('hides the 360 Tours pages from agents', () => {
  const routes = flattenRoutes(filterByRole(NAV_ROUTES, 'agent'))
  expect(routes.filter((route) => route.href.startsWith('/tours'))).toEqual([])
})

it('links the credits of one user back to the tour credits page', () => {
  expect(inferPageBreadcrumbs('/tours/credits/5', 'User #5', 'admin')).toEqual([
    { label: 'Dashboard', to: '/dashboard' },
    { label: 'Tour Credits', to: '/tours/credits' },
    { label: 'User #5' },
  ])
})
