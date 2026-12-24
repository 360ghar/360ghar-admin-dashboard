import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RenewLeaseDialog from '../RenewLeaseDialog'

const mocks = vi.hoisted(() => ({ renewLease: vi.fn(), toast: vi.fn() }))

vi.mock('@/features/pm/api/pmApi', () => ({
  useRenewPmLeaseMutation: () => [mocks.renewLease, { isLoading: false }],
}))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }))

const openDialog = () => fireEvent.click(screen.getByRole('button', { name: 'Renew' }))
const inputs = () => screen.getByRole('dialog').querySelectorAll('input')
const fill = (index: number, value: string) => fireEvent.change(inputs()[index], { target: { value } })

describe('RenewLeaseDialog', () => {
  beforeEach(() => {
    mocks.toast.mockReset()
    mocks.renewLease.mockReset().mockImplementation(() => ({ unwrap: () => Promise.resolve({}) }))
  })

  it('opens empty after a renewal', async () => {
    render(<RenewLeaseDialog leaseId={12} canRenew />)
    openDialog()
    fill(0, '2027-01-01')
    fill(1, '2027-12-31')
    fireEvent.click(screen.getByRole('button', { name: 'Renew' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    openDialog()
    expect(inputs()[0]).toHaveValue('')
    expect(inputs()[1]).toHaveValue('')
  })

  it('rejects a negative deposit before sending it', () => {
    render(<RenewLeaseDialog leaseId={12} canRenew />)
    openDialog()
    fill(0, '2027-01-01')
    fill(1, '2027-12-31')
    fill(3, '-5000')
    fireEvent.click(screen.getByRole('button', { name: 'Renew' }))

    expect(mocks.renewLease).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Invalid deposit' }))
  })
})
