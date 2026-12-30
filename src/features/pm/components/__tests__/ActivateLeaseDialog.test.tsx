import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Lease } from '@/types/pm'
import ActivateLeaseDialog from '../ActivateLeaseDialog'

const mocks = vi.hoisted(() => ({ activate: vi.fn(), toast: vi.fn() }))

vi.mock('@/features/pm/api/pmApi', () => ({
  useActivatePmLeaseMutation: () => [mocks.activate, { isLoading: false }],
}))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }))

const draft = { id: 7, status: 'draft', tenant_name: 'Asha', start_date: '2027-01-01', end_date: '2027-12-31' } as Lease

function confirm() {
  render(<ActivateLeaseDialog lease={draft} />)
  fireEvent.click(screen.getByRole('button', { name: 'Make active' }))
  expect(mocks.activate).not.toHaveBeenCalled()
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Make active' }))
}

describe('ActivateLeaseDialog', () => {
  beforeEach(() => {
    mocks.activate.mockReset()
    mocks.toast.mockReset()
  })

  it('makes the lease active after the confirmation, then closes', async () => {
    mocks.activate.mockImplementation(() => ({ unwrap: () => Promise.resolve({}) }))
    confirm()

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(mocks.activate).toHaveBeenCalledExactlyOnceWith(7)
  })

  it("shows the server's message when the backend refuses, and stays open", async () => {
    const message = 'The current lease still runs. The new lease can be made active from 2027-01-01.'
    mocks.activate.mockImplementation(() => ({
      unwrap: () => Promise.reject({ status: 400, data: { error: { code: 'BAD_REQUEST', message } } }),
    }))
    confirm()

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith({ title: 'Failed', description: message, variant: 'destructive' }),
    )
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })
})
