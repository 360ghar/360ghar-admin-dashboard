import { readOrder } from '../lib/readOrder'
import { useId, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmAlertDialog } from '@/components/ui/confirm-alert-dialog'
import { FormRootError } from '@/components/ui/form-root-error'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/errors'
import { applyServerValidation } from '@/lib/formErrors'
import { formatNumber } from '@/lib/format'
import type { AdminTourCreditSummary, TourEntitlementResponse, TourTier } from '@/types/tours'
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
  /**
   * When the read that gave `summary` started (ms since the epoch). Undefined when it is not known: while a read runs,
   * after a failed read, or before the first read.
   */
  summaryReadAt?: number
}

const KNOWN_FIELDS = ['tier', 'monthly_grant'] as const

const ENTITLEMENT_HELP =
  "After you save, the tier no longer follows the user role. If the user already has this month's grant, the new grant starts next month. Use Adjust credits to give credits now."

/** The current grant: a number, or null for the default grant of `tier` (a save of an empty grant). */
type CurrentGrant = { grant: number | null; tier: TourTier }

/**
 * The confirm text before an empty grant is sent for a user whose entitlement an admin set. `granted_by` tells that an
 * admin set the tier, not that the admin typed a grant, so the text does not say that the current grant is a typed grant.
 * For a null grant the form does not know the number of the tier default, so the text gives no number.
 */
function defaultGrantWarning(userId: number, current: CurrentGrant, tier: TourEntitlementFormValues['tier']): string {
  const now =
    current.grant === null
      ? `The current grant is the default grant of the ${TOUR_TIER_LABELS[current.tier] ?? current.tier} tier. `
      : `The current grant is ${formatNumber(current.grant)} credits a month. ` +
        `It can be a grant that an admin typed or the default grant of the tier. `
  return (
    `An admin set the tier of user #${userId}. ${now}` +
    `An empty grant gives the default grant of the ${TOUR_TIER_LABELS[tier]} tier. ` +
    `To set a specific grant, select Cancel and type the number in Monthly grant.`
  )
}

/**
 * Set the tier and the monthly grant of a user (`PUT /admin/tours/entitlements/{user_id}`).
 * The grant input starts empty: the summary cannot tell a grant that an admin set from the tier default
 * (`summary.monthly_grant` is the effective grant). The hint shows the current grant. When an admin set the
 * entitlement before (`granted_by`, or a save in this form), an empty grant can remove a grant that an admin set, so
 * the form asks to confirm before it sends `monthly_grant: null`.
 */
export function TourEntitlementForm({ userId, summary, summaryReadAt }: TourEntitlementFormProps) {
  const formId = useId()
  const tierId = `${formId}-tier`
  const grantId = `${formId}-grant`
  const tierErrorId = `${tierId}-error`
  const grantHintId = `${grantId}-hint`
  const grantErrorId = `${grantId}-error`
  const helpId = `${formId}-help`
  const { toast } = useToast()
  const [setTourEntitlement, { isLoading }] = useSetTourEntitlementMutation()
  const form = useForm<TourEntitlementFormInput, unknown, TourEntitlementFormValues>({
    resolver: zodResolver(tourEntitlementSchema),
    defaultValues: { tier: summary.tier, monthly_grant: '' },
  })
  const { errors, isSubmitting } = form.formState
  const busy = isLoading || isSubmitting
  // The body that waits for the confirm step. It stays set while the dialog closes, so the text does not change.
  const [pendingDefault, setPendingDefault] = useState<TourEntitlementFormValues | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  // The last entitlement that this form saved, and when the server confirmed it. The refetch after the save can fail or still
  // run, and a read that started before the save can end after it: until then the confirm step reads the save. When a
  // read that started after the save gives the summary, the save is old and the form forgets it. RTK Query applies the
  // result of the latest read only, so no older read can follow, and a later read that runs or fails keeps that summary.
  const [saved, setSaved] = useState<{ entitlement: TourEntitlementResponse; savedAt: number } | null>(null)
  if (saved !== null && summaryReadAt !== undefined && summaryReadAt > saved.savedAt) setSaved(null)
  const lastSave = saved !== null && !(summaryReadAt !== undefined && summaryReadAt > saved.savedAt) ? saved.entitlement : null
  // A save in this form makes the entitlement admin-set, also when the response has no granted_by.
  const adminSet = summary.granted_by != null || lastSave !== null
  const current: CurrentGrant =
    lastSave !== null ? { grant: lastSave.monthly_grant ?? null, tier: lastSave.tier } : { grant: summary.monthly_grant, tier: summary.tier }

  /** Sends the body. On an error it marks the form, shows a toast and throws the error again. */
  const save = async (body: TourEntitlementFormValues) => {
    form.clearErrors()
    try {
      const result = await setTourEntitlement({ userId, body }).unwrap()
      setSaved({ entitlement: result, savedAt: result.savedAt ?? readOrder() })
      const grant = result.monthly_grant == null ? 'the tier default grant' : `${formatNumber(result.monthly_grant)} credits a month`
      toast({ title: 'Tier saved', description: `User #${userId} is on ${TOUR_TIER_LABELS[result.tier] ?? result.tier} with ${grant}.` })
    } catch (error) {
      applyServerValidation(error, form.setError, { knownFields: KNOWN_FIELDS, fallback: 'Could not save the tier.' })
      toast({ title: 'Could not save the tier', description: getErrorMessage(error, 'Try again.'), variant: 'destructive' })
      throw error
    }
  }

  const submit = async (body: TourEntitlementFormValues) => {
    if (adminSet && body.monthly_grant === null) {
      setPendingDefault(body)
      setConfirmOpen(true)
      return
    }
    // The form shows the error. Only the confirm dialog needs the throw.
    await save(body).catch(() => undefined)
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
                  <SelectTrigger
                    id={tierId}
                    aria-label="Tier"
                    aria-invalid={errors.tier ? true : undefined}
                    aria-describedby={errors.tier ? tierErrorId : undefined}
                    onBlur={field.onBlur}
                  >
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
            {errors.tier && <p id={tierErrorId} className="text-sm text-destructive">{errors.tier.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={grantId}>Monthly grant</Label>
            <Input
              id={grantId}
              type="text"
              autoComplete="off"
              placeholder="Tier default"
              aria-invalid={errors.monthly_grant ? true : undefined}
              aria-describedby={errors.monthly_grant ? `${grantHintId} ${grantErrorId}` : grantHintId}
              {...form.register('monthly_grant')}
            />
            <p id={grantHintId} className="text-xs text-muted-foreground">
              {`Current grant: ${formatNumber(summary.monthly_grant)} credits a month. Leave it empty to use the tier default.`}
            </p>
            {errors.monthly_grant && <p id={grantErrorId} className="text-sm text-destructive">{errors.monthly_grant.message}</p>}
          </div>
          <Button type="submit" disabled={busy} className="rounded-cohere-pill">
            {busy ? 'Saving…' : 'Save tier'}
          </Button>
        </form>
        <ConfirmAlertDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title="Use the tier default grant?"
          description={pendingDefault ? defaultGrantWarning(userId, current, pendingDefault.tier) : ''}
          confirmLabel="Use tier default"
          onConfirm={async () => {
            // A failed save throws, so the dialog stays open with the error and the admin can try again.
            if (pendingDefault) await save(pendingDefault)
          }}
        />
      </CardContent>
    </Card>
  )
}

export default TourEntitlementForm
