import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ErrorState } from '@/components/ui/error-state'
import { LoadingState } from '@/components/ui/loading-state'
import { formatDateTime, formatDurationSeconds, formatNumber, formatUsd } from '@/lib/format'
import { getTourJobStatusColor } from '@/lib/statusColors'
import type { AdminAIJob } from '@/types/tours'
import { useGetTourJobQuery } from '../api/toursAdminApi'
import { TOUR_JOB_QUEUE_LABELS, TOUR_JOB_STATUS_LABELS, tourJobTypeLabel } from '../constants'
import { tourCreditsPath } from './tourJobColumns'

const EMPTY = '—'

/** The same interval as the jobs list (D7). The dialog polls only while the job can still change. */
export const TOUR_JOB_DETAIL_POLLING_MS = 15_000

/** A job that the worker can still change. Completed, failed and cancelled jobs are final. */
function isActiveJob(job: AdminAIJob | undefined): boolean {
  return job?.status === 'pending' || job?.status === 'processing'
}

export interface TourJobDetailDialogProps {
  /** Id of the job to show. Null closes the dialog. */
  jobId: string | null
  onOpenChange: (open: boolean) => void
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm">{children}</dd>
    </div>
  )
}

const text = (value: string | null | undefined) => (value ? value : EMPTY)

function JobFields({ job }: { job: AdminAIJob }) {
  const label = tourJobTypeLabel(job.job_type)
  return (
    <div className="space-y-4">
      <dl className="grid gap-3 sm:grid-cols-2">
        <Field label="Job id" wide><span className="font-mono text-xs">{job.id}</span></Field>
        <Field label="Type">
          {label}
          {label !== job.job_type && <span className="ml-1 font-mono text-xs text-muted-foreground">({job.job_type})</span>}
        </Field>
        <Field label="Queue">{TOUR_JOB_QUEUE_LABELS[job.queue] ?? job.queue}</Field>
        <Field label="Status">
          <Badge variant={getTourJobStatusColor(job.status)}>{TOUR_JOB_STATUS_LABELS[job.status] ?? job.status}</Badge>
          <span className="ml-2 text-xs text-muted-foreground">{job.progress}%</span>
        </Field>
        <Field label="User">
          <Link to={tourCreditsPath(job.user_id)} className="underline-offset-4 hover:underline">User #{job.user_id}</Link>
        </Field>
        <Field label="Tour"><span className="font-mono text-xs">{text(job.tour_id)}</span></Field>
        <Field label="Scene"><span className="font-mono text-xs">{text(job.scene_id)}</span></Field>
        <Field label="Attempts">{job.attempts} / {job.max_attempts}</Field>
        <Field label="Credits">{formatNumber(job.cost_credits)}</Field>
        <Field label="Queue wait">{formatDurationSeconds(job.queue_wait_s)}</Field>
        <Field label="Run time">{formatDurationSeconds(job.run_s)}</Field>
        <Field label="GPU time">{formatDurationSeconds(job.gpu_seconds)}</Field>
        <Field label="GPU cost">{formatUsd(job.gpu_cost_usd)}</Field>
        <Field label="External id"><span className="font-mono text-xs">{text(job.external_id)}</span></Field>
        <Field label="Worker"><span className="font-mono text-xs">{text(job.locked_by)}</span></Field>
        <Field label="Created">{formatDateTime(job.created_at)}</Field>
        <Field label="Started">{formatDateTime(job.started_at)}</Field>
        <Field label="Completed">{formatDateTime(job.completed_at)}</Field>
        <Field label="Run after">{formatDateTime(job.run_after)}</Field>
        <Field label="Lease until">{formatDateTime(job.lease_until)}</Field>
        <Field label="Last heartbeat">{formatDateTime(job.heartbeat_at)}</Field>
      </dl>
      <div>
        <h3 className="text-xs text-muted-foreground">Error</h3>
        {job.error_message ? (
          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-cohere-sm border border-destructive/30 bg-destructive/5 p-3 font-mono text-xs">
            {job.error_message}
          </pre>
        ) : (
          <p className="mt-0.5 text-sm">No error</p>
        )}
      </div>
    </div>
  )
}

/**
 * All fields of one job. The admin API has no cancel or retry of a job (gap G2 of the plan).
 *
 * The dialog reads the job again each time it opens (the base API keeps a result for 60 s, and the list rows poll),
 * and it polls while the job is pending or processing, so it never shows an older state than the list row.
 */
export function TourJobDetailDialog({ jobId, onOpenChange }: TourJobDetailDialogProps) {
  // The polling interval depends on the job that this query returns, so it is state derived during render
  // (as in TourJobsFilters). A change of it makes RTK Query start or stop the polling.
  const [pollingInterval, setPollingInterval] = useState(0)
  // currentData: a new job id never shows the previous job while it loads.
  const { currentData: job, error, refetch } = useGetTourJobQuery(jobId ?? '', {
    skip: !jobId,
    refetchOnMountOrArgChange: true,
    pollingInterval,
    skipPollingIfUnfocused: true,
  })
  const nextPollingInterval = jobId && isActiveJob(job) ? TOUR_JOB_DETAIL_POLLING_MS : 0
  if (nextPollingInterval !== pollingInterval) setPollingInterval(nextPollingInterval)

  return (
    <Dialog open={jobId !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Tour job</DialogTitle>
          <DialogDescription>Only the job owner can cancel a job. The admin API has no cancel or retry.</DialogDescription>
        </DialogHeader>
        {error !== undefined && !job ? (
          <ErrorState title="Could not load the job" error={error} onRetry={() => { void refetch() }} />
        ) : job ? (
          <div className="space-y-4">
            {/* A failed poll or reopen keeps the cached job. Say that it can be out of date. */}
            {error !== undefined && (
              <p role="alert" className="text-sm text-destructive">
                Could not refresh the job. The details below can be out of date.{' '}
                <Button variant="link" size="sm" className="h-auto p-0" onClick={() => { void refetch() }}>Retry</Button>
              </p>
            )}
            <JobFields job={job} />
          </div>
        ) : (
          <LoadingState type="detail" />
        )}
      </DialogContent>
    </Dialog>
  )
}

export default TourJobDetailDialog
