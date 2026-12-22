import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useDebounce } from '@/hooks/useDebounce'
import {
  TOUR_JOB_QUEUE_LABELS,
  TOUR_JOB_QUEUES,
  TOUR_JOB_STATUS_LABELS,
  TOUR_JOB_STATUSES,
  TOUR_JOB_TYPE_LABELS,
  TOUR_JOB_TYPES,
} from '../constants'
import { TOUR_ID_MAX_LENGTH, type TourJobFilters } from '../lib/jobFilters'
import { TourUserPicker } from './TourUserPicker'

/** Select items cannot have an empty value, so "all" means no filter. */
const ALL = 'all'
const TOUR_ID_DELAY_MS = 300

export interface TourJobsFiltersProps {
  filters: TourJobFilters
  onChange: (filters: TourJobFilters) => void
}

interface FilterSelectProps<T extends string> {
  id: string
  label: string
  allLabel: string
  value: T | undefined
  options: readonly T[]
  labels: Record<T, string>
  onChange: (value: T | undefined) => void
}

function FilterSelect<T extends string>({ id, label, allLabel, value, options, labels, onChange }: FilterSelectProps<T>) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value ?? ALL} onValueChange={(next) => onChange(options.find((option) => option === next))}>
        <SelectTrigger id={id} aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option} value={option}>{labels[option]}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** Filters of the tour jobs list. The page keeps them in the URL. */
export function TourJobsFilters({ filters, onChange }: TourJobsFiltersProps) {
  const [tourIdText, setTourIdText] = useState(filters.tour_id ?? '')
  // When the URL changes from outside (Clear, a link), show its tour id. Derived during render, as in useCursorPagination.
  const [syncedTourId, setSyncedTourId] = useState(filters.tour_id)
  if (filters.tour_id !== syncedTourId) {
    setSyncedTourId(filters.tour_id)
    if ((filters.tour_id ?? '') !== tourIdText.trim()) setTourIdText(filters.tour_id ?? '')
  }

  const typedTourId = tourIdText.trim()
  const debouncedTourId = useDebounce(typedTourId, TOUR_ID_DELAY_MS)
  useEffect(() => {
    // Write only a settled text. A pending debounce of an old text (after Clear) never writes it back.
    if (debouncedTourId !== typedTourId) return
    const next = debouncedTourId || undefined
    if (next === filters.tour_id) return
    onChange({ ...filters, tour_id: next })
  }, [debouncedTourId, typedTourId, filters, onChange])

  const hasFilters = Object.values(filters).some((value) => value !== undefined) || typedTourId !== ''

  const clear = () => {
    setTourIdText('')
    onChange({})
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 xl:items-end">
      <FilterSelect
        id="tour-jobs-status"
        label="Job status"
        allLabel="All statuses"
        value={filters.status}
        options={TOUR_JOB_STATUSES}
        labels={TOUR_JOB_STATUS_LABELS}
        onChange={(status) => onChange({ ...filters, status })}
      />
      <FilterSelect
        id="tour-jobs-type"
        label="Job type"
        allLabel="All job types"
        value={filters.job_type}
        options={TOUR_JOB_TYPES}
        labels={TOUR_JOB_TYPE_LABELS}
        onChange={(job_type) => onChange({ ...filters, job_type })}
      />
      <FilterSelect
        id="tour-jobs-queue"
        label="Queue"
        allLabel="All queues"
        value={filters.queue}
        options={TOUR_JOB_QUEUES}
        labels={TOUR_JOB_QUEUE_LABELS}
        onChange={(queue) => onChange({ ...filters, queue })}
      />
      <TourUserPicker
        id="tour-jobs-user"
        label="User"
        value={filters.user_id ?? null}
        onChange={(userId) => onChange({ ...filters, user_id: userId ?? undefined })}
      />
      <div className="space-y-1.5">
        <Label htmlFor="tour-jobs-tour">Tour id</Label>
        <Input
          id="tour-jobs-tour"
          value={tourIdText}
          onChange={(event) => setTourIdText(event.target.value)}
          maxLength={TOUR_ID_MAX_LENGTH}
          placeholder="Tour UUID"
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <div>
        <Button type="button" variant="outline" onClick={clear} disabled={!hasFilters} className="w-full">
          Clear filters
        </Button>
      </div>
    </div>
  )
}

export default TourJobsFilters
