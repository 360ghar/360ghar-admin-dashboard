import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { BookingStaff } from '@/types/api'
import { renderBookingCard } from '../BookingListPresentation'

it('shows the status labels, not the wire values', () => {
  render(<MemoryRouter>{renderBookingCard({ id: 1, booking_status: 'checked_in', payment_status: 'partial' } as BookingStaff)}</MemoryRouter>)
  expect(screen.getByText('Checked In')).toBeInTheDocument()
  expect(screen.getByText('Partial')).toBeInTheDocument()
})
