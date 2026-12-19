import { useId } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FormRootError } from '@/components/ui/form-root-error'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/errors'
import { applyServerValidation } from '@/lib/formErrors'
import { formatNumber } from '@/lib/format'
import type { AdminTourCreditSummary } from '@/types/tours'
import { useSetTourEntitlementMutation } from '../api/toursAdminApi'
import { TOUR_TIER_LABELS, TOUR_TIERS } from '../constants'
import {
  tourEntitlementSchema,
  type TourEntitlementFormInput,
  type TourEntitlementFormValues,
} from '../validations'

export interface TourEntitlementFormProps {
  userId: number
  /** The current credits of the user. The tier select starts at `summary.tier`. */
  summary: AdminTourCreditSummary
}

const KNOWN_FIELDS = ['tier', 'monthly_grant'] as const

export const ENTITLEMENT_HELP =
  "After you save, the tier no longer follows the user role. If the user already has this month's grant, the new grant starts next month. Use Adjust credits to give credits now."

/**
 * Set the tier and the monthly grant of a user (`PUT /admin/tours/entitlements/{user_id}`).
 * The grant input starts empty: the summary cannot tell a grant that an admin set from the tier default.
 */
export function TourEntitlementForm({ userId, summary }: TourEntitlementFormProps) {
  const formId = useId()
  const tierId = `${formId}-tier`
  const grantId = `${formId}-grant`
  const helpId = `${formId}-help`
  const { toast } = useToast()
  const [setTourEntitlement, { isLoading }] = useSetTourEntitlementMutation()
  const form = useForm<TourEntitlementFormInput, unknown, TourEntitlementFormValues>({
    resolver: zodResolver(tourEntitlementSchema),
    defaultValues: { tier: summary.tier, monthly_grant: '' },
  })
  const { errors, isSubmitting } = form.formState
  const busy = isLoading || isSubmitting

  const submit = async (body: TourEntitlementFormValues) => {
    form.clearErrors()
    try {
      const saved = await setTourEntitlement({ userId, body }).unwrap()
      const grant = saved.monthly_grant == null ? 'the tier default grant' : `${formatNumber(saved.monthly_grant)} credits a month`
      toast({ title: 'Tier saved', description: `User #${userId} is on ${TOUR_TIER_LABELS[saved.tier] ?? saved.tier} with ${grant}.` })
    } catch (error) {
      applyServerValidation(error, form.setError, { knownFields: KNOWN_FIELDS, fallback: 'Could not save the tier.' })
      toast({ title: 'Could not save the tier', description: getErrorMessage(error, 'Try again.'), variant: 'destructive' })
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Tier and monthly grant</CardTitle>
        <CardDescription id={helpId}>{ENTITLEMENT_HELP}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(event) => void form.handleSubmit(submit)(event)} className="space-y-4" aria-describedby={helpId} noValidate>
          <FormRootError form={form} />
          <div className="space-y-1.5">
            <Label htmlFor={tierId}>Tier</Label>
            <Controller
              control={form.control}
              name="tier"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id={tierId} aria-label="Tier" aria-invalid={errors.tier ? true : undefined} onBlur={field.onBlur}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TOUR_TIERS.map((tier) => (
                      <SelectItem key={tier} value={tier}>{TOUR_TIER_LABELS[tier]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.tier && <p className="text-sm text-destructive">{errors.tier.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={grantId}>Monthly grant</Label>
            <Input
              id={grantId}
              type="text"
              autoComplete="off"
              placeholder="Tier default"
              aria-invalid={errors.monthly_grant ? true : undefined}
              aria-describedby={`${grantId}-hint`}
              {...form.register('monthly_grant')}
            />
            <p id={`${grantId}-hint`} className="text-xs text-muted-foreground">
              Credits each month. Leave it empty to use the tier default.
            </p>
            {errors.monthly_grant && <p className="text-sm text-destructive">{errors.monthly_grant.message}</p>}
          </div>
          <Button type="submit" disabled={busy} className="rounded-cohere-pill">
            {busy ? 'Saving…' : 'Save tier'}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

export default TourEntitlementForm
