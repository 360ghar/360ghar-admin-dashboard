import { useId } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FormRootError } from '@/components/ui/form-root-error'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/errors'
import { applyServerValidation } from '@/lib/formErrors'
import type { CreditLedgerEntry } from '@/types/tours'
import { useAdjustTourCreditsMutation } from '../api/toursAdminApi'
import { formatSignedCredits } from '../lib/credits'
import {
  ADJUST_NOTE_MAX,
  tourCreditAdjustSchema,
  type TourCreditAdjustFormInput,
  type TourCreditAdjustFormValues,
} from '../validations'

export interface TourCreditAdjustFormProps {
  userId: number
  /** Gets the ledger row that the API wrote. */
  onAdjusted: (entry: CreditLedgerEntry) => void
}

const KNOWN_FIELDS = ['delta', 'note'] as const
const EMPTY_VALUES: TourCreditAdjustFormInput = { delta: '', note: '' }

/**
 * Add or take away credits in the current UTC month (`POST /admin/tours/credits/{user_id}/adjust`).
 * The note is the reason. The balance can go below 0.
 */
export function TourCreditAdjustForm({ userId, onAdjusted }: TourCreditAdjustFormProps) {
  const formId = useId()
  const deltaId = `${formId}-delta`
  const noteId = `${formId}-note`
  const deltaErrorId = `${deltaId}-error`
  const noteErrorId = `${noteId}-error`
  const { toast } = useToast()
  const [adjustTourCredits, { isLoading }] = useAdjustTourCreditsMutation()
  const form = useForm<TourCreditAdjustFormInput, unknown, TourCreditAdjustFormValues>({
    resolver: zodResolver(tourCreditAdjustSchema),
    defaultValues: EMPTY_VALUES,
  })
  const { errors, isSubmitting } = form.formState
  // The POST is not idempotent: a second click while the first call runs writes a second ledger row.
  const busy = isLoading || isSubmitting

  const submit = async (body: TourCreditAdjustFormValues) => {
    form.clearErrors()
    // The inputs stay open during the request. Keep a value that the admin types before the request ends, and clear
    // each field that still has the sent value, so the next submit cannot send the same delta again by accident.
    const sent = form.getValues()
    try {
      const entry = await adjustTourCredits({ userId, body }).unwrap()
      onAdjusted(entry)
      toast({ title: 'Credits adjusted', description: `${formatSignedCredits(entry.delta)} credits for user #${userId}.` })
      const now = form.getValues()
      if (now.delta === sent.delta && now.note === sent.note) form.reset(EMPTY_VALUES)
      else if (now.delta === sent.delta) form.setValue('delta', EMPTY_VALUES.delta)
      else if (now.note === sent.note) form.setValue('note', EMPTY_VALUES.note)
    } catch (error) {
      applyServerValidation(error, form.setError, { knownFields: KNOWN_FIELDS, fallback: 'Could not adjust the credits.' })
      toast({ title: 'Could not adjust the credits', description: getErrorMessage(error, 'Try again.'), variant: 'destructive' })
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Adjust credits</CardTitle>
        <CardDescription>
          Add credits with a positive number. Take credits away with a negative number. The change applies to this month now.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(event) => void form.handleSubmit(submit)(event)} className="space-y-4" noValidate>
          <FormRootError form={form} />
          <div className="space-y-1.5">
            <Label htmlFor={deltaId}>Credits to add or take away</Label>
            {/* A text input: the iOS numeric keypad has no minus key. The schema checks the number. */}
            <Input
              id={deltaId}
              type="text"
              autoComplete="off"
              placeholder="50 or -10"
              aria-invalid={errors.delta ? true : undefined}
              aria-describedby={errors.delta ? deltaErrorId : undefined}
              aria-required
              {...form.register('delta')}
            />
            {errors.delta && <p id={deltaErrorId} className="text-sm text-destructive">{errors.delta.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={noteId}>Reason</Label>
            <Textarea
              id={noteId}
              rows={3}
              maxLength={ADJUST_NOTE_MAX}
              placeholder="For example: refund for a failed stitch"
              aria-invalid={errors.note ? true : undefined}
              aria-describedby={errors.note ? noteErrorId : undefined}
              aria-required
              {...form.register('note')}
            />
            {errors.note && <p id={noteErrorId} className="text-sm text-destructive">{errors.note.message}</p>}
          </div>
          <Button type="submit" disabled={busy} className="rounded-cohere-pill">
            {busy ? 'Saving…' : 'Adjust credits'}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

export default TourCreditAdjustForm
