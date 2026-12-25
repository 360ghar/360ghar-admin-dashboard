import { render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { MaintenanceRequest } from '@/types/pm'
import PmMaintenancePage from '../PmMaintenancePage'

const request = {
  id: 1, title: 'Leaking tap', category: 'plumbing', urgency: 'high',
  request_status: 'open', work_order_status: 'in_progress',
} as MaintenanceRequest
const page = { items: [request, { ...request, id: 2, title: 'Broken fan', work_order_status: null }], has_more: false, next_cursor: null }

vi.stubGlobal('ResizeObserver', class {
  observe() {}
  unobserve() {}
  disconnect() {}
})
vi.mock('@/hooks/redux', () => ({ useAppSelector: () => 20 }))
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'admin' }) }))
vi.mock('@/features/pm/components/OwnerScopeGate', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('@/features/pm/components/CreateRequestDialog', () => ({ default: () => null }))
vi.mock('@/features/pm/components/MaintenanceRowActions', () => ({ default: () => null }))
vi.mock('@/components/ui/page-header', () => ({ PageHeader: () => null }))
vi.mock('@/features/pm/api/pmApi', () => ({
  useListMaintenanceRequestsQuery: () => ({ data: page, currentData: page, isFetching: false, isError: false, refetch: vi.fn() }),
}))

it('shows labels, not wire values, for urgency and both statuses', () => {
  render(<PmMaintenancePage />)
  const cells = (title: string) => within(screen.getAllByText(title)[0].closest('tr') as HTMLElement).getAllByRole('cell').map((cell) => cell.textContent)

  expect(cells('Leaking tap')).toEqual(expect.arrayContaining(['High', 'Open', 'In Progress']))
  expect(cells('Broken fan')).not.toContain('In Progress')
})
