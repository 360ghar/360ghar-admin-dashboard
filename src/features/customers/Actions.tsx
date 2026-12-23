import { customerActionSchema, type CustomerActionForm } from './validations'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { useListAllAgentsQuery } from '@/features/agents/api/agentsApi'
import { useForm } from 'react-hook-form'
import { applyServerValidation } from '@/lib/formErrors'
import { FormRootError } from '@/components/ui/form-root-error'
import { getErrorMessage } from '@/lib/errors'
import { localInputToServerTimestamp } from '@/lib/dateTime'
import { useToast } from '@/hooks/use-toast'
import { customers, type Action, type Person } from './api'
import { field, stages, personName } from './shared'

const choices: Action['kind'][] = [
  'Note',
  'Task',
  'Stage',
  'Intent',
  'Tag',
  'Untag',
  'Assign',
  'Balance',
  'Notify',
  'Export',
  'Suspend',
  'Reactivate',
  'Revoke',
]
const labels: Partial<Record<Action['kind'], string>> = {
  Balance: 'Auto-assign unassigned customers',
  Assign: 'Assign or replace agent',
  Export: 'Download selected records',
  Notify: 'Send marketing notification',
  Stage: 'Change stage',
  Intent: 'Record stated intent',
  Task: 'Schedule follow-up',
  Complete: 'Complete task',
  Revoke: 'Revoke sessions',
}
function download(people: Person[]) {
  const content = people.map(({ id, full_name, stage, source, intent, city, agent, last_active, score }) => ({
    id,
    full_name,
    stage,
    source,
    intent,
    city,
    agent,
    last_active,
    score,
  }))
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }))
  link.download = 'customers.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
export function Actions({ people, task, done }: { people: Person[]; task?: number; done?: () => void }) {
  const [open, setOpen] = useState(false)
  const [kind, select] = useState<Action['kind']>(task ? 'Complete' : 'Note')
  const [run, status] = customers.useActMutation()
  const { toast } = useToast()
  const validation = useForm<CustomerActionForm>()
  const onFailure = (error: unknown) => {
    applyServerValidation(error, validation.setError, {
      knownFields: ['title', 'reason', 'due', 'value', 'agent', 'status', 'category', 'priority'],
    })
    toast({ title: getErrorMessage(error), variant: 'destructive' })
  }
  const agents = useListAllAgentsQuery({ include_inactive: false }, { skip: !open || kind !== 'Assign' })
  const options =
    kind === 'Stage'
      ? stages
      : kind === 'Intent'
        ? ['buy', 'rent', 'list', 'flatmate', 'pg', 'short_stay', 'manage', 'invest', 'explore']
        : null
  const access = customers.useCustomerAccessQuery()
  const permitted = choices.filter(
    (c) => access.data?.actions.includes(c) && (c !== 'Revoke' || people.length === 1),
  )
  if (access.isError)
    return (
      <Button size="sm" variant="outline" onClick={() => void access.refetch()}>
        Retry permissions
      </Button>
    )
  if (task ? !access.data?.actions.includes('Complete') : !permitted.length) return null
  const fixed = task
    ? String(task)
    : ['Balance', 'Suspend', 'Reactivate', 'Export', 'Revoke'].includes(kind)
      ? kind
      : null
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        validation.clearErrors()
        if (!status.isLoading) {
          setOpen(v)
          status.reset()
          select(task ? 'Complete' : permitted[0])
        }
      }}
    >
      <DialogTrigger asChild>
        <Button disabled={!people.length} size="sm" variant={task ? 'outline' : 'default'}>
          {task ? 'Complete' : people.length > 1 ? 'Actions (' + people.length + ')' : 'Actions'}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{labels[kind] ?? kind}</DialogTitle>
          <DialogDescription className="max-h-24 overflow-auto">
            {people.map((p) => personName(p) + ' (#' + p.id + ')').join(', ')}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (status.isLoading) return
            validation.clearErrors()
            const form = new FormData(e.currentTarget)
            const read = (key: string) => {
              const v = form.get(key)
              return typeof v === 'string' ? v.trim() : ''
            }
            const parsed = customerActionSchema.safeParse({
              value: fixed ?? read('value'),
              reason: read('reason'),
              due: kind === 'Task' ? localInputToServerTimestamp(read('due')) : null,
            })
            if (!parsed.success) {
              const issue = parsed.error.issues[0]
              validation.setError('root', { message: String(issue.path[0]) + ' · ' + issue.message })
              return
            }
            void (async () => {
              try {
                const result = await run({
                  ids: people.map((p) => p.id),
                  kind,
                  ...parsed.data,
                }).unwrap()
                if (kind !== 'Notify' && result.processed !== people.length) {
                  validation.setError('root', {
                    message:
                      'Only ' +
                      result.processed +
                      ' of ' +
                      people.length +
                      ' records were confirmed. Check the audit log before retrying.',
                  })
                  return
                }
                if (kind === 'Export') download(people)
                toast({
                  title:
                    kind === 'Notify'
                      ? result.processed + ' dispatches accepted. Delivery depends on consent.'
                      : 'Action recorded for ' + result.processed,
                })
                setOpen(false)
                done?.()
              } catch (error) {
                onFailure(error)
                return
              }
            })()
          }}
        >
          <FormRootError form={validation} />
          {Object.entries(validation.formState.errors).map(([name, error]) =>
            name !== 'root' && typeof error?.message === 'string' ? (
              <p role="alert" className="text-destructive" key={name}>
                {name} · {error.message}
              </p>
            ) : null,
          )}
          {!task && (
            <select
              aria-label="Action"
              disabled={status.isLoading}
              className={field}
              value={kind}
              onChange={(e) => {
                select(e.target.value as Action['kind'])
                status.reset()
              }}
            >
              {permitted.map((c) => (
                <option key={c} value={c}>
                  {labels[c] ?? c}
                </option>
              ))}
            </select>
          )}
          <div key={kind} className="grid gap-3">
            {kind === 'Task' && (
              <select
                aria-label="Task template"
                className={field}
                defaultValue=""
                onChange={(e) => {
                  const input = e.currentTarget.form?.elements.namedItem('value')
                  if (input instanceof HTMLTextAreaElement) input.value = e.target.value
                }}
              >
                <option value="">Custom follow-up</option>
                <option>Verify identity and review account deletion request</option>
                <option>Review personal data access request</option>
                <option>Review contact verification through the identity provider</option>
                <option>Call back about property requirements</option>
                <option>Check visit outcome</option>
              </select>
            )}
            {!fixed &&
              (kind === 'Assign' ? (
                <select className={field} required aria-label="Available agent" name="value">
                  <option value="">
                    {agents.isError ? 'Could not load agents' : 'Choose available agent'}
                  </option>
                  {agents.data
                    ?.filter((a) => a.is_available)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} #{a.id}
                      </option>
                    ))}
                </select>
              ) : options ? (
                <select className={field} name="value" aria-label={kind}>
                  {options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <textarea
                  className={field}
                  aria-label={kind}
                  name="value"
                  required
                  maxLength={kind.includes('tag') || kind === 'Tag' ? 40 : 500}
                  placeholder={kind === 'Notify' ? 'Message sent under the 360Ghar title' : kind + ' details'}
                />
              ))}
            {kind === 'Revoke' && (
              <p className="text-sm">
                Revoke refresh tokens on every device. Existing access tokens may remain valid until they
                expire.
              </p>
            )}
            {kind === 'Task' && (
              <label>
                Due in local time <input className={field} name="due" required type="datetime-local" />
              </label>
            )}
            <input
              className={field}
              name="reason"
              aria-label="Reason"
              placeholder="Reason for the audit log"
              required
              minLength={3}
              maxLength={240}
            />
            <label className="text-sm">
              <input type="checkbox" required /> I confirm this action for {people.length} selected
              customer(s).
            </label>
          </div>

          <Button
            variant={kind === 'Suspend' || kind === 'Revoke' ? 'destructive' : 'default'}
            disabled={status.isLoading}
          >
            {status.isLoading ? 'Processing…' : 'Confirm ' + (labels[kind] ?? kind).toLowerCase()}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
