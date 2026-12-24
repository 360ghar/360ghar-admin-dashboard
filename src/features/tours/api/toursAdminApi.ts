import { readOrder } from '../lib/readOrder'
import type { components } from '@/lib/api/schema.gen'
import { api } from '@/store/api'
import { API_BASE_URL } from '@/lib/config'
import type { CursorPage } from '@/types/api'
import type {
  AdminAIJob,
  AdminCreditAdjust,
  AdminEntitlementUpdate,
  AdminTourCreditSummary,
  AdminTourJobsQuery,
  AdminTourModerationItem,
  AdminTourModerationQuery,
  AdminTourModerationRequest,
  CreditLedgerEntry,
  TourEntitlementResponse,
} from '@/types/tours'
import { TOURS_ADMIN_PAGE_SIZE } from '../constants'

interface ProtectedMediaRequest {
  tourId: string
  source?: string | null
  model: boolean
  receive: (blob: Blob) => void
}

function protectedResource(source: string | null | undefined, tourId: string) {
  if (!source || !/^[a-zA-Z0-9_-]+$/.test(tourId)) return null
  const apiUrl = new URL(API_BASE_URL)
  try {
    const url = new URL(source, apiUrl.origin)
    const prefix = apiUrl.pathname.replace(/\/$/, '') + '/admin/tours/' + tourId + '/preview/media/'
    if (url.origin !== apiUrl.origin || url.username || url.password || url.search || url.hash ||
      !url.pathname.startsWith(prefix)) return null
    const resource = url.pathname.slice(prefix.length)
    return /^[a-f0-9]{32}$/.test(resource) ? resource : null
  } catch {
    return null
  }
}

async function readProtectedMedia(response: Response, model: boolean): Promise<Blob | null> {
  // Fetch has already decoded the stream. CORS may expose the wire length
  // while hiding Content-Encoding, so a missing encoding is ambiguous there.
  const encoding = response.headers.get('content-encoding')?.trim().toLowerCase()
  const identity = encoding === 'identity' || (encoding === undefined && response.type !== 'cors')
  const length = identity ? response.headers.get('content-length') : null
  const size = length === null ? null : Number(length)
  const maxBytes = (model ? 512 : 96) * 1024 ** 2
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? ''
  if (!response.body || (size !== null && (!Number.isSafeInteger(size) || size <= 0 || size > maxBytes)) ||
    (!model && !/^image\/(jpeg|png|avif|webp)$/.test(mime))) {
    await response.body?.cancel()
    return null
  }
  // The server or a CORS proxy can omit Content-Length. Bound the actual
  // stream, including chunked responses and misreported sizes.
  const reader = response.body.getReader()
  const chunks: BlobPart[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes || (size !== null && total > size)) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  if (!total || (size !== null && total !== size)) return null
  return new Blob(chunks, { type: mime })
}

type QueryValue = string | number | boolean

/**
 * Drop `undefined`, `null` and `''`, so an empty filter is never sent. `sanitizeFetchArgs` keeps `''`
 * (only an empty cursor is dropped there), and the backend rejects an empty enum value with 422.
 * `false` stays: it is a real value.
 */
function compactParams(params: object): Record<string, QueryValue> {
  const cleaned: Record<string, QueryValue> = {}
  for (const [key, value] of Object.entries(params) as [string, unknown][]) {
    if (value === undefined || value === null || value === '') continue
    cleaned[key] = value as QueryValue
  }
  return cleaned
}

/** Path segment of an id. A tour or job id can never change the path. */
const segment = (id: string | number) => encodeURIComponent(String(id))

/**
 * Admin API of 360 Tours (`/admin/tours/*`). Every route needs the admin role, else 403 `ADMIN_REQUIRED`.
 * The API has no admin cancel or retry of a job, (gap G2 of the plan).
 */
export const toursAdminApi = api.injectEndpoints({
  endpoints: (builder) => ({
    // Newest first. The cursor is bound to the filters.
    listTourJobs: builder.query<CursorPage<AdminAIJob>, AdminTourJobsQuery>({
      query: (args) => {
        const params = compactParams(args)
        return { url: '/admin/tours/jobs', params: { ...params, limit: params.limit ?? TOURS_ADMIN_PAGE_SIZE } }
      },
      providesTags: (result) => [
        ...(result?.items ?? []).map((job) => ({ type: 'TourJob' as const, id: job.id })),
        { type: 'TourJob' as const, id: 'LIST' },
      ],
    }),
    getTourJob: builder.query<AdminAIJob, string>({
      query: (jobId) => ({ url: `/admin/tours/jobs/${segment(jobId)}` }),
      providesTags: (_result, _error, jobId) => [{ type: 'TourJob', id: jobId }],
    }),
    // The credit month of one user. 404 `USER_NOT_FOUND` for an unknown user.
    getTourCredits: builder.query<AdminTourCreditSummary & { readId: number }, number>({
      async queryFn(userId, _api, _options, fetch) {
        const readId = readOrder()
        const result = await fetch({ url: `/admin/tours/entitlements/${segment(userId)}` })
        if (result.error) return { error: result.error }
        return { data: { ...(result.data as AdminTourCreditSummary), readId } }
      },
      providesTags: (_result, _error, userId) => [{ type: 'TourCredits', id: userId }],
    }),
    getCreditLedger: builder.query<CursorPage<CreditLedgerEntry>, { userId: number; cursor?: string; period?: string; reason?: string }>({
      query: ({ userId, ...args }) => ({
        url: `/admin/tours/credits/${segment(userId)}/ledger`,
        params: { ...compactParams(args), limit: TOURS_ADMIN_PAGE_SIZE },
      }),
      providesTags: (_result, _error, { userId }) => [{ type: 'TourCredits', id: userId }],
    }),
    getTourPreview: builder.query<components['schemas']['AdminTourPreview'], string>({
      query: (id) => ({ url: `/admin/tours/${segment(id)}/preview`, cache: 'no-store' }),
      providesTags: (_result, _error, id) => [{ type: 'TourModeration', id }],
      keepUnusedDataFor: 0,
    }),
    // A one-shot GET. Deliver the blob locally only after shared authentication
    // has succeeded and checked that the initial session is still active.
    inspectTourMedia: builder.mutation<void, ProtectedMediaRequest>({
      async queryFn({ tourId, source, model, receive }, { signal }, _options, request) {
        const resource = protectedResource(source, tourId)
        if (!resource) {
          return { error: { status: 'CUSTOM_ERROR', error: 'Missing protected media.' } }
        }
        // The source never controls the origin or the tour id sent the bearer.
        let media: Blob | null = null
        const result = await request({
          url: `/admin/tours/${segment(tourId)}/preview/media/${resource}`,
          timeout: model ? 120_000 : 60_000,
          credentials: 'omit',
          redirect: 'error',
          cache: 'no-store',
          readBinary: async response => { media = await readProtectedMedia(response, model) },
        })
        if (result.error) return { error: result.error }
        if (!media || signal.aborted) {
          return { error: { status: 'CUSTOM_ERROR', error: 'Invalid or incomplete protected media.' } }
        }
        receive(media)
        return { data: undefined }
      },
    }),
    // After this call the tier no longer follows the role. A new grant applies from next month
    // when the user already has this month's grant; use adjustTourCredits to give credits now.
    setTourEntitlement: builder.mutation<TourEntitlementResponse & { savedAt: number }, { userId: number; body: AdminEntitlementUpdate }>({
      // Stamp the response before invalidation starts its own GET. A GET during the PUT can still read the old grant.
      transformResponse: (grant: TourEntitlementResponse) => ({ ...grant, savedAt: readOrder() }),
      query: ({ userId, body }) => ({ url: `/admin/tours/entitlements/${segment(userId)}`, method: 'PUT', body }),
      invalidatesTags: (_result, _error, { userId }) => [{ type: 'TourCredits', id: userId }],
    }),
    // 201 with the new ledger row. A negative delta takes credits away; the balance can go below 0.
    adjustTourCredits: builder.mutation<CreditLedgerEntry, { userId: number; body: AdminCreditAdjust }>({
      query: ({ userId, body }) => ({ url: `/admin/tours/credits/${segment(userId)}/adjust`, method: 'POST', body }),
      invalidatesTags: (_result, _error, { userId }) => [{ type: 'TourCredits', id: userId }],
    }),
    // Oldest moderation action first. `flagged` when no status is given.
    listTourModeration: builder.query<CursorPage<AdminTourModerationItem>, AdminTourModerationQuery>({
      query: (args) => {
        const params = compactParams(args)
        return {
          url: '/admin/tours/moderation',
          params: { ...params, status: params.status ?? 'flagged', limit: params.limit ?? TOURS_ADMIN_PAGE_SIZE },
        }
      },
      providesTags: (result) => [
        ...(result?.items ?? []).map((item) => ({ type: 'TourModeration' as const, id: item.tour_id })),
        { type: 'TourModeration' as const, id: 'LIST' },
      ],
    }),
    // A flagged or rejected tour is hidden on public paths and its property loses the tour link and cover.
    moderateTour: builder.mutation<AdminTourModerationItem, { tourId: string; body: AdminTourModerationRequest }>({
      query: ({ tourId, body }) => ({ url: `/admin/tours/${segment(tourId)}/moderation`, method: 'POST', body }),
      invalidatesTags: (_result, _error, { tourId }) => [
        { type: 'TourModeration', id: tourId },
        { type: 'TourModeration', id: 'LIST' },
        { type: 'Property', id: 'LIST' },
      ],
    }),
  }),
})

export const {
  useListTourJobsQuery,
  useGetTourJobQuery,
  useGetTourCreditsQuery,
  useGetCreditLedgerQuery,
  useGetTourPreviewQuery,
  useSetTourEntitlementMutation,
  useAdjustTourCreditsMutation,
  useListTourModerationQuery,
  useModerateTourMutation,
} = toursAdminApi
