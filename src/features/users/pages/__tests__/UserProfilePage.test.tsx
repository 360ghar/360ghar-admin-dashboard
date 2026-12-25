import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { setCredentials } from '@/features/auth/slices/authSlice'
import UserProfilePage from '../UserProfilePage'

const mocks = vi.hoisted(() => ({
  updateProfile: vi.fn(),
  updatePreferences: vi.fn(),
  dispatch: vi.fn(),
  toast: vi.fn(),
  profile: {
    id: 1,
    supabase_user_id: 'account-a',
    full_name: 'Asha Rao',
    email: 'asha@example.com',
    phone: '+919800000000',
    date_of_birth: '1990-05-01',
    is_active: true,
    is_verified: true,
    created_at: '2026-01-01T00:00:00Z',
    privacy_settings: {},
    preferences: {} as Record<string, unknown>,
  },
}))

vi.mock('@/features/users/api/usersApi', () => ({
  useGetProfileQuery: () => ({ data: mocks.profile, isLoading: false, error: undefined, refetch: vi.fn() }),
  useUpdateProfileMutation: () => [mocks.updateProfile, { isLoading: false }],
  useUpdatePreferencesMutation: () => [mocks.updatePreferences, { isLoading: false }],
  useUpdateLocationMutation: () => [vi.fn(), { isLoading: false }],
  useUpdatePrivacySettingsMutation: () => [vi.fn()],
}))
vi.mock('@/features/agents/api/agentsApi', () => ({
  useGetAssignedAgentQuery: () => ({ data: undefined, error: undefined, refetch: vi.fn() }),
}))
vi.mock('@/hooks/redux', () => ({ useAppDispatch: () => mocks.dispatch }))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }))
vi.mock('@/components/reactbits/FadeContent', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.updateProfile.mockImplementation(() => ({ unwrap: () => Promise.resolve(mocks.profile) }))
  mocks.updatePreferences.mockImplementation(() => ({ unwrap: () => Promise.resolve({}) }))
})

describe('UserProfilePage save', () => {
  it('sends a blank date of birth as null and never sends email or bio', async () => {
    render(<UserProfilePage />)
    const dob = await screen.findByLabelText('Date of Birth')
    await waitFor(() => expect(dob).toHaveValue('1990-05-01'))

    fireEvent.change(dob, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledOnce())
    expect(mocks.updateProfile).toHaveBeenCalledWith({ date_of_birth: null })
  })

  it('sends only the fields that changed', async () => {
    render(<UserProfilePage />)
    const name = await screen.findByLabelText('Full Name')
    await waitFor(() => expect(name).toHaveValue('Asha Rao'))

    fireEvent.change(name, { target: { value: 'Asha R' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledOnce())
    expect(mocks.updateProfile).toHaveBeenCalledWith({ full_name: 'Asha R' })
  })

  it('shows the email read-only and has no bio control', async () => {
    render(<UserProfilePage />)
    const email = await screen.findByLabelText('Email')
    expect(email).toBeDisabled()
    expect(email).toHaveValue('asha@example.com')
    expect(screen.queryByLabelText('Bio')).not.toBeInTheDocument()
  })

  it('does not call the API when nothing changed', async () => {
    render(<UserProfilePage />)
    const name = await screen.findByLabelText('Full Name')
    await waitFor(() => expect(name).toHaveValue('Asha Rao'))
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'No changes' })))
    expect(mocks.updateProfile).not.toHaveBeenCalled()
  })
})

// The backend returns every key. An unset limit reads as null, but an unset distance reads as its default of 5 km.
const unsetPreferences = {
  property_type: ['apartment'], purpose: null, budget_min: null, budget_max: null, bedrooms_min: null,
  bedrooms_max: null, area_min: null, area_max: null, location_preference: null, max_distance_km: 5,
}

describe('UserProfilePage preferences', () => {
  const savePreferences = async () => {
    fireEvent.click(await screen.findByRole('tab', { name: 'Preferences' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Preferences' }))
  }

  it('keeps unset limits unset when another preference is saved', async () => {
    mocks.profile.preferences = unsetPreferences
    render(<UserProfilePage />)
    await savePreferences()

    await waitFor(() => expect(mocks.updatePreferences).toHaveBeenCalledOnce())
    expect(mocks.updatePreferences).toHaveBeenCalledWith({
      property_type: ['apartment'], location_preference: [], purpose: null,
      budget_min: null, budget_max: null, bedrooms_min: null, bedrooms_max: null,
      area_min: null, area_max: null, max_distance_km: undefined,
    })
  })

  it.each([['12', 12], ['', null]])('saves the distance after it is changed to "%s"', async (typed, sent) => {
    mocks.profile.preferences = unsetPreferences
    render(<UserProfilePage />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Preferences' }))
    fireEvent.change(screen.getByDisplayValue('5'), { target: { value: typed } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Preferences' }))

    await waitFor(() => expect(mocks.updatePreferences).toHaveBeenCalledOnce())
    expect(mocks.updatePreferences.mock.calls[0][0]).toHaveProperty('max_distance_km', sent)
  })

  it('saves an account that has only a minimum budget', async () => {
    mocks.profile.preferences = { ...unsetPreferences, budget_min: 20000 }
    render(<UserProfilePage />)
    await savePreferences()

    await waitFor(() => expect(mocks.updatePreferences).toHaveBeenCalledOnce())
    expect(mocks.updatePreferences.mock.calls[0][0]).toMatchObject({ budget_min: 20000, budget_max: null })
  })
})

it('shows a saved name in the header without touching the session token', async () => {
  render(<UserProfilePage />)
  const name = await screen.findByLabelText('Full Name')
  await waitFor(() => expect(name).toHaveValue('Asha Rao'))
  fireEvent.change(name, { target: { value: 'Asha R' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => expect(mocks.dispatch).toHaveBeenCalledWith(setCredentials({ user: mocks.profile as never })))
})
