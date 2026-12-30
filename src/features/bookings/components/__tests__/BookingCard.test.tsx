import { render, screen } from '@testing-library/react'
import { BookingCard } from '../BookingCard'
import { BOOKING_STATUSES, PAYMENT_STATUSES } from '@/features/bookings/constants'
import type { Booking } from '@/types/api'

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverStub)

const booking = {
  id: 1,
  property_id: 2,
  user_id: 3,
  booking_status: 'confirmed',
  payment_status: 'pending',
  check_in_date: '2026-11-01T00:00:00Z',
  check_out_date: '2026-11-03T00:00:00Z',
  guests: 2,
  total_amount: 1000,
} as unknown as Booking

describe('BookingCard record payment', () => {
  it('shows the button only when canRecordPayment is true', () => {
    const { rerender } = render(<BookingCard booking={booking} canRecordPayment />)
    expect(screen.getByRole('button', { name: /record payment/i })).toBeInTheDocument()
    rerender(<BookingCard booking={booking} canRecordPayment={false} />)
    expect(screen.queryByRole('button', { name: /record payment/i })).toBeNull()
    rerender(<BookingCard booking={booking} />)
    expect(screen.queryByRole('button', { name: /record payment/i })).toBeNull()
  })

  it.each(BOOKING_STATUSES.flatMap((status) => PAYMENT_STATUSES.map((payment) => [status, payment] as const)))(
    'for a %s booking with payment %s, shows it only when the backend accepts a payment',
    (booking_status, payment_status) => {
      render(<BookingCard booking={{ ...booking, booking_status, payment_status }} canRecordPayment />)
      const accepted = ['pending', 'confirmed', 'checked_in'].includes(booking_status) && payment_status !== 'paid'
      expect(screen.queryByRole('button', { name: /record payment/i }) !== null).toBe(accepted)
    },
  )
})

it.each(BOOKING_STATUSES.flatMap((status) => [null, 4].map((rating) => [status, rating] as const)))(
  'for a %s booking rated %s, the card offers the guest a first review only after the stay',
  (booking_status, guest_rating) => {
    render(<BookingCard booking={{ ...booking, booking_status, guest_rating }} canReview />)
    const accepted = ['completed', 'checked_out'].includes(booking_status) && guest_rating === null
    expect(screen.queryByRole('button', { name: 'Add Review' }) !== null).toBe(accepted)
  },
)
