import { customerLists } from '../customers/api'
import { api } from '@/store/api'
import type { components } from '@/lib/api/schema.gen'
export type Command = components['schemas']['Operation']
export type Row = {
  id: number
  title: string
  full_name: string
  created_at: string
  updated_at: string
  city: string
  image: string
  agent: string
  source: string
  intent: string
  stage: string
  score: number
  platform: string
  campaign: string
  last_active: string
  first_recorded_login: string
  last_auth_method_at: string
  last_auth_method: string
  onboarded: boolean
  email_verified: boolean
  phone_verified: boolean
  budget_min: string
  budget_max: string
  searches: number
  callbacks: number
  next_task: string
  owner: string
  owner_id: number
  locality: string
  base_price: number
  purpose: string
  type: string
  status: string
  has_tour: boolean
  possible_duplicate: boolean
  views: number
  likes: number
  visits: number
  bookings: number
  enquiries: number
  area_sqft: number
  is_managed: boolean
  kind: string
  product: string
  ref: string
  label: string
  priority: string
  due: string
  deadline: string
  attention: boolean
  customer_id: number
  property_id: number
  agent_id: number
  category: string
  action: string
  actor: number
  detail: string
  work_id: number
  total: number
  latest: string
  first_at: string
  last_at: string
  days: number
  mean_price: number
  properties: number
  name: string
  is_available: boolean
  is_active: boolean
  role: string
  modules: NonNullable<Command['modules']>
  capacity: number
  territory: string
  monthly_target: number
  commission_bps: number
  completed: number
  customers: number
  contacts: number
  overdue: number
  converted: number
  rating: number
  lat: number
  lng: number
  listings: number
  available: number
  average_price: number
  booking_reference: string
  total_amount: number
  refund_amount: number
  payment_status: string
  body: string
  audience: string
  requested: number
  processed: number
  records: number
  pending: number
}
export type Data = {
  crm: string[]
  access: { role: 'super_admin' | 'admin' | 'agent'; agent: number | null; modules: string[] }
  items: Row[]
  more: boolean
  at: string
  products: string[]
  agents: Row[]
  rules: Pick<Command, 'sla_hours' | 'priority_score' | 'inactivity_days'>
  modules: string[]
  super_ids: number[]
  enabled: boolean
  size: number
  totals: Record<string, number>
  work: Row
  listing: Row
  person: Row
  matches: Row[]
  history: Row[]
  milestones: Row[]
  interests: Row[]
  peers: number
  median: number
}
export const ops = api.injectEndpoints({
  endpoints: (b) => ({
    operations: b.query<Data, string>({
      query: (path) => '/operations/' + path,
      providesTags: (data) => [
        ...customerLists,
        ...(
          [
            'FlatmatesReport',
            'BlogPost',
            'BugReport',
            'PmMaintenanceRequest',
            'PmRentCharge',
            'PmRentPayment',
            'PmExpense',
          ] as const
        ).map((type) => ({ type, id: 'LIST' })),
        ...(data?.person ? [{ type: 'User' as const, id: data.person.id }] : []),
        ...(data?.listing ? [{ type: 'Property' as const, id: data.listing.id }] : []),
      ],
      keepUnusedDataFor: 0,
    }),
    operate: b.mutation<{ id: number; items?: Row[]; summary?: string }, Command>({
      query: (body) => ({ url: '/operations', method: 'POST', body }),
      invalidatesTags: (_, error) => (error ? [] : ['User', 'Agent']),
    }),
  }),
})
export const url = (view: string, id?: number) => '/operations?view=' + view + (id ? '&target=' + id : '')
