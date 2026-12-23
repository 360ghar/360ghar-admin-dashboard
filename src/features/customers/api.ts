import { api } from '@/store/api'
import type { components } from '@/lib/api/schema.gen'

export type Action = components['schemas']['CustomerAction']
export type Person = {
  id: number
  full_name: string | null
  created_at: string
  last_active: string
  is_active: boolean
  agent: string | null
  source: string
  platform: string | null
  campaign: string | null
  intent: string
  agent_id: number | null
  labels: string | null
  stage: string
  stage_at: string | null
  score: number
  city: string | null
  due: string | null
  next_task: string | null
  matches: number
  budget_min: string | null
  budget_max: string | null
  phone_verified: boolean
  email_verified: boolean
  last_auth_method: string | null
  last_auth_method_at: string | null
  onboarded: boolean
  searches: number
  views: number
  likes: number
  callbacks: number
  visits: number
  bookings: number
  onboarding_points: number
  callback_points: number
  visit_points: number
  like_points: number
  inactivity_points: number
  locations: string[] | null
  types: string[] | null
  bedrooms: string | null
  moving: string | null
  flatmates_budget_min: number | null
  flatmates_budget_max: number | null
  estate_onboarding_completed: boolean
  flatmates_onboarding_completed: boolean
  stays_onboarding_completed: boolean
}
type Entry = {
  created_at: string
  user_id: number
  full_name: string | null
  product: string
  kind: string
  detail: string | null
  property_id: number | null
  title: string | null
  ref: string
}
type Change = {
  id: number
  created_at: string
  user_id: number
  operator: string
  actor: number
  kind: string
  value: string
  reason: string
  due: string | null
}
type Profile = {
  benchmark?: { sample: number; rate: number } | null
  person: Person
  tasks: Change[]
  actions: Change[]
  touches: Record<string, string>[]
  picks: { id: number; title: string; interactions: number }[]
}
type Params = Record<string, string | number | undefined>
export const customerLists = (['User', 'Agent', 'Property', 'Booking', 'Visit', 'Swipe'] as const).map(
  (type) => ({ type, id: 'LIST' }),
)

export const customers = api.injectEndpoints({
  endpoints: (b) => ({
    callbacks: b.query<
      { items: components['schemas']['LeadRead'][]; next_cursor: string | null; total: number },
      string | null
    >({
      query: (cursor) => ({
        url: '/leads',
        params: { limit: 50, include_total: true, cursor: cursor ?? undefined },
      }),
      keepUnusedDataFor: 0,
    }),
    customerAccess: b.query<{ role: string; actions: string[] }, void>({
      query: () => '/customers/access',
      keepUnusedDataFor: 0,
    }),
    customerOverview: b.query<
      {
        series?: { start_at: string; customers: number; signups: number }[]
        open_reports?: number
        trend: Record<string, number>[]
        queues: Record<string, number>
      },
      number
    >({
      query: (days) => ({ url: '/customers/overview', params: { days } }),
      providesTags: customerLists,
    }),
    customerReports: b.query<Record<string, Record<string, number | string>[]>, number>({
      query: (days) => ({ url: '/customers/reports', params: { days } }),
      providesTags: customerLists,
    }),
    directory: b.query<Person[], Params>({
      query: (params) => ({ url: '/customers/directory', params }),
      providesTags: customerLists,
      keepUnusedDataFor: 0,
    }),
    customerProfile: b.query<Profile, number>({
      query: (id) => '/customers/profile/' + id,
      providesTags: (_, __, id) => [...customerLists, { type: 'User', id }],
      keepUnusedDataFor: 0,
    }),
    timeline: b.query<Entry[], Params>({
      query: (params) => ({ url: '/customers/activity', params }),
      providesTags: customerLists,
      keepUnusedDataFor: 0,
    }),
    customerAudit: b.query<Change[], Params>({
      query: (params) => ({ url: '/customers/audit', params }),
      providesTags: customerLists,
      keepUnusedDataFor: 0,
    }),
    brief: b.mutation<{ summary: string }, number>({
      query: (id) => ({ url: '/customers/brief/' + id, method: 'POST' }),
    }),
    act: b.mutation<{ processed: number }, Action>({
      query: (body) => ({ url: '/customers/actions', method: 'POST', body }),
      invalidatesTags: (_, error) => (error ? [] : ['User', 'Agent']),
    }),
  }),
})
