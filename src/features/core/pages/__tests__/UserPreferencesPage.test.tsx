import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import UserPreferencesPage from '../UserPreferencesPage'
import type { UserPreferencesPatch } from '@/types/api'

// One stable object: the page re-reads the profile in an effect, so a new object on every render would loop.
const mocks = vi.hoisted(() => ({
  updatePreferences: vi.fn<(body: UserPreferencesPatch) => { unwrap: () => Promise<unknown> }>(),
  updateLocation: vi.fn(),
  toast: vi.fn(),
  profile: {
    preferences: { property_type: ['apartment'], purpose: 'rent', budget_min: 20000, budget_max: 50000, location_preference: ['Pune'], max_distance_km: 5 },
    notification_settings: { email_notifications: true, push_notifications: true, sms_notifications: false, promotional_emails: false },
    current_latitude: 18.5 as number | null,
    current_longitude: 73.8 as number | null,
  },
  refetch: vi.fn(),
}))

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverStub)

vi.mock('@/features/users/api/usersApi', () => ({
  useGetProfileQuery: () => ({
    data: mocks.profile,
    isLoading: false,
    isError: false,
    refetch: mocks.refetch,
  }),
  useUpdatePreferencesMutation: () => [mocks.updatePreferences, { isLoading: false }],
  useUpdateLocationMutation: () => [mocks.updateLocation, { isLoading: false }],
  useUpdateProfileMutation: () => [vi.fn(), { isLoading: false }],
}))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.updatePreferences.mockImplementation(() => ({ unwrap: () => Promise.resolve({}) }))
})

describe('UserPreferencesPage', () => {
  it('sends null for a cleared input: PUT /users/preferences keeps unsent keys and null removes one', async () => {
    render(<UserPreferencesPage />)
    fireEvent.change(screen.getByLabelText('Min Budget (₹)'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Preferences/ }))

    await waitFor(() => expect(mocks.updatePreferences).toHaveBeenCalledOnce())
    const body = mocks.updatePreferences.mock.calls[0][0]
    expect(body.budget_min).toBeNull()
    expect(body.budget_max).toBe(50000)
    expect(body.purpose).toBe('rent')
    expect(body.property_type).toEqual(['apartment'])
    expect(body.bedrooms_min).toBeNull()
    // The backend reads an unset distance as 5 km, so an unchanged distance must not be stored.
    expect(body.max_distance_km).toBeUndefined()
  })

  it('saves a changed distance', async () => {
    render(<UserPreferencesPage />)
    fireEvent.change(screen.getByLabelText('Max Distance (km)'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Preferences/ }))

    await waitFor(() => expect(mocks.updatePreferences).toHaveBeenCalledOnce())
    expect(mocks.updatePreferences.mock.calls[0][0].max_distance_km).toBe(12)
  })

  it('does not save a location that the user never set', async () => {
    mocks.profile.current_latitude = null
    mocks.profile.current_longitude = null
    render(<UserPreferencesPage />)
    expect(screen.getByLabelText('Latitude')).toHaveValue(null)
    fireEvent.click(screen.getByRole('button', { name: /Update Location/ }))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Error' })))
    expect(mocks.updateLocation).not.toHaveBeenCalled()
  })

  it('does not switch the purpose list from uncontrolled to controlled when the profile arrives', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {})
    render(<UserPreferencesPage />)
    expect([...errors.mock.calls, ...warnings.mock.calls].flat().join(' ')).not.toMatch(/uncontrolled/)
    errors.mockRestore()
    warnings.mockRestore()
  })
})
