import { useEffect, useId, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Flag, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { FormRootError } from '@/components/ui/form-root-error'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { getErrorMessage, isApiError } from '@/lib/errors'
import { applyServerValidation } from '@/lib/formErrors'
import type { AdminTourModerationItem } from '@/types/tours'
import { useModerateTourMutation } from '../api/toursAdminApi'
import {
  MODERATION_NOTE_MAX,
  tourModerateByIdSchema,
  type TourModerateByIdFormInput,
  type TourModerateByIdFormValues,
} from '../validations'
import { TOUR_MODERATION_ACTION_VARIANTS } from './TourModerationCard'

/** Approve is not offered: a tour that needs approval is in the Flagged or Rejected tab. */
type ByIdAction = 'flag' | 'reject'

const ACTIONS: { action: ByIdAction; label: string; icon: typeof Flag }[] = [
  { action: 'flag', label: 'Flag tour', icon: Flag },
  { action: 'reject', label: 'Reject tour', icon: XCircle },
]

const DONE_TITLES: Record<ByIdAction, string> = {
  flag: 'Tour flagged',
  reject: 'Tour rejected',
}

/** The server can send a 422 for these fields. Other fields go to the root error. */
const KNOWN_FIELDS = ['note'] as const
const EMPTY_VALUES: TourModerateByIdFormInput = { tour_id: '', note: '' }
const NOT_FOUND_MESSAGE = 'No tour has this id, or the tour is deleted.'

export interface TourModerateByIdFormProps {
  /** Gets the tour that the API saved. */
  onModerated?: (item: AdminTourModerationItem) => void
}

/**
 * Flag or reject a tour by its id (`POST /admin/tours/{tour_id}/moderation`). A tour that no admin reviewed has
 * the status "not reviewed", so it is in no tab of the queue. In P0 nothing flags tours automatically, so this
 * form is the only way to hide such a tour.
 */
export function TourModerateByIdForm({ onModerated }: TourModerateByIdFormProps) {
  const formId = useId()
  const tourIdId = `${formId}-tour-id`
  const noteId = `${formId}-note`
  const tourIdErrorId = `${tourIdId}-error`
  const noteErrorId = `${noteId}-error`
  const { toast } = useToast()
  const [moderateTour, { isLoading }] = useModerateTourMutation()
  const [lastAction, setLastAction] = useState<ByIdAction | null>(null)
  const form = useForm<TourModerateByIdFormInput, unknown, TourModerateByIdFormValues>({
    resolver: zodResolver(tourModerateByIdSchema),
    defaultValues: EMPTY_VALUES,
  })
  const { errors, isSubmitting } = form.formState
  const busy = isLoading || isSubmitting
  // The request can end after a later render, for example after a tab change. Call the callback of that render,
  // so the page reads its current URL and not the URL of the click.
  const onModeratedRef = useRef(onModerated)
  useEffect(() => {
    onModeratedRef.current = onModerated
  }, [onModerated])

  const submit = async (values: TourModerateByIdFormValues, action: ByIdAction) => {
    form.clearErrors()
    // The inputs stay open during the request. Keep a value that the admin types before the request ends.
    const sent = form.getValues()
    try {
      const saved = await moderateTour({ tourId: values.tour_id, body: { action, note: values.note } }).unwrap()
      // The admin cannot see the tour before the action (gap G3), so the toast names the tour that changed.
      toast({ title: DONE_TITLES[action], description: `${saved.title} (${saved.tour_id})` })
      const now = form.getValues()
      if (now.tour_id === sent.tour_id && now.note === sent.note) form.reset(EMPTY_VALUES)
      onModeratedRef.current?.(saved)
    } catch (error) {
      if (isApiError(error) && error.status === 404) {
        form.setError('tour_id', { type: 'server', message: NOT_FOUND_MESSAGE })
      } else {
        applyServerValidation(error, form.setError, { knownFields: KNOWN_FIELDS, fallback: 'Could not save the action.' })
      }
      toast({ title: 'Could not moderate the tour', description: getErrorMessage(error, 'Try again.'), variant: 'destructive' })
    }
  }

  const run = (action: ByIdAction) => {
    setLastAction(action)
    void form.handleSubmit((values) => submit(values, action))()
  }

  return (
    <Card className="p-4 md:p-6">
      <form
        aria-labelledby={`${formId}-title`}
        onSubmit={(event) => event.preventDefault()}
        className="space-y-4"
        noValidate
      >
        <div className="space-y-1">
          <h2 id={`${formId}-title`} className="text-base font-semibold">Flag or reject a tour by id</h2>
          <p className="text-sm text-muted-foreground">
            A tour that no admin reviewed is in no tab. Enter its id to hide it on public paths.
          </p>
        </div>
        <FormRootError form={form} />
        <div className="grid gap-4 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <div className="space-y-1.5">
            <Label htmlFor={tourIdId}>Tour id</Label>
            <Input
              id={tourIdId}
              autoComplete="off"
              spellCheck={false}
              placeholder="3f2b9c1e-…"
              className="font-mono"
              aria-invalid={errors.tour_id ? true : undefined}
              aria-describedby={errors.tour_id ? tourIdErrorId : undefined}
              aria-required
              {...form.register('tour_id')}
            />
            {errors.tour_id && <p id={tourIdErrorId} className="text-sm text-destructive">{errors.tour_id.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={noteId}>Reason</Label>
            <Textarea
              id={noteId}
              rows={2}
              maxLength={MODERATION_NOTE_MAX}
              placeholder="Why? 3 to 1000 characters."
              aria-invalid={errors.note ? true : undefined}
              aria-describedby={errors.note ? noteErrorId : undefined}
              aria-required
              {...form.register('note')}
            />
            {errors.note && <p id={noteErrorId} className="text-sm text-destructive">{errors.note.message}</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {ACTIONS.map(({ action, label, icon: Icon }) => (
            <Button
              key={action}
              type="button"
              variant={TOUR_MODERATION_ACTION_VARIANTS[action]}
              onClick={() => run(action)}
              disabled={busy}
              className="gap-2 rounded-cohere-pill"
            >
              <Icon className="h-4 w-4" aria-hidden />
              {busy && lastAction === action ? 'Saving…' : label}
            </Button>
          ))}
        </div>
      </form>
    </Card>
  )
}

export default TourModerateByIdForm
