import { operationSchema, type OperationForm } from './validations'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from '@/components/ui/dialog'
import { localInputToServerTimestamp } from '@/lib/dateTime'
import { useForm } from 'react-hook-form'
import { applyServerValidation } from '@/lib/formErrors'
import { FormRootError } from '@/components/ui/form-root-error'
import { getErrorMessage } from '@/lib/errors'
import { useToast } from '@/hooks/use-toast'
import { field } from '../customers/shared'
import { ops, url, type Command, type Row } from './api'
function actionFields(cmd: Omit<Command, 'reason'>, row?: Row) {
  const select = (name: string, options: string[]) => (
    <label className="grid gap-1 capitalize">
      {name}
      <select
        defaultValue={
          name === 'category' ? cmd.category : name === 'status' ? (row?.status ?? undefined) : undefined
        }
        name={name}
        className={field}
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  )
  const num = (key: string, name: string, val?: number | null, min = 0, max = 100000) => (
    <label className="grid gap-1">
      {name}
      <input
        className={field}
        type="number"
        required
        name={key}
        min={min}
        max={max}
        defaultValue={val ?? min}
      />
    </label>
  )

  return { select, num }
}
function parseOperation(cmd: Omit<Command, 'reason'>, fields: FormData) {
  const input: Record<string, unknown> = { ...cmd }
  fields.forEach((v, k) => {
    if (typeof v !== 'string' || !v) return
    input[k] =
      k === 'due'
        ? localInputToServerTimestamp(v)
        : [
              'capacity',
              'monthly_target',
              'commission_bps',
              'sla_hours',
              'inactivity_days',
              'priority_score',
              'agent',
            ].includes(k)
          ? Number(v)
          : v
  })
  if (cmd.action === 'Grant') input.modules = fields.getAll('modules')
  return operationSchema.safeParse(input)
}
function downloadFile(file: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([file], { type: 'application/json' }))
  link.download = 'operations.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
export function Action({
  cmd,
  label,
  row,
  download,
}: {
  cmd: Omit<Command, 'reason'>
  label: string
  row?: Row
  download?: Row[]
}) {
  const [preparing, prepare] = useState(false)
  const [open, set] = useState(false)
  const [send, state] = ops.useOperateMutation()
  const { toast } = useToast()
  const validation = useForm<OperationForm>()
  const onFailure = (error: unknown) => {
    applyServerValidation(error, validation.setError, {
      knownFields: ['title', 'reason', 'due', 'value', 'agent', 'status', 'category', 'priority'],
    })
    toast({ title: getErrorMessage(error), variant: 'destructive' })
  }
  const a = cmd.action
  const permissions = ops.useOperationsQuery({ section: 'access' })
  const data = permissions.currentData
  if (permissions.isError)
    return (
      <Button
        variant="outline"
        size="sm"
        disabled={permissions.isFetching}
        onClick={() => void permissions.refetch()}
      >
        Retry permissions
      </Button>
    )
  if (!data?.access) return null
  const { access, rules, agents, crm } = data
  const agent = access.role === 'agent'
  const can = (name: string) => access.modules.includes(name)
  if (['Create', 'Update', 'Complete', 'Contact', 'Shortlist'].includes(a) && !crm.includes('Note'))
    return null
  if (a === 'Review' && !can('review')) return null
  if (a === 'Export' && (!can('export') || !crm.includes('Export'))) return null
  const { select, num } = actionFields(cmd, row)
  const review = ['Approval', 'Payment review'].includes(row?.category || '')
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (state.isLoading || preparing) return
        validation.clearErrors()
        set(v)
        state.reset()
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-auto">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            {a === 'Review'
              ? 'Internal quality decision only. Publication stays unchanged.'
              : a === 'Update'
                ? 'Decisions are recorded here. Payments and record changes are handled separately.'
                : a === 'Ask'
                  ? 'Rank open work by overdue count. When configured, AI receives grouped counts only.'
                  : a === 'Draft'
                    ? 'Up to 100 eligible customers by most recent activity. A second operator must approve delivery.'
                    : a === 'Approve'
                      ? 'Schedules customer notifications for the selected audience.'
                      : a === 'Export'
                        ? 'Download this page as JSON. Handle customer data securely.'
                        : 'This action will be recorded in the operations log.'}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault()
            if (state.isLoading || preparing) return
            validation.clearErrors()
            const fields = new FormData(e.currentTarget)
            const parsed = parseOperation(cmd, fields)
            if (!parsed.success) {
              const issue = parsed.error.issues[0]
              validation.setError('root', { message: String(issue.path[0]) + ' · ' + issue.message })
              return
            }
            if (download && !globalThis.crypto?.subtle) {
              validation.setError('root', { message: 'Open the dashboard over HTTPS to export securely.' })
              return
            }
            const file = download ? JSON.stringify(download, null, 2) : undefined
            const submit = async () => {
              let reason = parsed.data.reason
              if (file && download) {
                prepare(true)
                const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(file))
                const checksum = Array.from(new Uint8Array(digest), (n) =>
                  n.toString(16).padStart(2, '0'),
                ).join('')
                reason = [cmd.title, download.length + ' rows', 'SHA-256 ' + checksum, reason].join(' · ')
              }
              return send({ ...cmd, ...parsed.data, reason }).unwrap()
            }
            void submit()
              .then(() => {
                if (a === 'Ask') return
                if (file) {
                  downloadFile(file)
                }
                toast({ title: label + ' · saved' })
                set(false)
              })
              .catch(onFailure)
              .finally(() => prepare(false))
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
          {['Create', 'Draft', 'Target'].includes(a) && (
            <label className="grid gap-1">
              {a === 'Target' ? 'Territory' : 'Title'}
              <input
                required
                maxLength={140}
                name="title"
                defaultValue={row?.territory || cmd.title}
                className={field}
              />
            </label>
          )}
          {a === 'Create' && (
            <>
              {select('category', [
                'Follow-up',
                'Inspection',
                'Support',
                'Approval',
                'Reassignment',
                'Verification',
                'Payment review',
                'Correction',
                'Reminder',
              ])}
              {select('priority', ['Normal', 'High', 'Urgent'])}
            </>
          )}
          {a === 'Review' && select('status', ['Approved', 'Rejected'])}
          {a === 'Update' &&
            select('status', [
              'Open',
              'In progress',
              'Escalated',
              ...(review ? [] : ['Resolved']),
              ...(review && can('review') && (row?.category !== 'Payment review' || can('finance'))
                ? ['Approved', 'Rejected']
                : []),
            ])}
          {a === 'Contact' && select('channel', ['call', 'chat', 'email'])}
          {a === 'Draft' && select('audience', ['New', 'Inactive', 'High intent', 'Incomplete onboarding'])}
          {!agent && ['Create', 'Update', 'Contact'].includes(a) && (
            <label className="grid gap-1">
              Agent
              <select
                className={field}
                name="agent"
                required={a === 'Contact'}
                defaultValue={cmd.agent || ''}
              >
                <option value="">{a === 'Update' ? 'Keep assignment' : 'Select agent'}</option>
                {agents.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                    {!r.is_available ? ' · unavailable' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {['Create', 'Update', 'Draft'].includes(a) && (
            <label className="grid gap-1">
              {a === 'Draft'
                ? 'Schedule delivery'
                : a === 'Update'
                  ? 'Change due date (optional)'
                  : 'Due date (default ' + rules.sla_hours + ' hours)'}
              <input className={field} type="datetime-local" name="due" required={a === 'Draft'} />
            </label>
          )}
          {a === 'Grant' &&
            data.modules.map((m) => (
              <label key={m}>
                <input
                  type="checkbox"
                  name="modules"
                  value={m}
                  defaultChecked={row?.modules?.some((x) => x === m)}
                />{' '}
                {m}
              </label>
            ))}
          {a === 'Rules' && (
            <>
              {num('sla_hours', 'Response time in hours', rules.sla_hours, 1, 720)}
              {num('priority_score', 'High intent score', rules.priority_score, 1, 100)}
              {num('inactivity_days', 'Inactivity in days', rules.inactivity_days, 1, 365)}
            </>
          )}
          {a === 'Target' && (
            <>
              {num('capacity', 'Customer capacity', row?.capacity)}
              {num('monthly_target', 'Monthly completed visits', row?.monthly_target)}
              {num('commission_bps', 'Commission in basis points', row?.commission_bps, 0, 10000)}
            </>
          )}
          <label className="grid gap-1">
            {a === 'Draft' ? 'Message' : a === 'Contact' ? 'Interaction notes' : 'Reason'}
            <textarea
              name="reason"
              className={field}
              required
              minLength={3}
              maxLength={download ? 360 : 500}
              defaultValue={a === 'Ask' ? 'Prioritize overdue work' : undefined}
            />
          </label>

          {state.data?.items && (
            <div className="grid gap-2">
              <p>{state.data.summary || 'Queue breakdown'}</p>
              {state.data.items.map((r) => (
                <Link
                  className="text-primary"
                  key={[r.product, r.kind].join('-')}
                  to={
                    url('inbox') +
                    '&product=' +
                    encodeURIComponent(r.product ?? '') +
                    '&state=' +
                    encodeURIComponent(r.kind ?? '')
                  }
                  onClick={() => set(false)}
                >
                  {r.kind} · {r.overdue} overdue of {r.pending}
                </Link>
              ))}
              {!state.data.items.length && 'All caught up'}
            </div>
          )}
          <Button disabled={state.isLoading || preparing}>
            {state.isLoading || preparing ? 'Working…' : a === 'Ask' ? 'Analyze queues' : 'Confirm'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
