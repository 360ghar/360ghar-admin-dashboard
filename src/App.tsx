import { Suspense, lazy, useEffect, type ComponentType } from 'react'
import type { Session } from '@supabase/auth-js'
import { Navigate, Route, Routes, matchRoutes } from 'react-router-dom'
import PrivateRoute from '@/features/auth/components/PrivateRoute'
import RoleBasedRoute from '@/features/auth/components/RoleBasedRoute'
import DashboardLayout from '@/components/layout/DashboardLayout'
import ErrorBoundary from '@/components/common/ErrorBoundary'
import { PageLoading } from '@/components/common/PageLoading'
import { useAppDispatch } from '@/hooks/redux'
import { endLeftOtpSession, readOtpAccount } from '@/features/auth/hooks/useOtpAccount'
import { clearCredentials, loadCachedProfile, setCredentials, setInitialized, setPendingSession } from '@/features/auth/slices/authSlice'
import { supabase } from '@/lib/supabase'
import { store } from '@/store'
import { fetchUserProfileWithStatus } from '@/lib/auth'
import { isLoginInProgress } from '@/lib/loginState'
import { STAFF_PROFILE_RECHECK_EVENT } from '@/lib/sessionEvents'
import { hasSavedSession } from '@/lib/storage'

const pages: { path: string; load: () => Promise<unknown> }[] = []

/** A page in its own file. */
function page<P>(path: string, load: () => Promise<{ default: ComponentType<P> }>) {
  pages.push({ path, load })
  return lazy(load)
}

const LoginPage = page('/login', () => import('@/features/auth/pages/LoginPage'))
const SignupPage = page('/signup', () => import('@/features/auth/pages/SignupPage'))
const AuthCallbackPage = page('/auth/callback', () => import('@/features/auth/pages/AuthCallbackPage'))
const ForgotPasswordPage = page('/forgot-password', () => import('@/features/auth/pages/ForgotPasswordPage'))
const Operations = page('/operations', () => import('@/features/operations/Workspace'))
const DashboardPage = page('/dashboard', () => import('@/features/core/pages/DashboardPage'))
const PropertiesPage = page('/properties/*', () => import('@/features/properties/pages/PropertiesPage'))
const Workspace = page('/crm', () => import('@/features/customers/Workspace'))
const UsersPage = page('/users/*', () => import('@/features/users/pages/UsersPage'))
const AgentsPage = page('/agents/*', () => import('@/features/agents/pages/AgentsPage'))
const VisitsPage = page('/visits/*', () => import('@/features/visits/pages/VisitsPage'))
const BookingsPage = page('/bookings/*', () => import('@/features/bookings/pages/BookingsPage'))
const AnalyticsPage = page('/analytics', () => import('@/features/core/pages/AnalyticsPage'))
const AccessDeniedPage = page('/access-denied', () => import('@/features/core/pages/AccessDeniedPage'))
const ProfilePage = page('/profile', () => import('@/features/core/pages/ProfilePage'))
const AgentProfilePage = page('/agents/me', () => import('@/features/agents/pages/AgentProfilePage'))
const UserPreferencesPage = page('/users/preferences', () => import('@/features/core/pages/UserPreferencesPage'))
const UserProfilePage = page('/users/profile', () => import('@/features/users/pages/UserProfilePage'))
const ModerationQueuePage = page('/flatmates/moderation', () => import('@/features/flatmates/pages/ModerationQueuePage'))
const ReportsReviewPage = page('/flatmates/reports', () => import('@/features/flatmates/pages/ReportsReviewPage'))
const BugReportsPage = page('/bug-reports', () => import('@/features/core/pages/BugReportsPage'))
const PagesManagementPage = page('/pages', () => import('@/features/core/pages/PagesManagementPage'))
const FaqsManagementPage = page('/faqs', () => import('@/features/core/pages/FaqsManagementPage'))
const AppUpdatesPage = page('/app-updates', () => import('@/features/core/pages/AppUpdatesPage'))
const BlogsPage = page('/blogs/*', () => import('@/features/blog/pages/BlogsPage'))
const CategoriesPage = page('/blogs/categories', () => import('@/features/blog/pages/categories/CategoriesPage'))
const TagsPage = page('/blogs/tags', () => import('@/features/blog/pages/tags/TagsPage'))
const NotificationsPage = page('/notifications', () => import('@/features/core/pages/NotificationsPage'))
const SwipePage = page('/swipes', () => import('@/features/swipes/pages/SwipePage'))
const NotFoundPage = lazy(() => import('@/features/core/pages/NotFoundPage'))

// 360 Tours admin
const TourJobsPage = page('/tours/jobs', () => import('@/features/tours/pages/TourJobsPage'))
const TourCreditsPage = page('/tours/credits/*', () => import('@/features/tours/pages/TourCreditsPage'))
const TourModerationPage = page('/tours/moderation', () => import('@/features/tours/pages/TourModerationPage'))

// Property Management (PM)
const PmDashboardPage = page('/pm/dashboard', () => import('@/features/pm/pages/PmDashboardPage'))
const PmOwnersPage = page('/pm/owners', () => import('@/features/pm/pages/PmOwnersPage'))
const PmOwnerDetailPage = page('/pm/owners/:ownerId', () => import('@/features/pm/pages/PmOwnerDetailPage'))
const PmPropertiesPage = page('/pm/properties', () => import('@/features/pm/pages/PmPropertiesPage'))
const PmPropertyDetailPage = page('/pm/properties/:propertyId', () => import('@/features/pm/pages/PmPropertyDetailPage'))
const PmApplicationsPage = page('/pm/applications', () => import('@/features/pm/pages/PmApplicationsPage'))
const PmApplicationDetailPage = page('/pm/applications/:applicationId', () => import('@/features/pm/pages/PmApplicationDetailPage'))
const PmLeasesPage = page('/pm/leases', () => import('@/features/pm/pages/PmLeasesPage'))
const PmLeaseDetailPage = page('/pm/leases/:leaseId', () => import('@/features/pm/pages/PmLeaseDetailPage'))
const PmRentLedgerPage = page('/pm/rent-ledger', () => import('@/features/pm/pages/PmRentLedgerPage'))
const PmExpensesPage = page('/pm/expenses', () => import('@/features/pm/pages/PmExpensesPage'))
const PmMaintenancePage = page('/pm/maintenance', () => import('@/features/pm/pages/PmMaintenancePage'))
const PmDocumentsPage = page('/pm/documents', () => import('@/features/pm/pages/PmDocumentsPage'))
const PmInspectionsPage = page('/pm/inspections', () => import('@/features/pm/pages/PmInspectionsPage'))
const PmInspectionDetailPage = page('/pm/inspections/:inspectionId', () => import('@/features/pm/pages/PmInspectionDetailPage'))
const PmReportsPage = page('/pm/reports', () => import('@/features/pm/pages/PmReportsPage'))
const PmAuditLogPage = page('/pm/audit', () => import('@/features/pm/pages/PmAuditLogPage'))

// The page the portal is opened on starts to download at once, beside the account check.
// React.lazy alone would ask for it only after that check. Without a saved session the check
// ends on the sign-in page, and another page would only slow that one down.
const { pathname } = window.location
const opened = matchRoutes(pages, pathname === '/' ? '/dashboard' : pathname)?.[0].route
if (hasSavedSession()) opened?.load().catch(() => undefined) // Rendering it reports the error.

function App() {
  const dispatch = useAppDispatch()

  useEffect(() => {
    if (!supabase) {
      dispatch(clearCredentials())
      dispatch(setInitialized(true))
      return
    }

    let isMounted = true
    let authEpoch = 0
    let lastVerifiedAt = 0
    let activeVerification: { key: string; promise: Promise<void> } | null = null
    const client = supabase

    // Another tab may show the new-password step for this session: its code alone must not log in here either.
    // An account that was already signed in here stays, and its rechecks go on.
    const waitsForPassword = (accountId: string) =>
      store.getState().auth.profileStatus !== 'verified' && readOtpAccount() === accountId

    const verifySession = async (session: Session, epoch: number) => {
      const accountId = session.user.id
      const { user, status } = await fetchUserProfileWithStatus(session.access_token, accountId)
      // The other tab stores its marker just after Supabase shares the session, so look again after the request.
      if (!isMounted || epoch !== authEpoch || waitsForPassword(accountId)) return
      const auth = store.getState().auth
      if (auth.accountId !== accountId || auth.token !== session.access_token) return

      if (user && user.is_active && (user.role === 'admin' || user.role === 'agent')) {
        dispatch(setCredentials({ token: session.access_token, user }))
        lastVerifiedAt = Date.now()
        return
      }

      // A backend denial is authoritative. Do not use a cached role for access.
      if (status === 401 || status === 403 || status === 404 || user) {
        dispatch(clearCredentials())
        try {
          const { data } = await client.auth.getSession()
          if (data.session?.user.id === accountId && data.session.access_token === session.access_token) {
            await client.auth.signOut({ scope: 'local' })
          }
        } catch {
          // Redux and API state were cleared before the remote sign-out attempt.
        }
        return
      }

      // An established session stays available during a temporary outage.
      // Access is removed only after the backend gives an authoritative answer.
      if (auth.profileStatus === 'verified' && (status === null || status >= 500)) return

      // A temporary failure keeps the Supabase session. The cached value is
      // only a display hint; protected routes remain closed until verification.
      dispatch(setPendingSession({
        token: session.access_token,
        accountId,
        cachedProfile: status === null || status >= 500 ? loadCachedProfile(accountId) : null,
        verifying: false,
      }))
    }

    const runVerification = (session: Session) => {
      // The login, signup and password pages verify the profile themselves, after the password step.
      if (isLoginInProgress.current || waitsForPassword(session.user.id)) return
      const key = `${session.user.id}:${session.access_token}`
      if (activeVerification?.key === key) return
      const promise = verifySession(session, ++authEpoch)
      activeVerification = { key, promise }
      void promise.finally(() => {
        if (activeVerification?.promise === promise) activeVerification = null
      })
    }

    const retryPendingSession = () => {
      void client.auth.getSession().then(({ data }) => {
        if (!isMounted) return
        const current = store.getState().auth
        if (!data.session) return
        if (current.profileStatus === 'verified') {
          if (current.accountId === data.session.user.id &&
              current.token === data.session.access_token &&
              Date.now() - lastVerifiedAt >= 60_000) runVerification(data.session)
          return
        }
        if (current.profileStatus !== 'pending' || current.accountId !== data.session.user.id) return
        dispatch(setPendingSession({
          token: data.session.access_token,
          accountId: data.session.user.id,
          cachedProfile: loadCachedProfile(data.session.user.id),
        }))
        runVerification(data.session)
      }).catch(() => {
        // Keep the pending session until a later retry.
      })
    }

    const recheckAfterPermissionFailure = () => {
      void client.auth.getSession().then(({ data }) => {
        if (!isMounted || !data.session) return
        const current = store.getState().auth
        if (current.profileStatus === 'verified' && current.accountId === data.session.user.id &&
            current.token === data.session.access_token) runVerification(data.session)
      }).catch(() => {
        // A later focus, reconnect, or token refresh retries verification.
      })
    }

    window.addEventListener('online', retryPendingSession)
    window.addEventListener('focus', retryPendingSession)
    window.addEventListener(STAFF_PROFILE_RECHECK_EVENT, recheckAfterPermissionFailure)

    const { data: { subscription } } = client.auth.onAuthStateChange(
      (event, session) => {
        if (!isMounted) return

        if (event === 'SIGNED_OUT') {
          authEpoch += 1
          activeVerification = null
          dispatch(clearCredentials())
          return
        }

        if (event === 'TOKEN_REFRESHED') {
          const { auth } = store.getState()
          if (!session?.access_token || auth.accountId !== session.user.id) return
          if (auth.user && auth.profileStatus === 'verified') {
            dispatch(setCredentials({ token: session.access_token, user: auth.user }))
            runVerification(session)
          } else if (auth.profileStatus === 'pending') {
            dispatch(setPendingSession({
              token: session.access_token,
              accountId: session.user.id,
              cachedProfile: auth.cachedProfile,
            }))
            runVerification(session)
          }
          return
        }

        if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') {
          if (event === 'INITIAL_SESSION') {
            dispatch(setInitialized(true))
            // The page was reloaded or closed on the new-password step, or another tab is still on it: the code alone must not log in.
            const otpAccountId = readOtpAccount()
            if (otpAccountId) {
              void endLeftOtpSession(otpAccountId)
              if (session?.user.id === otpAccountId) return
            }
          }
          if (!session?.access_token) {
            authEpoch += 1
            activeVerification = null
            dispatch(clearCredentials())
            return
          }

          const accountId = session.user.id
          const { auth } = store.getState()
          if (auth.accountId !== accountId) {
            authEpoch += 1
            activeVerification = null
            dispatch(setPendingSession({
              token: session.access_token,
              accountId,
              cachedProfile: loadCachedProfile(accountId),
            }))
          } else if (auth.profileStatus === 'pending' && auth.token !== session.access_token) {
            dispatch(setPendingSession({
              token: session.access_token,
              accountId,
              cachedProfile: auth.cachedProfile,
            }))
          }

          // The login flow verifies the profile itself. It may dispatch
          // credentials after this event, so do not start a second request.
          if (event === 'SIGNED_IN') {
            if (isLoginInProgress.current) {
              authEpoch += 1
              activeVerification = null
              return
            }
            const current = store.getState().auth
            if (current.accountId === accountId && current.profileStatus === 'verified') {
              if (current.token !== session.access_token && current.user) {
                dispatch(setCredentials({ token: session.access_token, user: current.user }))
              }
              runVerification(session)
              return
            }
          }
          runVerification(session)
        }
      }
    )

    return () => {
      isMounted = false
      window.removeEventListener('online', retryPendingSession)
      window.removeEventListener('focus', retryPendingSession)
      window.removeEventListener(STAFF_PROFILE_RECHECK_EVENT, recheckAfterPermissionFailure)
      subscription.unsubscribe()
    }
  }, [dispatch])

  return (
    <ErrorBoundary>
      <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/access-denied" element={<AccessDeniedPage />} />

          <Route element={<PrivateRoute />}>
            <Route element={<DashboardLayout />}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              {/* All users */}
              <Route path="/profile" element={<ErrorBoundary><ProfilePage /></ErrorBoundary>} />
              <Route path="/users/preferences" element={<ErrorBoundary><UserPreferencesPage /></ErrorBoundary>} />
              <Route path="/users/profile" element={<ErrorBoundary><UserProfilePage /></ErrorBoundary>} />

              {/* Staff-only (admin + agent) */}
              <Route element={<RoleBasedRoute allowedRoles={["admin", "agent"]} />}>
                <Route path="/dashboard" element={<ErrorBoundary><DashboardPage /></ErrorBoundary>} />
                <Route path="/operations" element={<ErrorBoundary><Operations /></ErrorBoundary>} />

                {/* PM Portal */}
                <Route path="/pm" element={<Navigate to="/pm/dashboard" replace />} />
                <Route path="/pm/dashboard" element={<ErrorBoundary><PmDashboardPage /></ErrorBoundary>} />
                <Route path="/pm/owners" element={<ErrorBoundary><PmOwnersPage /></ErrorBoundary>} />
                <Route path="/pm/owners/:ownerId" element={<ErrorBoundary><PmOwnerDetailPage /></ErrorBoundary>} />
                <Route path="/pm/properties" element={<ErrorBoundary><PmPropertiesPage /></ErrorBoundary>} />
                <Route path="/pm/properties/:propertyId" element={<ErrorBoundary><PmPropertyDetailPage /></ErrorBoundary>} />
                <Route path="/pm/applications" element={<ErrorBoundary><PmApplicationsPage /></ErrorBoundary>} />
                <Route path="/pm/applications/:applicationId" element={<ErrorBoundary><PmApplicationDetailPage /></ErrorBoundary>} />
                <Route path="/pm/leases" element={<ErrorBoundary><PmLeasesPage /></ErrorBoundary>} />
                <Route path="/pm/leases/:leaseId" element={<ErrorBoundary><PmLeaseDetailPage /></ErrorBoundary>} />
                <Route path="/pm/rent-ledger" element={<ErrorBoundary><PmRentLedgerPage /></ErrorBoundary>} />
                <Route path="/pm/expenses" element={<ErrorBoundary><PmExpensesPage /></ErrorBoundary>} />
                <Route path="/pm/maintenance" element={<ErrorBoundary><PmMaintenancePage /></ErrorBoundary>} />
                <Route path="/pm/documents" element={<ErrorBoundary><PmDocumentsPage /></ErrorBoundary>} />
                <Route path="/pm/inspections" element={<ErrorBoundary><PmInspectionsPage /></ErrorBoundary>} />
                <Route path="/pm/inspections/:inspectionId" element={<ErrorBoundary><PmInspectionDetailPage /></ErrorBoundary>} />
                <Route path="/pm/reports" element={<ErrorBoundary><PmReportsPage /></ErrorBoundary>} />

                <Route path="/properties" element={<ErrorBoundary><PropertiesPage /></ErrorBoundary>} />
                <Route path="/properties/new" element={<ErrorBoundary><PropertiesPage mode="create" /></ErrorBoundary>} />
                <Route path="/properties/:id" element={<ErrorBoundary><PropertiesPage mode="edit" /></ErrorBoundary>} />
                <Route path="/properties/:id/view" element={<ErrorBoundary><PropertiesPage mode="view" /></ErrorBoundary>} />
                <Route path="/users" element={<ErrorBoundary><UsersPage /></ErrorBoundary>} />
                <Route path="/users/:id" element={<ErrorBoundary><UsersPage mode="detail" /></ErrorBoundary>} />
                <Route path="/agents/me" element={<ErrorBoundary><AgentProfilePage /></ErrorBoundary>} />
                <Route path="/agents/dashboard" element={<Navigate to="/dashboard" replace />} />
                <Route path="/visits" element={<ErrorBoundary><VisitsPage /></ErrorBoundary>} />
                <Route path="/visits/new" element={<ErrorBoundary><VisitsPage mode="create" /></ErrorBoundary>} />
                <Route path="/visits/manage" element={<Navigate to="/visits?view=manage" replace />} />
                <Route path="/visits/:id" element={<ErrorBoundary><VisitsPage mode="detail" /></ErrorBoundary>} />
                <Route path="/bookings" element={<ErrorBoundary><BookingsPage /></ErrorBoundary>} />
                <Route path="/bookings/manage" element={<Navigate to="/bookings?view=manage" replace />} />
                <Route path="/bookings/:id" element={<ErrorBoundary><BookingsPage mode="detail" /></ErrorBoundary>} />
                <Route path="/swipes" element={<ErrorBoundary><SwipePage /></ErrorBoundary>} />

                {/* Admin-only nested */}
                <Route element={<RoleBasedRoute allowedRoles={["admin"]} />}>
                  <Route path="/agents" element={<ErrorBoundary><AgentsPage /></ErrorBoundary>} />
                  <Route path="/agents/new" element={<ErrorBoundary><AgentsPage mode="create" /></ErrorBoundary>} />
                  <Route path="/agents/:id" element={<ErrorBoundary><AgentsPage mode="edit" /></ErrorBoundary>} />
                  <Route path="/agents/:id/stats" element={<ErrorBoundary><AgentsPage mode="stats" /></ErrorBoundary>} />
                  <Route path="/crm" element={<ErrorBoundary><Workspace /></ErrorBoundary>} />
                  <Route path="/analytics" element={<ErrorBoundary><AnalyticsPage /></ErrorBoundary>} />
                  <Route path="/flatmates/moderation" element={<ErrorBoundary><ModerationQueuePage /></ErrorBoundary>} />
                  <Route path="/flatmates/reports" element={<ErrorBoundary><ReportsReviewPage /></ErrorBoundary>} />
                  <Route path="/bug-reports" element={<ErrorBoundary><BugReportsPage /></ErrorBoundary>} />
                  <Route path="/blogs" element={<ErrorBoundary><BlogsPage /></ErrorBoundary>} />
                  <Route path="/blogs/new" element={<ErrorBoundary><BlogsPage mode="create" /></ErrorBoundary>} />
                  <Route path="/blogs/:identifier" element={<ErrorBoundary><BlogsPage mode="detail" /></ErrorBoundary>} />
                  <Route path="/blogs/:identifier/edit" element={<ErrorBoundary><BlogsPage mode="edit" /></ErrorBoundary>} />
                  <Route path="/blogs/categories" element={<ErrorBoundary><CategoriesPage /></ErrorBoundary>} />
                  <Route path="/blogs/tags" element={<ErrorBoundary><TagsPage /></ErrorBoundary>} />
                  <Route path="/pages" element={<ErrorBoundary><PagesManagementPage /></ErrorBoundary>} />
                  <Route path="/faqs" element={<ErrorBoundary><FaqsManagementPage /></ErrorBoundary>} />
                  <Route path="/app-updates" element={<ErrorBoundary><AppUpdatesPage /></ErrorBoundary>} />
                  <Route path="/notifications" element={<ErrorBoundary><NotificationsPage /></ErrorBoundary>} />

                  {/* PM admin-only */}
                  <Route path="/pm/audit" element={<ErrorBoundary><PmAuditLogPage /></ErrorBoundary>} />

                  {/* 360 Tours admin */}
                  <Route path="/tours" element={<Navigate to="/tours/jobs" replace />} />
                  <Route path="/tours/jobs" element={<ErrorBoundary><TourJobsPage /></ErrorBoundary>} />
                  <Route path="/tours/credits" element={<ErrorBoundary><TourCreditsPage /></ErrorBoundary>} />
                  <Route path="/tours/credits/:userId" element={<ErrorBoundary><TourCreditsPage /></ErrorBoundary>} />
                  <Route path="/tours/moderation" element={<ErrorBoundary><TourModerationPage /></ErrorBoundary>} />
                </Route>
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  )
}

export default App
