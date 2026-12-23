import type { QueryOf } from '@/types/api'
import { customerLists } from '../customers/api'
import { api } from '@/store/api'
import type { components } from '@/lib/api/schema.gen'
export type Command = components['schemas']['Operation']
export type Row = components['schemas']['OperationsRow']
type Read = components['schemas']['OperationsRead']
type Request = { section: string; params?: QueryOf<'/api/v1/operations/{section}'> }
function viewModel(data: Read) {
  return {
    ...data,
    items: data.items ?? [],
    agents: data.agents ?? [],
    crm: data.crm ?? [],
    products: data.products ?? [],
    modules: data.modules ?? [],
    super_ids: data.super_ids ?? [],
    history: data.history ?? [],
    matches: data.matches ?? [],
    interests: data.interests ?? [],
    milestones: data.milestones ?? [],
    totals: data.totals ?? {},
    rules: data.rules ?? { sla_hours: 24, priority_score: 20, inactivity_days: 30 },
  }
}
export type Data = ReturnType<typeof viewModel>
export const ops = api.injectEndpoints({
  endpoints: (b) => ({
    operations: b.query<Data, Request>({
      query: ({ section, params }) => ({ url: '/operations/' + encodeURIComponent(section), params }),
      transformResponse: viewModel,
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
    operate: b.mutation<components['schemas']['OperationsResult'], Command>({
      query: (body) => ({ url: '/operations', method: 'POST', body }),
      invalidatesTags: (_, error, cmd) =>
        error
          ? []
          : [
              { type: 'User', id: 'LIST' },
              { type: 'Agent', id: 'LIST' },
              ...(cmd.customer ? [{ type: 'User' as const, id: cmd.customer }] : []),
              ...(cmd.action === 'Grant' && cmd.target
                ? [
                    { type: 'User' as const, id: cmd.target },
                    { type: 'User' as const, id: 'PROFILE' },
                  ]
                : []),
              ...(cmd.property_id ? [{ type: 'Property' as const, id: cmd.property_id }] : []),
              ...(cmd.agent ? [{ type: 'Agent' as const, id: cmd.agent }] : []),
            ],
    }),
  }),
})
export const url = (view: string, id?: number) => '/operations?view=' + view + (id ? '&target=' + id : '')
