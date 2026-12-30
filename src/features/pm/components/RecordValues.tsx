import { humanize } from '@/lib/format'

const isGroup = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const asText = (value: unknown) => {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return typeof value === 'number' || typeof value === 'string' ? String(value) || '—' : '—'
}

/** Free-form JSON from the API (inspection rooms, application answers) as labelled lines. */
export function RecordValues({ value }: { value: unknown }) {
  if (Array.isArray(value) && !value.some(isGroup)) return <>{value.map(asText).join(', ') || '—'}</>
  if (!isGroup(value)) return <>{asText(value)}</>
  return (
    <dl className="space-y-2 text-sm">
      {Object.entries(value).map(([key, item]) => {
        const label = Array.isArray(value) ? Number(key) + 1 : humanize(key)
        return isGroup(item) && !Array.isArray(item) ? (
          <div key={key} className="space-y-2 border-b border-border/50 pb-3 last:border-0 last:pb-0">
            <dt className="font-medium">{label}</dt>
            <dd className="pl-4"><RecordValues value={item} /></dd>
          </div>
        ) : (
          <div key={key} className="flex items-start justify-between gap-4">
            <dt className="shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words text-right"><RecordValues value={item} /></dd>
          </div>
        )
      })}
    </dl>
  )
}
