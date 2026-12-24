import { act, renderHook } from '@testing-library/react'
import { useNotifications } from '../useNotifications'

const mocks = vi.hoisted(() => ({
  markOpened: vi.fn(),
  inbox: {
    items: [
      { id: 'a', type: 'visit_reminder', title: 'Visit', body: 'Today', read_at: null, created_at: '2026-12-01T10:00:00Z' },
      { id: 'b', type: 'not_a_known_type', title: 'News', body: 'Text', read_at: null, created_at: '2026-12-02T10:00:00Z' },
      { id: 'c', type: 'booking_confirmed', title: 'Booked', body: 'Done', read_at: '2026-12-03T10:00:00Z', created_at: '2026-11-30T10:00:00Z' },
    ],
  },
}))

vi.mock('@/hooks/redux', () => ({ useAppSelector: () => ({ supabase_user_id: 'account-a' }) }))
vi.mock('@/features/core/api/notificationsApi', () => ({
  useGetMyNotificationsQuery: () => ({ currentData: mocks.inbox, isFetching: false }),
  useMarkDeliveryOpenedMutation: () => [mocks.markOpened],
}))

beforeEach(() => {
  mocks.markOpened.mockReset().mockImplementation(() => ({ unwrap: () => Promise.reject(new Error('offline')) }))
})

describe('useNotifications', () => {
  it('lists the inbox newest first and gives an unknown type the general icon', () => {
    const { result } = renderHook(() => useNotifications())
    expect(result.current.notifications.map((n) => n.title)).toEqual(['News', 'Visit', 'Booked'])
    expect(result.current.notifications[0].type).toBe('general')
    expect(result.current.unreadCount).toBe(2)
  })

  it('shows one notification as read at once and reports its delivery id', async () => {
    const { result } = renderHook(() => useNotifications())
    await act(async () => { result.current.markAsRead(result.current.notifications[1].id); await Promise.resolve() })
    expect(mocks.markOpened.mock.calls).toEqual([[{ deliveryId: 'a' }]])
    expect(result.current.unreadCount).toBe(1)
  })

  it('marks every unread notification once', async () => {
    const { result } = renderHook(() => useNotifications())
    await act(async () => { result.current.markAllAsRead(); await Promise.resolve() })
    expect(mocks.markOpened.mock.calls).toEqual([[{ deliveryId: 'b' }], [{ deliveryId: 'a' }]])
    expect(result.current.unreadCount).toBe(0)
  })
})
