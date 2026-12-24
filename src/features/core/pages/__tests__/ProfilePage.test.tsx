import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { setAccessToken, setCredentials } from '@/features/auth/slices/authSlice'
import { store } from '@/store'
import type { SelfUser } from '@/types'
import ProfilePage from '../ProfilePage'

const mocks = vi.hoisted(() => ({ updateProfile: vi.fn() }))

vi.mock('@/features/users/api/usersApi', () => ({
  useUpdateProfileMutation: () => [mocks.updateProfile, { isLoading: false }],
  useUploadAvatarMutation: () => [vi.fn(), { isLoading: false }],
}))
vi.mock('@/components/reactbits/SplitText', () => ({ default: ({ text }: { text: string }) => text }))

const user = { id: 1, supabase_user_id: 'account-a', full_name: 'Asha Rao', role: 'admin', is_active: true } as SelfUser

it('keeps a token that was refreshed while the profile save was running', async () => {
  let finishSave: (value: SelfUser) => void = () => {}
  mocks.updateProfile.mockReturnValue({ unwrap: () => new Promise<SelfUser>((resolve) => { finishSave = resolve }) })
  store.dispatch(setCredentials({ token: 'token-old', user }))
  render(<Provider store={store}><MemoryRouter><ProfilePage /></MemoryRouter></Provider>)

  const name = document.querySelector('input[name="full_name"]') as HTMLInputElement
  await waitFor(() => expect(name).toHaveValue('Asha Rao'))
  fireEvent.change(name, { target: { value: 'Asha R' } })
  fireEvent.click(screen.getByRole('button', { name: /save|update/i }))
  await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledOnce())

  await act(async () => {
    store.dispatch(setAccessToken({ token: 'token-new', accountId: 'account-a' }))
    finishSave({ ...user, full_name: 'Asha R' })
    await Promise.resolve()
  })
  await waitFor(() => expect(store.getState().auth.user?.full_name).toBe('Asha R'))
  expect(store.getState().auth.token).toBe('token-new')
})
