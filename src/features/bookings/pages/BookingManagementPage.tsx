import { useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { useUserRole } from '@/hooks/useUserRole'
import {
  useCancelBookingMutation,
  useAddReviewMutation,
  useGetAllBookingsQuery
} from '@/features/bookings/api/bookingsApi'
import { useNavigate } from 'react-router-dom'
import { BOOKING_STATUSES, bookingStatusLabel, isBookingStatus } from '@/features/bookings/constants'
import { AlertCircle } from 'lucide-react'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { LoadingState } from '@/components/ui/loading-state'
import type { BookingReview, BookingStaff, BookingStatus } from '@/types/api'
import { getErrorMessage } from '@/lib/errors'
import { BookingCard } from '@/features/bookings/components/BookingCard'
import { CreateBookingDialog } from '@/features/bookings/components/CreateBookingDialog'
import FadeContent from '@/components/reactbits/FadeContent'
import { useDebounce } from '@/hooks/useDebounce'
import { useCursorPagination } from '@/hooks/useCursorPagination'
import CursorPager from '@/components/ui/cursor-pager'

const BookingManagementPage: React.FC = () => {
  const { user } = useUserRole()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [statusFilter, setStatusFilter] = useState<BookingStatus | 'all'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  // `/bookings/all` searches on the server (`q`: reference, guest name, guest email, property title).
  const debouncedQuery = useDebounce(searchQuery.trim(), 300)

  // The list is cursor-paginated (20 per page): follow next_cursor with the pager below.
  // A cursor is bound to its filters, so the pager resets when a filter changes.
  const allPager = useCursorPagination(`${user?.supabase_user_id ?? ''}|${statusFilter}|${debouncedQuery}`)
  const { currentData: allBookings, isLoading: allBookingsLoading, isFetching: allBookingsFetching, isError: allBookingsError, refetch: refetchAllBookings } = useGetAllBookingsQuery(
    { status: statusFilter === 'all' ? undefined : statusFilter, q: debouncedQuery || undefined, cursor: allPager.cursor },
    { skip: !user },
  )

  // Mutations
  const [cancelBooking] = useCancelBookingMutation()
  const [addReview] = useAddReviewMutation()

  const bookings = allBookings?.items || []

  const handleCancelBooking = async (bookingId: number, reason: string) => {
    try {
      await cancelBooking({ booking_id: bookingId, reason }).unwrap()
      toast({ title: 'Booking Cancelled', description: 'The booking has been cancelled.' })
    } catch (error) {
      toast({ title: 'Cancellation Failed', description: getErrorMessage(error, 'Failed to cancel booking. Please try again.'), variant: 'destructive' })
    }
  }

  // A manual payment needs a method and a transaction id entered by the admin. Open the booking to record it.
  const handleRecordPayment = (booking: BookingStaff) => { void navigate(`/bookings/${booking.id}`) }

  const handleAddReview = async (bookingId: number, review: Omit<BookingReview, 'booking_id'>) => {
    try {
      await addReview({ booking_id: bookingId, ...review }).unwrap()
      toast({
        title: 'Review Added',
        description: 'Thank you for your review!',
      })
    } catch (error) {
      toast({
        title: 'Review Failed',
        description: getErrorMessage(error, 'Failed to add review. Please try again.'),
        variant: 'destructive',
      })
    }
  }

  if (!user) {
    return <LoadingState type="cards" />
  }

  return (
    <div className="space-y-6">
      {user.role !== 'admin' && (
        <div className="flex justify-end">
          <CreateBookingDialog />
        </div>
      )}

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1">
              <Input
                placeholder="Search bookings..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <Select value={statusFilter} onValueChange={(value) => setStatusFilter(isBookingStatus(value) ? value : 'all')}>
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                {BOOKING_STATUSES.map((status) => (<SelectItem key={status} value={status}>{bookingStatusLabel(status)}</SelectItem>))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Booking List */}
      <FadeContent container="#main-content" threshold={0} duration={600} delay={120} className="space-y-4">
        {allBookingsLoading || (allBookingsFetching && !allBookings) ? (
          <LoadingState type="cards" />
        ) : allBookingsError ? (
          <ErrorState
            title="Failed to load bookings"
            onRetry={() => { void refetchAllBookings() }}
          />
        ) : bookings.length === 0 ? (
          <EmptyState
            icon={<AlertCircle className="h-12 w-12" />}
            title="No bookings found"
            description={searchQuery ? 'Try adjusting your search' : 'Create your first booking to get started'}
          />
        ) : (
          <>
            {bookings.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                onUpdate={handleRecordPayment}
                onCancel={(bookingId, reason) => { void handleCancelBooking(bookingId, reason) }}
                onReview={(bookingId, review) => { void handleAddReview(bookingId, review) }}
                showActions={user.role !== 'admin'}
                canRecordPayment={user.role === 'admin'}
                canReview={booking.user_id === user.id}
              />
            ))}
            <CursorPager
              canPrev={allPager.canPrev}
              hasMore={allBookings?.has_more ?? false}
              nextCursor={allBookings?.next_cursor}
              loading={allBookingsFetching}
              onPrev={allPager.prev}
              onNext={() => allPager.next(allBookings?.next_cursor)}
            />
          </>
        )}
      </FadeContent>
    </div>
  )
}

export default BookingManagementPage
