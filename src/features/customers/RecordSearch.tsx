import { useSearchPropertiesQuery } from '@/features/properties/api/propertiesApi'
import { useGetAllBookingsQuery } from '@/features/bookings/api/bookingsApi'
import { useDebounce } from '@/hooks/useDebounce'
import { CommandGroup, CommandItem } from '@/components/ui/command'
import { customers } from './api'
import { personName } from './shared'
export function RecordSearch({ term, go }: { term: string; go: (url: string, search?: string) => void }) {
  const q = useDebounce(term.trim().slice(0, 100), 350)
  const options = { skip: q.length < 2 }
  const people = customers.useDirectoryQuery({ q }, options)
  const properties = useSearchPropertiesQuery({ q, limit: 5 }, options)
  const bookings = useGetAllBookingsQuery({ q, limit: 5 }, options)
  if (options.skip || term.trim().slice(0, 100) !== q) return null
  const links = [
    ...(people.currentData ?? []).slice(0, 5).map((p) => ({ name: personName(p), url: '/users/' + p.id })),
    ...(properties.currentData?.items ?? []).map((p) => ({
      name: p.title,
      url: '/properties/' + p.id + '/view',
    })),
    ...(bookings.currentData?.items ?? []).map((p) => ({
      name: 'Booking ' + p.booking_reference,
      url: '/bookings/' + p.id,
    })),
  ]
  return (
    <CommandGroup heading="Records">
      {links.map((l) => (
        <CommandItem key={l.url} value={term + ' ' + l.url} onSelect={() => go(l.url)}>
          {l.name}
        </CommandItem>
      ))}
      <CommandItem value={term + ' CRM'} onSelect={() => go('/crm', q)}>
        Search all customers for “{q}”
      </CommandItem>
    </CommandGroup>
  )
}
