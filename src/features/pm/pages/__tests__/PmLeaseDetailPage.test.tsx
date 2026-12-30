import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { LEASE_STATUSES } from '@/features/pm/constants'
import PmLeaseDetailPage from '../PmLeaseDetailPage'

const mocks = vi.hoisted(() => ({ status: 'draft' }))

vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'admin' }) }))
vi.mock('@/hooks/redux', () => ({ useAppSelector: () => null }))
vi.mock('@/components/ui/page-header', () => ({ PageHeader: ({ actions }: { actions: ReactNode }) => actions }))
vi.mock('@/features/pm/components/UploadSignedDialog', () => ({ default: () => null }))
vi.mock('@/features/pm/api/pmApi', () => ({
  useGetPmLeaseQuery: () => ({
    currentData: { id: 7, owner_id: 20, property_id: 5, status: mocks.status, start_date: '2027-01-01', end_date: '2027-12-31' },
  }),
  useActivatePmLeaseMutation: () => [vi.fn(), { isLoading: false }],
  useRenewPmLeaseMutation: () => [vi.fn(), { isLoading: false }],
  useTerminatePmLeaseMutation: () => [vi.fn(), { isLoading: false }],
}))

describe('PmLeaseDetailPage', () => {
  it.each(LEASE_STATUSES.map(({ value }) => value))('offers Make active for a %s lease only if it is a draft', (status) => {
    mocks.status = status
    render(
      <MemoryRouter initialEntries={['/pm/leases/7']}>
        <Routes>
          <Route path="/pm/leases/:leaseId" element={<PmLeaseDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.queryAllByRole('button', { name: 'Make active' })).toHaveLength(status === 'draft' ? 1 : 0)
    expect(screen.getByRole('button', { name: 'Terminate' })).toBeInTheDocument()
  })
})
