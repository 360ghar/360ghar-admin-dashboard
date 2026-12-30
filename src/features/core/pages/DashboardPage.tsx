import { Suspense, lazy } from 'react'
import { Recent, Summary } from '@/features/operations/Recent'
import { NeedsAttention, Overview } from '@/features/customers/Insights'
import { useUserRole } from '@/hooks/useUserRole'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { AdminKpis, AgentKpis } from '@/features/core/components/dashboard/DashboardKpis'
import { BusinessMetrics } from '@/features/core/components/dashboard/BusinessMetrics'
import { RecentActivityCard } from '@/features/core/components/dashboard/RecentActivityCard'
import { QuickActions } from '@/features/core/components/dashboard/QuickActions'
import { useDashboardData } from '@/features/core/hooks/useDashboardData'
import ErrorBoundary from '@/components/common/ErrorBoundary'
import SplitText from '@/components/reactbits/SplitText'
import { Skeleton } from '@/components/ui/skeleton'

// The chart library is a quarter of this page's download and sits below the fold: the numbers do not wait for it.
const charts = () => import('@/features/core/components/dashboard/DashboardCharts')
const ActivityTrendCard = lazy(() => charts().then((m) => ({ default: m.ActivityTrendCard })))
const PropertyStatusCard = lazy(() => charts().then((m) => ({ default: m.PropertyStatusCard })))

const DashboardPage = () => {
  const { user, role } = useUserRole()
  const pageTitle = role === 'agent' ? 'Agent Dashboard' : 'Admin Dashboard'
  useDocumentTitle(pageTitle)
  const prefersReducedMotion = usePrefersReducedMotion()
  const {
    trend, feed, metrics, statusBreakdown, isLoading, isError, isPartialError,
    isTrendLoading, isTrendError, isTrendPartialError,
    isMetricsLoading, isMetricsError, refetchActivity, refetchTrend, refetchMetrics,
  } = useDashboardData()

  return (
    <ErrorBoundary>
      <div className="space-y-6">
        {/* Compact header — title and quick actions on one row so the KPIs start above the fold */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          {prefersReducedMotion ? (
            <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{pageTitle}</h1>
          ) : (
            <SplitText
              text={pageTitle}
              tag="h1"
              splitType="words, chars"
              delay={14}
              duration={0.8}
              threshold={0}
              rootMargin="0px"
              className="text-2xl font-semibold tracking-tight md:text-3xl"
            />
          )}
          <QuickActions role={role} />
        </div>

        <Summary />
        {role === 'admin' && <NeedsAttention />}
        <Recent assigned={role === 'agent'} />
        {role === 'admin' && <Overview />}
        {role === 'agent' ? <AgentKpis agentId={user?.agent_id} /> : <AdminKpis />}

        {role !== 'agent' && (
          <BusinessMetrics metrics={metrics} isLoading={isMetricsLoading} isError={isMetricsError} onRetry={refetchMetrics} />
        )}

        <ErrorBoundary>
          <Suspense fallback={(
            <div className="grid gap-6 lg:grid-cols-3">
              <Skeleton className="h-[28rem] rounded-cohere-md lg:col-span-2" />
              <Skeleton className="h-[28rem] rounded-cohere-md" />
            </div>
          )}>
            <div className="grid gap-6 lg:grid-cols-3">
              <ActivityTrendCard
                className="lg:col-span-2"
                trend={trend}
                isLoading={isTrendLoading}
                isError={isTrendError}
                isPartialError={isTrendPartialError}
                onRetry={refetchTrend}
              />
              <PropertyStatusCard
                data={statusBreakdown.data}
                total={statusBreakdown.total}
                isLoading={statusBreakdown.isLoading}
                isError={statusBreakdown.isError}
                onRetry={statusBreakdown.refetch}
              />
            </div>
          </Suspense>
        </ErrorBoundary>

        <RecentActivityCard feed={feed} isLoading={isLoading} isError={isError} isPartialError={isPartialError} onRetry={refetchActivity} />
      </div>
    </ErrorBoundary>
  )
}

export default DashboardPage
