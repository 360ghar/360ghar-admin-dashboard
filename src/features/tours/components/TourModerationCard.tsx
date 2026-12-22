import { useId, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, ExternalLink, EyeOff, Flag, XCircle, type LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button, type ButtonProps } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDateTime, formatRelativeTime } from '@/lib/format'
import { getTourModerationStatusColor } from '@/lib/statusColors'
import type { AdminTourModerationItem, TourModerationAction } from '@/types/tours'
import {
  TOUR_MODERATION_ACTION_LABELS,
  TOUR_MODERATION_STATUS_LABELS,
  TOUR_STATUS_LABELS,
  TOUR_VISIBILITY_LABELS,
  isHiddenModerationStatus,
  tourModerationActionsFor,
  tourPreviewUnavailableReason,
  tourPreviewUrl,
} from '../constants'
import { tourCreditsPath } from './tourJobColumns'

/** Button style of each action. The card and the dialog use the same style. */
export const TOUR_MODERATION_ACTION_VARIANTS: Record<TourModerationAction, ButtonProps['variant']> = {
  approve: 'default',
  reject: 'destructive',
  flag: 'outline',
}

const ACTION_ICONS: Record<TourModerationAction, LucideIcon> = {
  approve: CheckCircle2,
  reject: XCircle,
  flag: Flag,
}

export interface TourModerationCardProps {
  item: AdminTourModerationItem
  /** Opens the moderation dialog with the action of the button. */
  onAction: (item: AdminTourModerationItem, action: TourModerationAction) => void
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words">{children}</dd>
    </div>
  )
}

/** When and by whom the last action was taken. `moderated_by` null means no admin did it (for example the system). */
function LastAction({ item }: { item: AdminTourModerationItem }) {
  if (!item.moderated_at) return <span className="text-muted-foreground">Not moderated yet</span>
  return (
    <>
      <time dateTime={item.moderated_at} title={formatDateTime(item.moderated_at)}>
        {formatRelativeTime(item.moderated_at, formatDateTime(item.moderated_at))}
      </time>
      {item.moderated_by != null && <span> by admin #{item.moderated_by}</span>}
    </>
  )
}

const linkClass = 'underline-offset-4 hover:underline'

/**
 * The viewer link, or a disabled control with the reason when the viewer would give "not found" (a hidden, draft,
 * archived or private tour). The admin API has no read path for a hidden tour yet (gap G3).
 */
function PreviewControl({ item }: { item: AdminTourModerationItem }) {
  const unavailable = tourPreviewUnavailableReason(item)
  if (unavailable) {
    return (
      <Button type="button" variant="outline" size="sm" disabled className="h-auto min-h-8 gap-1.5 whitespace-normal py-1.5 text-left">
        <EyeOff className="h-4 w-4" aria-hidden />
        {unavailable}
      </Button>
    )
  }
  return (
    <a
      href={tourPreviewUrl(item.tour_id)}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1.5 text-sm font-medium ${linkClass}`}
    >
      Open in viewer
      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
    </a>
  )
}

/** One tour of the moderation queue, with a preview link and a button for each action that changes its status. */
export function TourModerationCard({ item, onAction }: TourModerationCardProps) {
  const titleId = useId()
  const statusLabel = TOUR_MODERATION_STATUS_LABELS[item.moderation_status] ?? item.moderation_status

  return (
    <Card role="article" aria-labelledby={titleId} className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 id={titleId} className="break-words text-lg font-semibold">{item.title}</h3>
          <p className="break-all font-mono text-xs text-muted-foreground">{item.tour_id}</p>
        </div>
        <Badge variant={getTourModerationStatusColor(item.moderation_status)}>{statusLabel}</Badge>
      </div>

      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Owner">
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            <Link to={`/users/${item.user_id}`} className={linkClass}>User #{item.user_id}</Link>
            <Link to={tourCreditsPath(item.user_id)} className={linkClass}>Tour credits</Link>
          </span>
        </Field>
        <Field label="Tour status">{TOUR_STATUS_LABELS[item.status] ?? item.status}</Field>
        <Field label="Visibility">{TOUR_VISIBILITY_LABELS[item.visibility] ?? item.visibility}</Field>
        <Field label="Last action"><LastAction item={item} /></Field>
      </dl>

      {item.moderation_note && (
        <div className="rounded-cohere-sm border border-cohere-card-border/60 bg-muted/30 p-3 text-sm">
          <p className="text-xs text-muted-foreground">Reason</p>
          <p className="mt-0.5 whitespace-pre-wrap break-words">{item.moderation_note}</p>
        </div>
      )}

      {isHiddenModerationStatus(item.moderation_status) && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <EyeOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          The public viewer hides this tour until you approve it.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-cohere-card-border/60 pt-4">
        <PreviewControl item={item} />
        <div className="flex flex-wrap gap-2">
          {tourModerationActionsFor(item.moderation_status).map((action) => {
            const Icon = ACTION_ICONS[action]
            return (
              <Button
                key={action}
                size="sm"
                variant={TOUR_MODERATION_ACTION_VARIANTS[action]}
                aria-describedby={titleId}
                onClick={() => onAction(item, action)}
                className="gap-1.5"
              >
                <Icon className="h-4 w-4" aria-hidden />
                {TOUR_MODERATION_ACTION_LABELS[action]}
              </Button>
            )
          })}
        </div>
      </div>
    </Card>
  )
}

export default TourModerationCard
