import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminUser } from '@/types'
import { TourUserPicker } from '../TourUserPicker'

const mocks = vi.hoisted(() => ({
  usersArgs: vi.fn(),
  result: { currentData: undefined as unknown, error: undefined as unknown, isFetching: false, refetch: vi.fn() },
}))

vi.mock('@/features/users/api/usersApi', () => ({
  useGetUsersQuery: (args: unknown, options: unknown) => {
    mocks.usersArgs(args, options)
    return mocks.result
  },
}))

const user = (id: number, fullName: string | null, role: AdminUser['role']): AdminUser => ({
  id,
  full_name: fullName,
  email: `user${id}@example.com`,
  role,
  is_active: true,
  is_verified: true,
  created_at: '2026-12-01T00:00:00Z',
})

const renderPicker = (value: number | null = null) => {
  const onChange = vi.fn()
  render(<TourUserPicker value={value} onChange={onChange} label="User" id="picker" />)
  return { onChange, input: screen.getByLabelText('User') }
}

describe('TourUserPicker', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mocks.usersArgs.mockReset()
    mocks.result = { ...mocks.result, currentData: undefined, error: undefined, isFetching: false, refetch: vi.fn() }
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('searches only after 300 ms and with 2 or more characters', () => {
    const { input } = renderPicker()
    expect(mocks.usersArgs).toHaveBeenLastCalledWith({ q: '', limit: 10 }, { skip: true })

    fireEvent.change(input, { target: { value: 'r' } })
    act(() => { vi.advanceTimersByTime(300) })
    expect(mocks.usersArgs).toHaveBeenLastCalledWith({ q: 'r', limit: 10 }, { skip: true })

    fireEvent.change(input, { target: { value: ' ra ' } })
    act(() => { vi.advanceTimersByTime(299) })
    // The debounce has not ended: the query still has the old text.
    expect(mocks.usersArgs).toHaveBeenLastCalledWith({ q: 'r', limit: 10 }, { skip: true })
    act(() => { vi.advanceTimersByTime(1) })
    expect(mocks.usersArgs).toHaveBeenLastCalledWith({ q: 'ra', limit: 10 }, { skip: false })
  })

  it('calls onChange with the id of the picked user', () => {
    mocks.result = {
      ...mocks.result,
      currentData: { items: [user(5, 'Rahul Sharma', 'user'), user(6, null, 'agent')], has_more: false },
      error: undefined,
    }
    const { input, onChange } = renderPicker()
    fireEvent.change(input, { target: { value: 'ra' } })
    act(() => { vi.advanceTimersByTime(300) })

    // A user with no name shows the email.
    expect(screen.getByRole('button', { name: 'user6@example.com · #6 · agent' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Rahul Sharma · #5 · user' }))
    expect(onChange).toHaveBeenCalledWith(5)
    expect(input).toHaveValue('')
  })

  it('hides the results of an older text while the debounce of the new text runs', () => {
    mocks.result = { ...mocks.result, currentData: { items: [user(5, 'Rahul Sharma', 'user')], has_more: false }, error: undefined }
    const { input, onChange } = renderPicker()
    fireEvent.change(input, { target: { value: 'Rahul' } })
    act(() => { vi.advanceTimersByTime(300) })
    expect(screen.getByRole('button', { name: 'Rahul Sharma · #5 · user' })).toBeInTheDocument()

    // The query still has "Rahul" for 300 ms. Its result must not show next to "Ravi".
    fireEvent.change(input, { target: { value: 'Ravi' } })
    expect(screen.queryByRole('button', { name: 'Rahul Sharma · #5 · user' })).not.toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Searching users…' })).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()

    mocks.result = { ...mocks.result, currentData: { items: [user(6, 'Ravi Kumar', 'user')], has_more: false }, error: undefined }
    act(() => { vi.advanceTimersByTime(300) })
    expect(screen.getByRole('button', { name: 'Ravi Kumar · #6 · user' })).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Searching users…' })).not.toBeInTheDocument()
  })

  it('offers the typed id "#12" and does not search for it', () => {
    const { input, onChange } = renderPicker()
    fireEvent.change(input, { target: { value: '#12' } })
    act(() => { vi.advanceTimersByTime(300) })
    expect(mocks.usersArgs).toHaveBeenLastCalledWith({ q: '', limit: 10 }, { skip: true })

    fireEvent.click(screen.getByRole('button', { name: 'Use user #12' }))
    expect(onChange).toHaveBeenCalledWith(12)
  })

  it('searches a 10-digit phone number and does not offer it as a user id', () => {
    mocks.result = { ...mocks.result, currentData: { items: [user(9, 'Phone Owner', 'user')], has_more: false }, error: undefined }
    const { input, onChange } = renderPicker()
    fireEvent.change(input, { target: { value: '9876543210' } })
    act(() => { vi.advanceTimersByTime(300) })

    // The number is larger than the int4 maximum of the tours tables, so it cannot be a user id.
    expect(mocks.usersArgs).toHaveBeenLastCalledWith({ q: '9876543210', limit: 10 }, { skip: false })
    expect(screen.queryByRole('button', { name: /^Use user #/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Phone Owner · #9 · user' }))
    expect(onChange).toHaveBeenCalledWith(9)
  })

  it('offers an id up to the int4 maximum only', () => {
    const { input } = renderPicker()
    fireEvent.change(input, { target: { value: '#2147483647' } })
    expect(screen.getByRole('button', { name: 'Use user #2147483647' })).toBeInTheDocument()
    fireEvent.change(input, { target: { value: '#2147483648' } })
    expect(screen.queryByRole('button', { name: /^Use user #/ })).not.toBeInTheDocument()
  })

  it('shows the shared empty state for a search with no users', () => {
    mocks.result = { ...mocks.result, currentData: { items: [], has_more: false }, error: undefined }
    const { input } = renderPicker()
    fireEvent.change(input, { target: { value: 'zz' } })
    act(() => { vi.advanceTimersByTime(300) })
    expect(screen.getByRole('heading', { name: 'No users found' })).toBeInTheDocument()
    expect(screen.getByText('No users match “zz”.')).toBeInTheDocument()
  })

  it('shows the shared error state, and searches the same text again', () => {
    mocks.result = { ...mocks.result, currentData: undefined, error: { status: 500 } }
    const { input } = renderPicker()
    fireEvent.change(input, { target: { value: 'zzz' } })
    act(() => { vi.advanceTimersByTime(300) })
    expect(screen.getByRole('alert')).toHaveTextContent('Could not search users')

    fireEvent.click(screen.getByRole('button', { name: 'Search again' }))
    expect(mocks.result.refetch).toHaveBeenCalledTimes(1)
    expect(input).toHaveValue('zzz')

    // While the retry runs, the error of the last try stays in the result: show the loading state.
    mocks.result = { ...mocks.result, isFetching: true }
    fireEvent.change(input, { target: { value: 'zzz ' } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Searching users…' })).toBeInTheDocument()

    mocks.result = { ...mocks.result, isFetching: false, currentData: { items: [user(9, 'Zara Khan', 'user')], has_more: false }, error: undefined }
    fireEvent.change(input, { target: { value: 'zzz' } })
    expect(screen.getByRole('button', { name: 'Zara Khan · #9 · user' })).toBeInTheDocument()
  })

  it('shows the selected user and clears it', () => {
    const { onChange } = renderPicker(7)
    expect(screen.getByText('User #7')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear user' }))
    expect(onChange).toHaveBeenCalledWith(null)
  })
})
