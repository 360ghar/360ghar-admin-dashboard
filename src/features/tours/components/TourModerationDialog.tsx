import { Review } from './RestrictedPreview'
import { useGetTourPreviewQuery } from '../api/toursAdminApi'
import { useAppSelector } from '@/hooks/redux'
import { useId, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FormRootError } from '@/components/ui/form-root-error'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/errors'
import { applyServerValidation } from '@/lib/formErrors'
import type { AdminTourModerationItem, TourModerationAction } from '@/types/tours'
import { useModerateTourMutation } from '../api/toursAdminApi'
import { TOUR_MODERATION_ACTION_LABELS } from '../constants'
import {
  MODERATION_NOTE_MAX,
  toTourModerationRequest,
  tourModerationSchema,
  type TourModerationFormInput,
  type TourModerationFormValues,
} from '../validations'
import { TOUR_MODERATION_ACTION_VARIANTS } from './TourModerationCard'

/** What each action does on the public paths (`app/services/tour/moderation.py`). */
const ACTION_EFFECTS: Record<TourModerationAction, string> = {
  approve: 'The public viewer, share links and the property page can show the tour again.',
  reject: 'The public viewer, share links and the property page hide the tour. The owner still sees it.',
  flag: 'The tour is hidden on public paths until an admin approves it. The owner still sees it.',
}

const DONE_TITLES: Record<TourModerationAction, string> = {
  approve: 'Tour approved',
  reject: 'Tour rejected',
  flag: 'Tour flagged',
}

/** The server can send a 422 for these fields. Other fields go to the root error. */
const KNOWN_FIELDS = ['note'] as const

export interface TourModerationDialogProps {
  item: AdminTourModerationItem
  /** Set by the button that opened the dialog. */
  action: TourModerationAction
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Approve, reject or flag one tour (`POST /admin/tours/{tour_id}/moderation`). Reject and flag need a
 * reason of 3 to 1000 characters. The page mounts a new dialog for each open, so the form always starts empty.
 */
export function TourModerationDialog({ item, action, open, onOpenChange }: TourModerationDialogProps) {
  const noteId = useId()
  const { toast } = useToast()
  const [moderateTour, { isLoading }] = useModerateTourMutation()
  const form = useForm<TourModerationFormInput, unknown, TourModerationFormValues>({
    resolver: zodResolver(tourModerationSchema),
    defaultValues: { action, note: '' },
  })
  const { errors, isSubmitting } = form.formState
  const preview = useGetTourPreviewQuery(item.tour_id, { skip: !open || action !== 'approve' })
  const revision = preview.currentData?.review_revision
  const session = useAppSelector(state => state.auth.sessionVersion)
  const [seen, setSeen] = useState<string | null>(null)
  const current = [revision, preview.requestId, session].join('/')
  const needsReview = action === 'approve' && (!revision || Boolean(preview.error) || preview.isFetching || seen !== current)
  const busy = isLoading || isSubmitting
  const noteRequired = action !== 'approve'
  const actionLabel = TOUR_MODERATION_ACTION_LABELS[action]

  const submit = async (values: TourModerationFormValues) => {
    form.clearErrors()
    try {
      if (needsReview) return
      const body = toTourModerationRequest(values)
      if (action === 'approve') body.expected_review_revision = revision
      await moderateTour({ tourId: item.tour_id, body }).unwrap()
      toast({ title: DONE_TITLES[action], description: item.title })
      onOpenChange(false)
    } catch (error) {
      if (action === 'approve') {
        setSeen(null)
        if (preview.refetch) void preview.refetch()
      }
      // The mutation also invalidates the list on an error, so a deleted tour (404) leaves the queue.
      applyServerValidation(error, form.setError, { knownFields: KNOWN_FIELDS, fallback: 'Could not save the action.' })
      toast({ title: 'Could not moderate the tour', description: getErrorMessage(error, 'Try again.'), variant: 'destructive' })
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy || next) onOpenChange(next) }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{actionLabel} tour</DialogTitle>
          <DialogDescription>
            <span className="block break-words font-medium text-foreground">{item.title}</span>
            <span className="mt-1 block">{ACTION_EFFECTS[action]}</span>
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void form.handleSubmit(submit)(event)} className="space-y-4" noValidate>
          {open && action === 'approve' && <Review id={item.tour_id} onComplete={setSeen} />}
          <FormRootError form={form} />
          <div className="space-y-1.5">
            <Label htmlFor={noteId}>{noteRequired ? 'Reason' : 'Note (optional)'}</Label>
            <Textarea
              id={noteId}
              rows={4}
              maxLength={MODERATION_NOTE_MAX}
              placeholder={noteRequired ? 'Why? 3 to 1000 characters.' : 'An empty note clears the earlier reason.'}
              aria-invalid={errors.note ? true : undefined}
              aria-required={noteRequired || undefined}
              {...form.register('note')}
            />
            {errors.note && <p className="text-sm text-destructive">{errors.note.message}</p>}
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" variant={TOUR_MODERATION_ACTION_VARIANTS[action]} disabled={busy || needsReview}>
              {busy ? 'Saving…' : actionLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default TourModerationDialog
