import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import Workspace from '../Workspace'

const directory = vi.hoisted(() => vi.fn())
vi.mock('../api', () => ({
  customers: {
    useDirectoryQuery: directory,
    useCustomerAccessQuery: () => ({ data: { role: 'super', actions: [] }, currentData: { role: 'super', actions: [] } }),
  },
}))
vi.mock('../Actions', () => ({ Actions: () => null }))
vi.mock('../Insights', () => ({ Reports: () => null }))
vi.mock('../Timeline', () => ({ Timeline: () => null, Audit: () => null }))
vi.mock('../Leads', () => ({ Leads: () => null }))
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'admin', user: { id: 1, supabase_user_id: 'a' } }) }))
vi.mock('@/components/ui/page-header', () => ({ PageHeader: () => null }))

beforeEach(() => {
  directory.mockReset().mockReturnValue({ currentData: [], isError: false, isFetching: false, refetch: vi.fn() })
})
const askedFor = () => (directory.mock.lastCall?.[0] as { q?: string }).q

it('renders the table when a search is sent, not on every key', () => {
  render(<MemoryRouter initialEntries={['/crm']}><Workspace /></MemoryRouter>)
  const box = () => screen.getByRole('searchbox', { name: 'Search customers' })
  const before = directory.mock.calls.length
  for (const value of ['P', 'Pr', 'Priya ']) fireEvent.change(box(), { target: { value } })
  expect(directory).toHaveBeenCalledTimes(before)

  fireEvent.click(screen.getByRole('button', { name: 'Search' }))
  expect(askedFor()).toBe('Priya')
  expect(box()).toHaveValue('Priya')

  fireEvent.click(screen.getByRole('button', { name: /^q · Priya/ }))
  expect(askedFor()).toBeUndefined()
  expect(box()).toHaveValue('')

  fireEvent.change(box(), { target: { value: 'Arjun' } })
  fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
  expect(box()).toHaveValue('')
})
