import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Coins, Cpu } from 'lucide-react'
import FadeContent from '@/components/reactbits/FadeContent'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { LoadingState } from '@/components/ui/loading-state'
import { PageHeader, type PageBreadcrumb } from '@/components/ui/page-header'
import { useGetUserQuery } from '@/features/users/api/usersApi'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { isApiError } from '@/lib/errors'
import type { CreditLedgerEntry } from '@/types/tours'
import { useGetTourCreditsQuery } from '../api/toursAdminApi'
import { CreditLedgerPanel } from '../components/CreditLedgerPanel'
import { CreditSummaryCard } from '../components/CreditSummaryCard'
import { TourCreditAdjustForm } from '../components/TourCreditAdjustForm'
import { TourEntitlementForm } from '../components/TourEntitlementForm'
import { TourUserPicker, tourUserLabel } from '../components/TourUserPicker'
import { tourCreditsPath } from '../components/tourJobColumns'
import { parseUserIdParam, tourJobFiltersToSearchParams } from '../lib/jobFilters'

const TOUR_CREDITS_PATH = '/tours/credits'

/**
 * Crumbs of `/tours/credits/:userId`. The inferred crumbs would end with the page title ("Tour credits") again,
 * so the last crumb names the user id.
 */
const userCrumbs = (userId: number): PageBreadcrumb[] => [
  { label: 'Dashboard', to: '/dashboard' },
  { label: 'Tour Credits', to: TOUR_CREDITS_PATH },
  { label: `User #${userId}` },
]

/** The jobs list filtered to one user. The jobs filters live in the URL (D6). */
const tourJobsOfUserPath = (userId: number) => `/tours/jobs?${tourJobFiltersToSearchParams({ user_id: userId }).toString()}`

/**
 * Credits, tier and adjustments of one user. The page renders it with `key={userId}`, so the session
 * adjustments and both forms start again when the user changes.
 */
function TourCreditsDetail({ userId }: { userId: number }) {
  // Ledger rows that the adjust form wrote in this session, newest first. The API has no ledger list (gap G1).
  const [entries, setEntries] = useState<CreditLedgerEntry[]>([])
  const addEntry = useCallback((entry: CreditLedgerEntry) => setEntries((previous) => [entry, ...previous]), [])
  // currentData: a new user id never shows the credits of the previous user.
  const { currentData: summary, error, refetch, isFetching, startedTimeStamp } = useGetTourCreditsQuery(userId)
  // RTK Query keeps the result of the latest read only. When no read runs and the last read did not fail,
  // startedTimeStamp is the start of the read that gave the summary.
  const summaryReadAt = !isFetching && error === undefined ? startedTimeStamp : undefined
  const retry = () => { void refetch() }

  if (error !== undefined && !summary) {
    if (isApiError(error) && error.status === 404) {
      return (
        <ErrorState
          title="User not found"
          description={`No user has the id #${userId}. Find another user above.`}
        />
      )
    }
    return <ErrorState title="Could not load tour credits" error={error} onRetry={retry} />
  }
  if (!summary) return <LoadingState type="detail" />

  return (
    <div className="space-y-6">
      {/* The page has no polling and no Refresh button, so the notice offers the retry. */}
      {error !== undefined && (
        <ErrorState
          size="sm"
          title="Could not refresh the credits"
          description="The numbers below can be out of date."
          onRetry={retry}
          retryLabel="Refresh credits"
        />
      )}
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="xl:col-span-3">
          <CreditSummaryCard summary={summary} />
        </div>
        <div className="xl:col-span-2">
          <CreditLedgerPanel summary={summary} entries={entries} />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <TourEntitlementForm userId={userId} summary={summary} summaryReadAt={summaryReadAt} />
        <TourCreditAdjustForm userId={userId} onAdjusted={addEntry} />
      </div>
    </div>
  )
}

/** Find a user, then see and change the user's tour credits (`/tours/credits/:userId`). */
export function TourCreditsPage() {
  const prefersReducedMotion = usePrefersReducedMotion()
  const navigate = useNavigate()
  const { userId: userIdParam } = useParams()
  // A missing or bad id (for example `abc`) shows the picker only.
  const userId = parseUserIdParam(userIdParam)
  // The header only. A failed user read does not block the credits.
  const { currentData: user } = useGetUserQuery(userId ?? 0, { skip: userId === null })

  const pickUser = useCallback(
    (next: number | null) => { void navigate(next === null ? TOUR_CREDITS_PATH : tourCreditsPath(next)) },
    [navigate],
  )

  const userLine = userId === null ? null : user?.id === userId ? tourUserLabel(user) : `User #${userId}`

  const body = (
    <div className="space-y-6">
      <Card className="p-4 md:p-6">
        <div className="max-w-xl">
          <TourUserPicker value={userId} onChange={pickUser} label="User" id="tour-credits-user" />
        </div>
      </Card>
      {userId === null ? (
        <EmptyState
          icon={<Coins className="h-12 w-12" />}
          title="Find a user to see tour credits"
          description="Search by name or phone, or type a user id such as #123."
        />
      ) : (
        <TourCreditsDetail key={userId} userId={userId} />
      )}
    </div>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tour credits"
        description={userLine ?? 'Tier, monthly grant and credit use of one 360 Tours user.'}
        icon={Coins}
        breadcrumbs={userId === null ? undefined : userCrumbs(userId)}
        actions={
          userId !== null && (
            <Button variant="outline" asChild className="gap-2 rounded-cohere-pill">
              <Link to={tourJobsOfUserPath(userId)}>
                <Cpu className="h-4 w-4" aria-hidden />
                Jobs of this user
              </Link>
            </Button>
          )
        }
      />
      {prefersReducedMotion ? body : (
        <FadeContent container="#main-content" threshold={0} duration={600}>
          {body}
        </FadeContent>
      )}
    </div>
  )
}

export default TourCreditsPage
