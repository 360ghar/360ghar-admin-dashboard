import { filterByRole, flattenRoutes, NAV_ROUTES } from '@/components/layout/navConfig'
import { inferPageBreadcrumbs } from '@/components/layout/pageBreadcrumbs'

it('links details back through the right property list', () => {
  expect(inferPageBreadcrumbs('/properties/123', 'Property details')).toEqual([
    { label: 'Dashboard', to: '/dashboard' },
    { label: 'All Properties', to: '/properties' },
    { label: 'Property details' },
  ])
  expect(inferPageBreadcrumbs('/pm/properties/123', 'Managed property details')).toEqual([
    { label: 'Dashboard', to: '/dashboard' },
    { label: 'Property Management', to: '/pm/dashboard' },
    { label: 'Managed Properties', to: '/pm/properties' },
    { label: 'Managed property details' },
  ])
})

it('hides crumbs the role cannot open', () => {
  const agent = inferPageBreadcrumbs('/bug-reports/5', 'Bug report', 'agent')
  expect(agent.find((c) => c.to === '/bug-reports')).toBeUndefined()
  expect(inferPageBreadcrumbs('/bug-reports/5', 'Bug report', 'admin').find((c) => c.to === '/bug-reports')).toBeDefined()
})

it('links only pages the role can open, for every page and role', () => {
  for (const role of ['admin', 'agent']) {
    const open = new Set(['/dashboard', ...flattenRoutes(filterByRole(NAV_ROUTES, role)).map((route) => route.href)])
    for (const page of flattenRoutes(NAV_ROUTES)) {
      for (const path of [page.href, `${page.href}/5`, `${page.href}/5/edit`]) {
        const crumbs = inferPageBreadcrumbs(path, 'Title', role)
        expect(crumbs.filter((crumb) => crumb.to && !open.has(crumb.to)).map((crumb) => [role, path, crumb.to])).toEqual([])
      }
    }
  }
})
