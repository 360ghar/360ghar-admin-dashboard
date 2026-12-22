import type { AIJobQueue, AIJobStatus, AIJobType } from '@/types/tours'
import { isTourJobQueue, isTourJobStatus, isTourJobType } from '../constants'

/** Filters of the tour jobs list. They live in the URL, so other pages can link to a filtered list. */
export type TourJobFilters = {
  status?: AIJobStatus
  job_type?: AIJobType
  queue?: AIJobQueue
  user_id?: number
  tour_id?: string
}

/** The backend limits `tour_id` to 36 characters (a UUID). */
export const TOUR_ID_MAX_LENGTH = 36

/** Fixed order of the URL keys, so the same filters always give the same URL and the same key. */
const FILTER_KEYS = ['status', 'job_type', 'queue', 'user_id', 'tour_id'] as const satisfies readonly (keyof TourJobFilters)[]

/**
 * The largest user id of the tours tables. `ai_jobs.user_id` and `tour_entitlements.user_id` are `INTEGER`
 * (int4) columns, so no tour data can belong to a larger id. The backend does not limit the `user_id`
 * parameters: a larger id in the jobs filter makes `GET /admin/tours/jobs` fail with 500.
 */
export const TOUR_USER_ID_MAX = 2_147_483_647

/**
 * A user id from 1 to `TOUR_USER_ID_MAX`, written in decimal digits, else null. `#5`, `+5`, `1e3` and `0x10`
 * give null. A 10-digit phone number such as `9876543210` is larger than the maximum, so it gives null too.
 */
export function parseUserIdParam(value: string | null | undefined): number | null {
  const text = value?.trim() ?? ''
  if (!/^\d+$/.test(text)) return null
  const id = Number(text)
  return id > 0 && id <= TOUR_USER_ID_MAX ? id : null
}

/** Read the filters from the URL. Unknown enum values, a bad user id and a bad tour id are dropped. */
export function parseTourJobFilters(params: URLSearchParams): TourJobFilters {
  const filters: TourJobFilters = {}
  const status = params.get('status')
  if (isTourJobStatus(status)) filters.status = status
  const jobType = params.get('job_type')
  if (isTourJobType(jobType)) filters.job_type = jobType
  const queue = params.get('queue')
  if (isTourJobQueue(queue)) filters.queue = queue
  const userId = parseUserIdParam(params.get('user_id'))
  if (userId !== null) filters.user_id = userId
  const tourId = params.get('tour_id')?.trim() ?? ''
  if (tourId && tourId.length <= TOUR_ID_MAX_LENGTH) filters.tour_id = tourId
  return filters
}

/** Write the filters to URL params in a fixed key order. Undefined and empty filters are not written. */
export function tourJobFiltersToSearchParams(filters: TourJobFilters): URLSearchParams {
  const params = new URLSearchParams()
  for (const key of FILTER_KEYS) {
    const value = filters[key]
    if (value === undefined || value === '') continue
    params.set(key, String(value))
  }
  return params
}

/** Stable key of the filters for `useCursorPagination(resetKey)`. The backend binds the cursor to the filters. */
export function tourJobFiltersKey(filters: TourJobFilters): string {
  return tourJobFiltersToSearchParams(filters).toString()
}
