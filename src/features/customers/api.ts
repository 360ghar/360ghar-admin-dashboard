import type { QueryOf } from '@/types/api'
import { api } from '@/store/api'
import type { components, paths } from '@/lib/api/schema.gen'

export type Action = components['schemas']['CustomerAction']
export type Person = components['schemas']['CustomerPerson']
type DirectoryCustomer = components['schemas']['DirectoryCustomer']
type Entry = components['schemas']['CustomerActivity']
type Change = components['schemas']['CustomerChange']
type Profile = components['schemas']['CustomerProfile']
export const customerLists = (['User', 'Agent', 'Property', 'Booking', 'Visit', 'Swipe'] as const).map(
  (type) => ({ type, id: 'LIST' }),
)

export const customers = api.injectEndpoints({
  endpoints: (b) => ({
    callbacks: b.query<components['schemas']['CursorPage_LeadRead_'], string | null>({
      query: (cursor) => ({
        url: '/leads',
        params: { limit: 50, include_total: true, cursor: cursor ?? undefined },
      }),
      providesTags: [{ type: 'User', id: 'LIST' }],
      keepUnusedDataFor: 0,
    }),
    customerAccess: b.query<components['schemas']['CustomerAccess'], void>({
      query: () => '/customers/access',
      providesTags: [{ type: 'User', id: 'PROFILE' }],
      keepUnusedDataFor: 0,
    }),
    customerOverview: b.query<components['schemas']['CustomerOverview'], number>({
      query: (days) => ({ url: '/customers/overview', params: { days } }),
      providesTags: customerLists,
    }),
    customerReports: b.query<
      paths['/api/v1/customers/reports']['get']['responses'][200]['content']['application/json'],
      number
    >({
      query: (days) => ({ url: '/customers/reports', params: { days } }),
      providesTags: customerLists,
    }),
    directory: b.query<DirectoryCustomer[], QueryOf<'/api/v1/customers/directory'>>({
      query: (params) => ({ url: '/customers/directory', params }),
      providesTags: customerLists,
      keepUnusedDataFor: 0,
    }),
    customerProfile: b.query<Profile, number>({
      query: (id) => '/customers/profile/' + id,
      providesTags: (_, __, id) => [...customerLists, { type: 'User', id }],
      keepUnusedDataFor: 0,
    }),
    timeline: b.query<Entry[], QueryOf<'/api/v1/customers/activity'>>({
      query: (params) => ({ url: '/customers/activity', params }),
      providesTags: customerLists,
      keepUnusedDataFor: 0,
    }),
    customerAudit: b.query<Change[], QueryOf<'/api/v1/customers/audit'>>({
      query: (params) => ({ url: '/customers/audit', params }),
      providesTags: customerLists,
      keepUnusedDataFor: 0,
    }),
    brief: b.mutation<components['schemas']['CustomerSummary'], number>({
      query: (id) => ({ url: '/customers/brief/' + id, method: 'POST' }),
    }),
    act: b.mutation<components['schemas']['CustomerActionResult'], Action>({
      query: (body) => ({ url: '/customers/actions', method: 'POST', body }),
      invalidatesTags: (_, error, action) =>
        error
          ? []
          : [
              { type: 'User', id: 'LIST' },
              ...action.ids.map((id) => ({ type: 'User' as const, id })),
              ...(['Assign', 'Balance'].includes(action.kind)
                ? [{ type: 'Agent' as const, id: 'LIST' }]
                : []),
              ...(action.kind === 'Assign' ? [{ type: 'Agent' as const, id: Number(action.value) }] : []),
            ],
    }),
  }),
})
