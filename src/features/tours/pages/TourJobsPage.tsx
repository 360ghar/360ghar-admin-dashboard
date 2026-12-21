import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Cpu, RefreshCw } from 'lucide-react'
import FadeContent from '@/components/reactbits/FadeContent'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import CursorPager from '@/components/ui/cursor-pager'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { LoadingState } from '@/components/ui/loading-state'
import { PageHeader } from '@/components/ui/page-header'
import { ResponsiveDataTable } from '@/components/ui/responsive-data-table'
import { useCursorPagination } from '@/hooks/useCursorPagination'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { cn } from '@/lib/utils'
import type { AdminAIJob } from '@/types/tours'
import { useListTourJobsQuery } from '../api/toursAdminApi'
import { TourJobDetailDialog } from '../components/TourJobDetailDialog'
import { TourJobsFilters } from '../components/TourJobsFilters'
import { TourJobCard, tourJobColumns } from '../components/tourJobColumns'
import { TOURS_ADMIN_PAGE_SIZE } from '../constants'
import {
  parseTourJobFilters,
  tourJobFiltersKey,
  tourJobFiltersToSearchParams,
  type TourJobFilters,
} from '../lib/jobFilters'

/** The worker changes job rows without user action, so the list polls while the window has focus (D7). */
const POLLING_INTERVAL_MS = 15_000

export function TourJobsPage() {
  const prefersReducedMotion = usePrefersReducedMotion()
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = useMemo(() => parseTourJobFilters(searchParams), [searchParams])
  const setFilters = useCallback(
    (next: TourJobFilters) => setSearchParams(tourJobFiltersToSearchParams(next), { replace: true }),
    [setSearchParams],
  )
  // The backend binds the cursor to the filters, so a filter change starts again at page 1 (D6).
  const pager = useCursorPagination(tourJobFiltersKey(filters))
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null)

  const { currentData: page, isFetching, error, refetch } = useListTourJobsQuery(
    { ...filters, cursor: pager.cursor, limit: TOURS_ADMIN_PAGE_SIZE },
    { pollingInterval: POLLING_INTERVAL_MS, skipPollingIfUnfocused: true },
  )

  const openJob = useCallback((job: AdminAIJob) => setSelectedJobId(job.id), [])
  const columns = useMemo(() => tourJobColumns(openJob), [openJob])
  const retry = () => { void refetch() }

  // Only the results change with the state. The header and the filters stay mounted, so typed text and focus stay.
  let results: ReactNode
  if (error !== undefined && !page) {
    results = <ErrorState title="Could not load tour jobs" error={error} onRetry={retry} />
  } else if (!page) {
    results = <LoadingState type="table" rows={6} columns={columns.length} />
  } else if (page.items.length === 0 && pager.canPrev) {
    // A later page can be empty when its jobs left the filters (for example a status filter while jobs finish).
    results = (
      <EmptyState
        icon={<Cpu className="h-12 w-12" />}
        title="No more jobs on this page"
        description="Earlier pages can still hold jobs. Go to the first page to see them."
        action={{ label: 'Go to the first page', onClick: pager.reset, variant: 'outline' }}
      />
    )
  } else if (page.items.length === 0) {
    results = (
      <EmptyState
        icon={<Cpu className="h-12 w-12" />}
        title="No jobs match these filters"
        description="Change or clear the filters to see more jobs."
      />
    )
  } else {
    results = (
      <ResponsiveDataTable
        columns={columns}
        data={page.items}
        viewStorageKey="tour-jobs"
        onRowClick={openJob}
        mobileCardRender={(job) => <TourJobCard job={job} onOpen={openJob} />}
      />
    )
  }

  const body = (
    <Card className="space-y-4 p-4 md:p-6">
      <TourJobsFilters filters={filters} onChange={setFilters} />
      <div className="space-y-4 border-t border-cohere-card-border/60 pt-4">
        {/* A failed refresh keeps the cached page, also an empty one. Say that it can be out of date. */}
        {error !== undefined && page && (
          <ErrorState
            size="sm"
            title="Could not refresh the list"
            description="The results below can be out of date."
            onRetry={retry}
            retryLabel="Refresh list"
          />
        )}
        {results}
      </div>
      {page && (page.items.length > 0 || pager.canPrev) && (
        <CursorPager
          hasMore={page.has_more}
          nextCursor={page.next_cursor}
          canPrev={pager.canPrev}
          onNext={() => pager.next(page.next_cursor)}
          onPrev={pager.prev}
          loading={isFetching}
        />
      )}
    </Card>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tour jobs"
        description="AI jobs of all 360 Tours users: status, timing, attempts, credits, GPU cost and errors. The list updates every 15 seconds."
        icon={Cpu}
        badge={page ? `${page.items.length} on this page` : undefined}
        actions={
          <Button variant="outline" onClick={retry} disabled={isFetching} className="gap-2 rounded-cohere-pill">
            <RefreshCw className={cn('h-4 w-4', isFetching && 'motion-safe:animate-spin')} aria-hidden />
            Refresh
          </Button>
        }
      />
      {prefersReducedMotion ? body : (
        <FadeContent container="#main-content" threshold={0} duration={600}>
          {body}
        </FadeContent>
      )}
      <TourJobDetailDialog
        jobId={selectedJobId}
        onOpenChange={(open) => {
          if (!open) setSelectedJobId(null)
        }}
      />
    </div>
  )
}

export default TourJobsPage
