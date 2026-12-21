import { useId, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LoadingState } from '@/components/ui/loading-state'
import { useGetUsersQuery } from '@/features/users/api/usersApi'
import { useDebounce } from '@/hooks/useDebounce'
import type { AdminUser } from '@/types'
import { parseUserIdParam } from '../lib/jobFilters'

export interface TourUserPickerProps {
  /** The picked user id, or null for no user. */
  value: number | null
  onChange: (userId: number | null) => void
  label?: string
  id?: string
}

/** The search starts at 2 characters. */
const MIN_QUERY_LENGTH = 2
const RESULT_LIMIT = 10
const SEARCH_DELAY_MS = 300

/** "Full name · #id · role". A user with no name shows the email or the phone. */
export function tourUserLabel(user: AdminUser): string {
  const name = user.full_name?.trim() || user.email || user.phone || 'No name'
  return `${name} · #${user.id} · ${user.role ?? 'user'}`
}

/**
 * Find a user by name, email or phone, or type a user id (`123` or `#123`).
 * A text that starts with `#` is an id only, so it does not start a search.
 */
export function TourUserPicker({ value, onChange, label = 'User', id }: TourUserPickerProps) {
  const autoId = useId()
  const inputId = id ?? `tour-user-picker-${autoId}`
  const [text, setText] = useState('')
  // Label of the user picked from the results, so the selection shows a name and not only an id.
  const [picked, setPicked] = useState<{ id: number; label: string } | null>(null)

  const term = text.trim()
  const isIdOnly = term.startsWith('#')
  const q = useDebounce(isIdOnly ? '' : term, SEARCH_DELAY_MS)
  const search = useGetUsersQuery({ q, limit: RESULT_LIMIT }, { skip: q.length < MIN_QUERY_LENGTH })
  const typedId = parseUserIdParam(isIdOnly ? term.slice(1) : term)
  const showSearch = !isIdOnly && term.length >= MIN_QUERY_LENGTH && q.length >= MIN_QUERY_LENGTH
  // The debounced query lags the input. Show results only for the text in the input, so a click cannot pick a user
  // of an older text.
  const settled = showSearch && q === term
  // A retry after a failed search keeps the error until the new result: show the loading state for it.
  const failed = settled && search.error !== undefined && !search.isFetching
  const searching = showSearch && (!settled || (search.error === undefined && !search.currentData) || (search.error !== undefined && search.isFetching))
  const users = search.currentData?.items ?? []

  const pick = (userId: number, userLabel?: string) => {
    setPicked(userLabel ? { id: userId, label: userLabel } : null)
    setText('')
    onChange(userId)
  }

  const clear = () => {
    setPicked(null)
    setText('')
    onChange(null)
  }

  const selectedLabel = value === null ? null : picked?.id === value ? picked.label : `User #${value}`
  const showPanel = typedId !== null || showSearch

  return (
    <div className="space-y-1.5">
      <Label htmlFor={inputId}>{label}</Label>
      <div className="relative">
        <div className="flex items-center gap-1">
          <Input
            id={inputId}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setText('')
            }}
            placeholder="Name, phone or #id"
            autoComplete="off"
          />
          {(value !== null || text !== '') && (
            <Button type="button" variant="ghost" size="icon" onClick={clear} aria-label={`Clear ${label.toLowerCase()}`}>
              <X className="h-4 w-4" aria-hidden />
            </Button>
          )}
        </div>
        {showPanel && (
          <div className="absolute left-0 right-0 top-full z-20 mt-1 space-y-1 rounded-cohere-sm border border-cohere-card-border bg-popover p-1 text-sm shadow-md">
            {typedId !== null && (
              <button
                type="button"
                onClick={() => pick(typedId)}
                className="block w-full rounded-cohere-xs px-2 py-1.5 text-left font-medium hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              >
                Use user #{typedId}
              </button>
            )}
            {failed && (
              <ErrorState
                size="sm"
                title="Could not search users"
                error={search.error}
                onRetry={() => { void search.refetch() }}
                retryLabel="Search again"
              />
            )}
            {searching && <LoadingState type="spinner" text="Searching users…" className="p-2" />}
            {settled && !failed && !searching && search.currentData && users.length === 0 && (
              <EmptyState size="sm" title="No users found" description={`No users match “${q}”.`} />
            )}
            {settled && !failed && !searching && users.length > 0 && (
              <ul aria-label="Matching users" className="max-h-64 overflow-y-auto">
                {users.map((user) => {
                  const userLabel = tourUserLabel(user)
                  return (
                    <li key={user.id}>
                      <button
                        type="button"
                        onClick={() => pick(user.id, userLabel)}
                        className="block w-full truncate rounded-cohere-xs px-2 py-1.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                      >
                        {userLabel}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </div>
      {selectedLabel && (
        <p className="truncate text-xs text-muted-foreground">
          Selected: <span className="font-medium text-foreground">{selectedLabel}</span>
        </p>
      )}
    </div>
  )
}

export default TourUserPicker
