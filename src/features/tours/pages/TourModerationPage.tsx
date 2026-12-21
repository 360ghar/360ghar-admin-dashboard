import { useCallback, useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import FadeContent from '@/components/reactbits/FadeContent'
import CursorPager from '@/components/ui/cursor-pager'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { LoadingState } from '@/components/ui/loading-state'
import { PageHeader } from '@/components/ui/page-header'
import { useCursorPagination } from '@/hooks/useCursorPagination'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { cn } from '@/lib/utils'
import type { AdminTourModerationItem, TourModerationAction } from '@/types/tours'
import { useListTourModerationQuery } from '../api/toursAdminApi'
import { TourModerateByIdForm } from '../components/TourModerateByIdForm'
import { TourModerationCard } from '../components/TourModerationCard'
import { TourModerationDialog } from '../components/TourModerationDialog'
import {
  TOUR_MODERATION_QUEUE_STATUSES,
  TOUR_MODERATION_STATUS_LABELS,
  TOURS_ADMIN_PAGE_SIZE,
} from '../constants'

type QueueStatus = (typeof TOUR_MODERATION_QUEUE_STATUSES)[number]

const DEFAULT_STATUS: QueueStatus = 'flagged'

/** A status of the queue tabs, else undefined. */
function findQueueStatus(value: string | null | undefined): QueueStatus | undefined {
  return TOUR_MODERATION_QUEUE_STATUSES.find((status) => status === value)
}

/** `?status=` of the queue. `none` and unknown values give `flagged` (D9). */
function parseQueueStatus(value: string | null): QueueStatus {
  return findQueueStatus(value) ?? DEFAULT_STATUS
}

const EMPTY_TITLES: Record<QueueStatus, string> = {
  flagged: 'No flagged tours to review',
  rejected: 'No rejected tours',
  approved: 'No approved tours',
}

const EMPTY_DESCRIPTIONS: Record<QueueStatus, string> = {
  flagged:
    'A tour that is flagged shows here until an admin approves or rejects it. To flag a tour that is not reviewed, enter its id above.',
  rejected: 'Rejected tours stay hidden on public paths. They show here so you can approve them later.',
  approved:
    'Moderation does not hide approved tours. Only a published tour that is not private shows on public paths. Approved tours show here so you can flag or reject them later.',
}

/** The dialog of one action. A new `serial` for each open mounts a new dialog, so the form starts empty. */
interface DialogState {
  item: AdminTourModerationItem
  action: TourModerationAction
  open: boolean
  serial: number
}

/** Review queue of flagged, rejected and approved tours (oldest action first). */
export function TourModerationPage() {
  const prefersReducedMotion = usePrefersReducedMotion()
  const tabsId = useId()
  const tabId = (value: QueueStatus) => `${tabsId}-tab-${value}`
  const panelId = `${tabsId}-panel`
  const [searchParams, setSearchParams] = useSearchParams()
  const status = parseQueueStatus(searchParams.get('status'))
  // The backend binds the cursor to the status, so a new tab starts again at page 1.
  const pager = useCursorPagination(status)
  const [dialog, setDialog] = useState<DialogState | null>(null)

  const { currentData: page, isFetching, error, refetch } = useListTourModerationQuery({
    status,
    cursor: pager.cursor,
    limit: TOURS_ADMIN_PAGE_SIZE,
  })

  const selectStatus = (next: QueueStatus) => {
    const params = new URLSearchParams(searchParams)
    params.set('status', next)
    setSearchParams(params, { replace: true })
  }
  // The tabs pattern of WAI-ARIA: the arrow keys, Home and End move the focus and select the tab.
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, value: QueueStatus) => {
    const statuses = TOUR_MODERATION_QUEUE_STATUSES
    const index = statuses.indexOf(value)
    const moves: Record<string, number> = {
      ArrowRight: (index + 1) % statuses.length,
      ArrowLeft: (index - 1 + statuses.length) % statuses.length,
      Home: 0,
      End: statuses.length - 1,
    }
    const nextIndex = moves[event.key]
    if (nextIndex === undefined) return
    event.preventDefault()
    const next = statuses[nextIndex]
    document.getElementById(tabId(next))?.focus()
    if (next !== status) selectStatus(next)
  }
  // After an action by id, show the tab that now holds the tour.
  const showTabOf = (item: AdminTourModerationItem) => {
    const next = findQueueStatus(item.moderation_status)
    if (next && next !== status) selectStatus(next)
  }
  const openAction = useCallback((item: AdminTourModerationItem, action: TourModerationAction) => {
    setDialog((previous) => ({ item, action, open: true, serial: (previous?.serial ?? 0) + 1 }))
  }, [])
  // Keep the item while the dialog closes, so the close animation still shows its text.
  const closeDialog = useCallback(() => setDialog((previous) => (previous ? { ...previous, open: false } : null)), [])
  const retry = () => { void refetch() }

  // Only the results change with the state. The header and the tabs stay mounted (D22).
  let results: ReactNode
  if (error !== undefined && !page) {
    results = <ErrorState title="Could not load the moderation queue" error={error} onRetry={retry} />
  } else if (!page) {
    results = <LoadingState type="cards" />
  } else if (page.items.length === 0 && pager.canPrev) {
    // A later page can be empty after an admin moderates its last tours. Earlier pages can still hold tours,
    // so this is not the empty state of the whole queue.
    results = (
      <EmptyState
        icon={<ShieldCheck className="h-12 w-12" />}
        title={`No more ${TOUR_MODERATION_STATUS_LABELS[status].toLowerCase()} tours on this page`}
        description="Earlier pages can still hold tours. Go to the first page to see them."
        action={{ label: 'Go to the first page', onClick: pager.reset, variant: 'outline' }}
      />
    )
  } else if (page.items.length === 0) {
    results = (
      <EmptyState
        icon={<ShieldCheck className="h-12 w-12" />}
        title={EMPTY_TITLES[status]}
        description={EMPTY_DESCRIPTIONS[status]}
      />
    )
  } else {
    const cards = (
      <div className="grid gap-4">
        {page.items.map((item) => (
          <TourModerationCard key={item.tour_id} item={item} onAction={openAction} />
        ))}
      </div>
    )
    results = prefersReducedMotion ? cards : (
      <FadeContent container="#main-content" threshold={0} duration={600}>
        {cards}
      </FadeContent>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tour moderation"
        description="Review flagged tours, then approve or reject them. Flagged and rejected tours are hidden on public paths. Only a tour that the public can see opens in the viewer."
        icon={ShieldCheck}
        badge={page ? `${page.items.length} on this page` : undefined}
      />

      <TourModerateByIdForm onModerated={showTabOf} />

      <div
        role="tablist"
        aria-label="Moderation status"
        className="inline-flex max-w-full overflow-x-auto rounded-cohere-pill border border-cohere-hairline p-1"
      >
        {TOUR_MODERATION_QUEUE_STATUSES.map((value) => {
          const active = value === status
          return (
            <button
              key={value}
              id={tabId(value)}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={panelId}
              tabIndex={active ? 0 : -1}
              onClick={() => { if (!active) selectStatus(value) }}
              onKeyDown={(event) => onTabKeyDown(event, value)}
              className={cn(
                'whitespace-nowrap rounded-cohere-pill px-4 py-1.5 text-sm font-medium transition-colors',
                active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {TOUR_MODERATION_STATUS_LABELS[value]}
            </button>
          )
        })}
      </div>

      <div role="tabpanel" id={panelId} aria-labelledby={tabId(status)} className="space-y-4">
        {/* A failed refresh keeps the cached page, also an empty one. Say that it can be out of date. */}
        {error !== undefined && page && (
          <ErrorState
            size="sm"
            title="Could not refresh the queue"
            description="The results below can be out of date."
            onRetry={retry}
            retryLabel="Refresh queue"
          />
        )}
        {results}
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
      </div>

      {dialog && (
        <TourModerationDialog
          key={dialog.serial}
          item={dialog.item}
          action={dialog.action}
          open={dialog.open}
          onOpenChange={(open) => { if (!open) closeDialog() }}
        />
      )}
    </div>
  )
}

export default TourModerationPage
