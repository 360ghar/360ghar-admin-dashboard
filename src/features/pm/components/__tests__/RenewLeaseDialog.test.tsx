import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import * as fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

  describe('Make active', () => {
    // 20:00 UTC on 31 December is already 1 January in India, the backend's business day.
    const TODAY = '2027-01-01'
    const day = (offset: number) => new Date(Date.UTC(2027, 0, 1 + offset)).toISOString().slice(0, 10)

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T20:00:00Z') })
      Element.prototype.scrollIntoView = vi.fn()
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    const chooseYes = () => {
      fireEvent.keyDown(screen.getByRole('combobox', { name: 'Make active' }), { key: 'Enter' })
      fireEvent.click(screen.getByRole('option', { name: 'Yes (active)' }))
    }
    const submit = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Renew' }))
      await waitFor(() => expect(mocks.renewLease).toHaveBeenCalled())
      return (mocks.renewLease.mock.calls[0][0] as { payload: { make_active: boolean } }).payload.make_active
    }

    it('is offered only when the new lease starts today or earlier', async () => {
      await fc.assert(fc.property(fc.integer({ min: -800, max: 800 }), (offset) => {
        cleanup()
        render(<RenewLeaseDialog leaseId={12} canRenew />)
        openDialog()
        fill(0, day(offset))
        expect(screen.queryAllByRole('combobox', { name: 'Make active' })).toHaveLength(offset <= 0 ? 1 : 0)
      }), { numRuns: 25, examples: [[0], [1]] })
    })

    it('sends the choice for a lease that starts today', async () => {
      render(<RenewLeaseDialog leaseId={12} canRenew />)
      openDialog()
      fill(0, TODAY)
      fill(1, '2027-12-31')
      chooseYes()
      expect(await submit()).toBe(true)
    })

    it('makes a draft of a lease that starts later, and says when and where to make it active', async () => {
      render(<RenewLeaseDialog leaseId={12} canRenew />)
      openDialog()
      fill(0, TODAY)
      fill(1, '2027-12-31')
      chooseYes()
      fill(0, '2027-01-02')
      expect(screen.getByRole('dialog')).toHaveTextContent(/draft.*page.*from 02 Jan 2027/)
      expect(await submit()).toBe(false)
      await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
        description: expect.stringMatching(/draft.*page.*from 02 Jan 2027/) as string,
      })))
    })
  })
})
