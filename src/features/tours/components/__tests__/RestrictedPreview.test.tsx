import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fetchProtectedAsset, Review } from '../RestrictedPreview'

const mock = vi.hoisted(() => ({ revision: 'rev', get: vi.fn(), make: vi.fn(() => 'blob:protected'), revoke: vi.fn() }))
const link = (value: string) => 'https://api.example/admin/tours/t/preview/media/' + value.repeat(32)
vi.mock('@/hooks/redux', () => ({ useAppSelector: () => 'user' }))
vi.mock('../../api/toursAdminApi', () => ({
  useGetTourPreviewQuery: () => ({ currentData: { review_revision: mock.revision, scenes: [
    { id: 'a', title: 'Hall', image_url: link('a'), assets: { variants: [{ label: 'AI edited', url: link('b') }] } },
  ] } }),
}))

beforeEach(() => {
  vi.stubGlobal('fetch', mock.get.mockImplementation(() => Promise.resolve(new Response('abc', {
    headers: { 'content-length': '3', 'content-type': 'image/jpeg' },
  }))))
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: mock.make, revokeObjectURL: mock.revoke }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

it('requires original and edited images to load, releases their blobs and resets on revision change', async () => {
  const done = vi.fn()
  const view = render(<Review id="t" onComplete={done} />)
  for (let i=0; i<2; ++i) {
    const image = await screen.findByRole('img')
    expect(screen.getByText('Mark reviewed')).toBeDisabled()
    expect(done).not.toHaveBeenCalled()
    fireEvent.load(image)
    fireEvent.click(screen.getByText('Mark reviewed'))
  }
  expect(done).toHaveBeenCalledWith('rev//user')
  expect(mock.revoke).toHaveBeenCalledWith('blob:protected')
  mock.revision = 'changed'
  view.rerender(<Review id="t" onComplete={done} />)
  expect(screen.getByText('0 of 2 reviewed')).toBeInTheDocument()
  fireEvent.error(await screen.findByRole('img'))
  expect(screen.getByRole('alert')).toBeVisible()
  view.unmount()
  expect(mock.revoke).toHaveBeenCalledTimes(3)
})
it('rejects external URLs, follows no redirects and cancels a pending media request', async () => {
  await expect(fetchProtectedAsset('t', { title: '', url: 'https://example.org/external.png' }, 'token', new AbortController().signal)).rejects.toThrow()
  expect(mock.get).not.toHaveBeenCalled()
  mock.get.mockReturnValueOnce(new Promise(() => undefined))
  const view = render(<Review id="t" />)
  const request = mock.get.mock.calls[0][1] as RequestInit
  expect(request.redirect).toBe('error')
  expect(mock.get.mock.calls[0][0]).toContain('/admin/tours/t/preview/media/')
  view.unmount()
  expect(request.signal?.aborted).toBe(true)
})
