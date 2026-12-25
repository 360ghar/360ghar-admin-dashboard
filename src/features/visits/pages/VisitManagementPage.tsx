import {useState} from 'react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { useUserRole } from '@/hooks/useUserRole'
import {
  useRescheduleVisitMutation,
  useCancelVisitMutation,
  useGetAllVisitsQuery
} from '@/features/visits/api/visitsApi'
import { Plus, AlertCircle } from 'lucide-react'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { LoadingState } from '@/components/ui/loading-state'
import CursorPager from '@/components/ui/cursor-pager'
import { useCursorPagination } from '@/hooks/useCursorPagination'
import type { Visit, VisitStatus } from '@/types/api'
import { isVisitStatus } from '@/features/visits/constants'
import { useDebounce } from '@/hooks/useDebounce'
import { getErrorMessage } from '@/lib/errors'
import { localInputToServerTimestamp } from '@/lib/dateTime'
import { VisitCalendar } from '@/features/visits/components/VisitCalendar'
import { VisitFilters } from '@/features/visits/components/VisitFilters'
import { VisitCard } from '@/features/visits/components/VisitCard'
import { ScheduleVisitDialog } from '@/features/visits/components/ScheduleVisitDialog'
import { CompleteVisitDialog } from '@/features/visits/components/CompleteVisitDialog'
import FadeContent from '@/components/reactbits/FadeContent'

const VISITS_PAGE_SIZE = 20

const VisitManagementPage: React.FC = () => {
  const { user } = useUserRole()
  const { toast } = useToast()
  const [selectedDate, setSelectedDate] = useState<Date>(new Date())
  const [selectedVisit, setSelectedVisit] = useState<Visit | null>(null)
  const [showScheduleDialog, setShowScheduleDialog] = useState(false)
  const [showCompleteDialog, setShowCompleteDialog] = useState(false)
  const [statusFilter, setStatusFilter] = useState<VisitStatus | 'all'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  // `/visits/all` searches on the server (`q`: property title, visitor name, agent name).
  const debouncedQuery = useDebounce(searchQuery.trim(), 300)

  const allPager = useCursorPagination(`${user?.supabase_user_id ?? ''}|${user?.role ?? ''}|${user?.agent_id ?? ''}|${statusFilter}|${debouncedQuery}`)
  const { currentData: allVisits, isLoading: allVisitsLoading, isFetching: allVisitsFetching, isError: allVisitsError, refetch: refetchAllVisits } = useGetAllVisitsQuery(
    {
      status: statusFilter === 'all' ? undefined : statusFilter,
      q: debouncedQuery || undefined,
      agent_id: user?.role === 'agent' && user.agent_id ? user.agent_id : undefined,
      cursor: allPager.cursor,
      limit: VISITS_PAGE_SIZE,
    },
    { skip: !user }
  )

  const [rescheduleVisit] = useRescheduleVisitMutation()
  const [cancelVisit] = useCancelVisitMutation()

  const visits = allVisits?.items || []

  const handleRescheduleVisit = async (visitId: number, newDate: string) => {
    try {
      const normalizedDate = localInputToServerTimestamp(newDate)
      if (!normalizedDate) {
        toast({ title: 'Reschedule Failed', description: 'Enter a valid date and time.', variant: 'destructive' })
        return
      }
      await rescheduleVisit({ visitId, newDate: normalizedDate }).unwrap()
      toast({ title: 'Visit Rescheduled', description: 'Visit has been rescheduled successfully.' })
    } catch (error) {
      toast({ title: 'Reschedule Failed', description: getErrorMessage(error, 'Failed to reschedule visit. Please try again.'), variant: 'destructive' })
    }
  }

  const handleCancelVisit = async (visitId: number, reason: string) => {
    try {
      await cancelVisit({ visitId, reason }).unwrap()
      toast({ title: 'Visit Cancelled', description: 'Visit has been cancelled successfully.' })
    } catch (error) {
      toast({ title: 'Cancellation Failed', description: getErrorMessage(error, 'Failed to cancel visit. Please try again.'), variant: 'destructive' })
    }
  }

  if (!user) {
    return <LoadingState type="cards" />
  }

  return (
    <div className="space-y-6">
      {user.role !== 'admin' && (
        <div className="flex justify-end">
          <Button onClick={() => setShowScheduleDialog(true)} className="rounded-cohere-pill">
            <Plus className="h-4 w-4 mr-2" />Schedule Visit
          </Button>
        </div>
      )}

      <FadeContent
        container="#main-content"
        threshold={0}
        duration={600}
        delay={120}
        className="grid gap-6 lg:grid-cols-4"
      >
        <div className="lg:col-span-1">
          <VisitCalendar visits={visits} onDateSelect={setSelectedDate} selectedDate={selectedDate} />
        </div>

        <div className="lg:col-span-3 space-y-4">
          <VisitFilters
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            statusFilter={statusFilter}
            onStatusChange={(value) => setStatusFilter(isVisitStatus(value) ? value : 'all')}
          />

          <div className="space-y-4">
            {allVisitsLoading || (allVisitsFetching && !allVisits) ? (
              <LoadingState type="cards" />
            ) : allVisitsError ? (
              <ErrorState
                title="Failed to load visits"
                onRetry={() => { void refetchAllVisits() }}
              />
            ) : visits.length === 0 ? (
              <EmptyState
                icon={<AlertCircle className="h-12 w-12" />}
                title="No visits found"
                description={searchQuery ? 'Try adjusting your search' : 'Schedule your first visit to get started'}
              />
            ) : (
              <>
                {visits.map((visit) => (
                  <VisitCard
                    key={visit.id}
                    visit={visit}
                    onComplete={(v) => { setSelectedVisit(v); setShowCompleteDialog(true) }}
                    onReschedule={(id, date) => { void handleRescheduleVisit(id, date) }}
                    onCancel={(id, reason) => { void handleCancelVisit(id, reason) }}
                  />
                ))}
                <CursorPager
                  canPrev={allPager.canPrev}
                  hasMore={allVisits?.has_more ?? false}
                  loading={allVisitsFetching}
                  onPrev={allPager.prev}
                  onNext={() => allPager.next(allVisits?.next_cursor)}
                />
              </>
            )}
          </div>
        </div>
      </FadeContent>

      {/* Schedule Visit Dialog */}
      {user.role !== 'admin' && (
        <ScheduleVisitDialog
          open={showScheduleDialog}
          onOpenChange={setShowScheduleDialog}
        />
      )}

      {/* Complete Visit Dialog */}
      <CompleteVisitDialog
        visit={selectedVisit}
        open={showCompleteDialog}
        onOpenChange={setShowCompleteDialog}
      />
    </div>
  )
}

export default VisitManagementPage
