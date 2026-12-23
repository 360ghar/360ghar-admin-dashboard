import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fetchProtectedAsset, Review } from '../RestrictedPreview'

const mock = vi.hoisted(() => ({ revision: 'rev', plans: [] as unknown[], get: vi.fn(), make: vi.fn(() => 'blob:protected'), revoke: vi.fn() }))
const link = (value: string) => 'https://api.example/admin/tours/t/preview/media/' + value.repeat(32)
vi.mock('@/hooks/redux', () => ({ useAppSelector: () => 'user' }))
vi.mock('../../api/toursAdminApi', () => ({
  useGetTourPreviewQuery: () => ({ currentData: { review_revision: mock.revision, plan_models: mock.plans, scenes: [
    { id: 'a', title: 'Hall', image_url: link('a'), assets: { variants: [{ label: 'AI edited', url: link('b') }] } },
  ] } }),
}))

beforeEach(() => {
  vi.stubGlobal('fetch', mock.get.mockImplementation(() => Promise.resolve(new Response('abc', {
    headers: { 'content-length': '3', 'content-type': 'image/jpeg' },
  }))))
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: mock.make, revokeObjectURL: mock.revoke }))
})
afterEach(() => { mock.plans = []; vi.unstubAllGlobals(); vi.clearAllMocks() })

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


it('requires the projected floor and media in the same review without a third fetch', async () => {
  mock.plans = [{
    floor_index: 0, verified: true,
    rooms: [{ id: 'r', polygon: [[0,0],[3,0],[3,4],[0,4]] }],
    walls: [{ id: 'w', a: [0,0], b: [3,0] }],
    openings: [{ id: 'd', kind: 'door', wall_id: 'w', offset_m: 1, width_m: 1 }],
    furniture: [{ id: 'seat', kind: 'chair', x: 2, z: 2, width_m: 0.6, depth_m: 0.5, yaw_deg: 45 }],
  }]
  const done = vi.fn()
  render(<Review id="t" onComplete={done} />)
  for (let i = 0; i < 2; ++i) {
    fireEvent.load(await screen.findByRole('img'))
    fireEvent.click(screen.getByText('Mark reviewed'))
  }
  expect(done).not.toHaveBeenCalled()
  expect(screen.getByText('2 of 3 reviewed')).toBeVisible()
  const plan = screen.getByRole('img', { name: 'Floor layout for moderation' })
  expect(plan.querySelector('rect')).toHaveAttribute('transform', 'translate(2 -2) rotate(45)')
  expect(plan.querySelectorAll('line')).toHaveLength(2)
  expect(mock.get).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByText('Mark reviewed'))
  expect(done).toHaveBeenCalledWith(mock.revision + '//user')
})
