import type { MouseEvent, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { formatDateTime, formatDurationSeconds, formatNumber, formatUsd } from '@/lib/format'
import { getTourJobStatusColor } from '@/lib/statusColors'
import type { AdminAIJob } from '@/types/tours'
import { TOUR_JOB_QUEUE_LABELS, TOUR_JOB_STATUS_LABELS, tourJobTypeLabel } from '../constants'

const EMPTY = '—'
/** The table and the card show the start of the error. The detail dialog shows all of it. */
const ERROR_PREVIEW_LENGTH = 60
const SHORT_ID_LENGTH = 8

function truncateText(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

/** Page of the user's tour credits (`/tours/credits/:userId`). */
export const tourCreditsPath = (userId: number) => `/tours/credits/${userId}`

/** Clicks on a link or a button inside a row or a card do their own action. */
const isInnerControl = (event: MouseEvent) =>
  event.target instanceof Element && event.target.closest('button,a,input') !== null

function JobStatus({ job }: { job: AdminAIJob }) {
  return (
    <div className="min-w-[6rem] space-y-1">
      <Badge variant={getTourJobStatusColor(job.status)}>{TOUR_JOB_STATUS_LABELS[job.status] ?? job.status}</Badge>
      {job.status === 'processing' && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Progress
            value={job.progress}
            className="h-1.5 w-16"
            role="progressbar"
            aria-label="Job progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={job.progress}
          />
          <span>{job.progress}%</span>
        </div>
      )}
    </div>
  )
}

function JobType({ job }: { job: AdminAIJob }) {
  return (
    <div className="flex min-w-[9rem] flex-wrap items-center gap-1.5">
      <span className="font-medium">{tourJobTypeLabel(job.job_type)}</span>
      <Badge variant="outline">{TOUR_JOB_QUEUE_LABELS[job.queue] ?? job.queue}</Badge>
    </div>
  )
}

function GpuUsage({ job }: { job: AdminAIJob }) {
  if (job.gpu_seconds == null && job.gpu_cost_usd == null) return <span>{EMPTY}</span>
  return (
    <div className="whitespace-nowrap">
      <div>{formatDurationSeconds(job.gpu_seconds)}</div>
      <div className="text-xs text-muted-foreground">{formatUsd(job.gpu_cost_usd)}</div>
    </div>
  )
}

function JobError({ message }: { message: string | null | undefined }) {
  if (!message) return <span>{EMPTY}</span>
  return (
    <span className="block max-w-[16rem] break-words text-destructive" title={message}>
      {truncateText(message, ERROR_PREVIEW_LENGTH)}
    </span>
  )
}

function ShortId({ id }: { id: string | null | undefined }) {
  if (!id) return <span>{EMPTY}</span>
  return (
    <span className="font-mono text-xs" title={id}>
      {truncateText(id, SHORT_ID_LENGTH + 1)}
    </span>
  )
}

const attempts = (job: AdminAIJob) => `${job.attempts} / ${job.max_attempts}`

/** Columns of the tour jobs table. `onOpen` opens the detail dialog (the row click does the same). */
export function tourJobColumns(onOpen: (job: AdminAIJob) => void): ColumnDef<AdminAIJob>[] {
  return [
    {
      id: 'created_at',
      header: 'Created',
      cell: ({ row }) => <span className="whitespace-nowrap">{formatDateTime(row.original.created_at)}</span>,
    },
    { id: 'job_type', header: 'Type', cell: ({ row }) => <JobType job={row.original} /> },
    { id: 'status', header: 'Status', cell: ({ row }) => <JobStatus job={row.original} /> },
    {
      id: 'user',
      header: 'User',
      cell: ({ row }) => (
        <Link to={tourCreditsPath(row.original.user_id)} className="whitespace-nowrap underline-offset-4 hover:underline">
          #{row.original.user_id}
        </Link>
      ),
    },
    { id: 'tour', header: 'Tour', cell: ({ row }) => <ShortId id={row.original.tour_id} /> },
    { id: 'attempts', header: 'Attempts', cell: ({ row }) => <span className="whitespace-nowrap">{attempts(row.original)}</span> },
    { id: 'credits', header: 'Credits', cell: ({ row }) => formatNumber(row.original.cost_credits) },
    { id: 'wait', header: 'Wait', cell: ({ row }) => formatDurationSeconds(row.original.queue_wait_s) },
    { id: 'run', header: 'Run', cell: ({ row }) => formatDurationSeconds(row.original.run_s) },
    { id: 'gpu', header: 'GPU', cell: ({ row }) => <GpuUsage job={row.original} /> },
    { id: 'error', header: 'Error', cell: ({ row }) => <JobError message={row.original.error_message} /> },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <Button variant="outline" size="sm" onClick={() => onOpen(row.original)} aria-label={`Details of job ${row.original.id}`}>
          Details
        </Button>
      ),
    },
  ]
}

function CardLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <div className="min-w-0 text-right">{children}</div>
    </div>
  )
}

/** Mobile card of one job (`mobileCardRender`). The card click opens the detail dialog. */
export function TourJobCard({ job, onOpen }: { job: AdminAIJob; onOpen: (job: AdminAIJob) => void }) {
  return (
    <Card
      className="cursor-pointer space-y-3 p-4 transition-colors hover:bg-muted/50"
      onClick={(event) => {
        if (!isInnerControl(event)) onOpen(job)
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <JobType job={job} />
        <JobStatus job={job} />
      </div>
      <div className="space-y-1.5 text-sm">
        <CardLine label="Created">{formatDateTime(job.created_at)}</CardLine>
        <CardLine label="User">
          <Link to={tourCreditsPath(job.user_id)} className="underline-offset-4 hover:underline">#{job.user_id}</Link>
        </CardLine>
        <CardLine label="Tour"><ShortId id={job.tour_id} /></CardLine>
        <CardLine label="Attempts">{attempts(job)}</CardLine>
        <CardLine label="Credits">{formatNumber(job.cost_credits)}</CardLine>
        <CardLine label="Wait / run">
          {formatDurationSeconds(job.queue_wait_s)} / {formatDurationSeconds(job.run_s)}
        </CardLine>
        <CardLine label="GPU"><GpuUsage job={job} /></CardLine>
        <CardLine label="Error"><JobError message={job.error_message} /></CardLine>
      </div>
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={() => onOpen(job)} aria-label={`Details of job ${job.id}`}>
          Details
        </Button>
      </div>
    </Card>
  )
}
