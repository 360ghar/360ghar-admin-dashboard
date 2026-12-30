import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { MaintenanceRequest } from '@/types/pm'
import MaintenanceUpdateForm from '../MaintenanceUpdateForm'

const request: MaintenanceRequest = {
  id: 1,
  property_id: 10,
  owner_id: 20,
  category: 'plumbing',
  urgency: 'high',
  title: 'Leaky tap',
  request_status: 'open',
  estimated_cost: 1500.5,
  created_at: '2026-01-01T00:00:00Z',
}

/** The values that one status select offers: 0 is the request status, 1 the work order status. */
const optionsOf = (changes: Partial<MaintenanceRequest>, index: number) => {
  const { container } = render(
    <MaintenanceUpdateForm request={{ ...request, ...changes }} defaultAssignedAgentId={null} onSubmit={vi.fn()} isSubmitting={false} />,
  )
  return [...container.querySelectorAll('select')[index].options].map((option) => option.value)
}

describe('MaintenanceUpdateForm', () => {
  it('sends the urgency and never a priority (the backend rejects it)', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<MaintenanceUpdateForm request={request} defaultAssignedAgentId={null} onSubmit={onSubmit} isSubmitting={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    const payload = onSubmit.mock.calls[0][0] as Record<string, unknown>
    expect(payload).toMatchObject({ request_status: 'open', urgency: 'high', estimated_cost: 1500.5 })
    expect(payload).not.toHaveProperty('priority')
  })

  it('clears an emptied field with null and leaves an untouched empty field out', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(
      <MaintenanceUpdateForm
        request={{ ...request, vendor_name: 'Singh Plumbing', actual_cost: null }}
        defaultAssignedAgentId={null}
        onSubmit={onSubmit}
        isSubmitting={false}
      />,
    )
    fireEvent.change(screen.getByLabelText('Vendor name (optional)'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    const payload = onSubmit.mock.calls[0][0] as Record<string, unknown>
    expect(payload.vendor_name).toBeNull()
    expect(payload.actual_cost).toBeUndefined()
    expect(payload.vendor_contact).toBeUndefined()
  })

  // The two tables in 360ghar-backend app/services/pm_maintenance.py. The current state comes first.
  it.each([
    ['open', ['open', 'in_review', 'work_order_created', 'resolved', 'closed']],
    ['in_review', ['open', 'in_review', 'work_order_created', 'resolved', 'closed']],
    ['work_order_created', ['work_order_created', 'resolved', 'closed']],
    ['resolved', ['open', 'resolved', 'closed']],
    ['closed', ['closed']],
  ] as const)('offers for a request that is %s only the states the server accepts', (status, offered) => {
    expect(optionsOf({ request_status: status }, 0)).toEqual(offered)
  })

  it.each([
    [null, ['none', 'created', 'assigned', 'in_progress', 'completed', 'closed', 'cancelled']],
    ['created', ['created', 'assigned', 'cancelled']],
    ['assigned', ['assigned', 'in_progress', 'cancelled']],
    ['in_progress', ['in_progress', 'completed', 'cancelled']],
    ['completed', ['completed', 'closed']],
    ['closed', ['closed']],
    ['cancelled', ['cancelled']],
  ] as const)('offers for a work order that is %s only the states the server accepts', (status, offered) => {
    expect(optionsOf({ work_order_status: status }, 1)).toEqual(offered)
  })
})
