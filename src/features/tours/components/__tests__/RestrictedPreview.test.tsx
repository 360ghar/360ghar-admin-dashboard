import { Blob as NodeBlob } from 'node:buffer'
import { configureStore } from '@reduxjs/toolkit'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import authReducer, { setAccessToken, setCredentials } from '@/features/auth/slices/authSlice'
import { api } from '@/store/api'
import type { SelfUser } from '@/types'
import type { AdminTourModerationItem } from '@/types/tours'
import { toursAdminApi } from '../../api/toursAdminApi'
import TourModerationPage from '../../pages/TourModerationPage'
import { Review } from '../RestrictedPreview'
import { TourModerationDialog } from '../TourModerationDialog'

const toast = vi.hoisted(() => vi.fn())
const refresh = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { refreshSession: refresh } } }))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }), toast }))

const user: SelfUser = {
  id: 1, supabase_user_id: 'staff', role: 'admin', is_active: true, is_verified: true,
  created_at: '2026-01-01T00:00:00Z',
}
const item: AdminTourModerationItem = {
  tour_id: 't', title: 'Example', user_id: 5, status: 'published', visibility: 'public',
  moderation_status: 'flagged', updated_at: '2026-12-18T09:00:00Z',
}
const link = (value: string) => window.location.origin + '/api/v1/admin/tours/t/preview/media/' + value.repeat(32)
const scene = { id: 'a', title: 'Hall', image_url: link('a') }
const preview = () => Response.json({ review_revision: 'rev', scenes: [scene] })
const image = (type = 'image/jpeg', size = '3') => new Response('abc', {
  headers: { 'content-length': size, 'content-type': type },
})
const make = vi.fn(() => 'blob:protected')
const revoke = vi.fn()
const media = vi.fn<(request: Request) => Promise<Response>>()
const getPreview = vi.fn<() => Promise<Response>>()
const submit = vi.fn<(request: Request) => Promise<Response>>()

function createStore() {
  const store = configureStore({
    reducer: { auth: authReducer, [api.reducerPath]: api.reducer },
    middleware: getDefault => getDefault().concat(api.middleware),
  })
  store.dispatch(setCredentials({ token: 'first', user }))
  return store
}

function mount(dialog = false) {
  const store = createStore()
  const done = vi.fn()
  const view = render(<Provider store={store}>
    {dialog ? <TourModerationDialog item={item} action="approve" open onOpenChange={done} />
      : <Review id="t" onComplete={done} />}
  </Provider>)
  const rotate = () => act(() => { store.dispatch(setAccessToken({ accountId: 'staff', token: 'second' })) })
  return { store, done, view, rotate }
}

beforeEach(() => {
  media.mockImplementation(() => Promise.resolve(image()))
  getPreview.mockImplementation(() => Promise.resolve(preview()))
  submit.mockImplementation(() => Promise.resolve(Response.json(item)))
  vi.stubGlobal('fetch', (request: Request) => {
    if (request.method === 'GET' && new URL(request.url).pathname.endsWith('/admin/tours/moderation')) {
      return Promise.resolve(Response.json({ items: [item], limit: 20, has_more: false, next_cursor: null }))
    }
    if (request.url.endsWith('/preview')) return getPreview()
    if (request.url.endsWith('/moderation')) return submit(request)
    return media(request)
  })
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: make, revokeObjectURL: revoke }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks() })

async function reviewImage() {
  const element = await screen.findByRole('img')
  expect(screen.getByText('Mark reviewed')).toBeDisabled()
  fireEvent.load(element)
  fireEvent.click(screen.getByText('Mark reviewed'))
}

it('gates approval on the original, variant and every floor-plan image, then sends the inspected revision', async () => {
  getPreview.mockResolvedValueOnce(Response.json({
    review_revision: 'rev',
    scenes: [{ ...scene, assets: { variants: [{ label: 'AI edited', url: link('b') }] } }],
    floor_plans: [{ name: 'Main', image_url: link('c') }, { name: 'Upper', image_url: link('d') }],
  }))
  const { view } = mount(true)
  const approval = screen.getByRole('button', { name: 'Approve' })
  for (let i = 0; i < 4; ++i) {
    expect(approval).toBeDisabled()
    expect(await screen.findByText(`${i} of 4 reviewed`)).toBeVisible()
    if (i >= 2) expect(await screen.findByAltText('Floor plan for moderation')).toBeVisible()
    await reviewImage()
  }
  expect(approval).toBeEnabled()
  expect(media.mock.calls.map(([request]) => request.url.slice(-1))).toEqual(['a', 'b', 'c', 'd'])
  fireEvent.click(approval)
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1))
  expect(await submit.mock.calls[0][0].json()).toMatchObject({ expected_review_revision: 'rev' })
  view.unmount()
  expect(revoke).toHaveBeenCalledWith('blob:protected')
  expect(revoke).toHaveBeenCalledTimes(make.mock.calls.length)
})

it('uses the shared 401 refresh, never attaches credentials to the supplied origin or caches media', async () => {
  media.mockResolvedValueOnce(new Response('Expired', { status: 401 }))
  refresh.mockResolvedValueOnce({ data: { session: { access_token: 'second', user: { id: 'staff' } } } })
  const { store } = mount()
  await reviewImage()
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(media.mock.calls.map(([req]) => req.headers.get('authorization'))).toEqual(['Bearer first', 'Bearer second'])
  for (const [req] of media.mock.calls) {
    expect(req.url).toBe(window.location.origin + '/api/v1/admin/tours/t/preview/media/' + 'a'.repeat(32))
    expect(req.redirect).toBe('error')
    expect(req.credentials).toBe('omit')
    expect(req.cache).toBe('no-store')
  }
  expect(make).toHaveBeenCalledTimes(1)
  expect(store.getState().api.mutations).toEqual({})
  expect(JSON.stringify(store.getState().api)).not.toContain('blob:protected')
})

it('uses a rotated token for an in-flight 401 without restarting the effect or forcing a second refresh', async () => {
  let finish: ((value: Response) => void) | undefined
  media.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const { rotate } = mount()
  await waitFor(() => expect(media).toHaveBeenCalledTimes(1))
  rotate()
  finish?.(new Response('Expired', { status: 401 }))
  await reviewImage()
  expect(media.mock.calls.map(([req]) => req.headers.get('authorization'))).toEqual(['Bearer first', 'Bearer second'])
  expect(refresh).not.toHaveBeenCalled()
})

it('recovers a failed preview and a failed item inside the approval form without submitting', async () => {
  getPreview.mockResolvedValueOnce(new Response(null, { status: 404 }))
  media.mockResolvedValueOnce(new Response(null, { status: 404 }))
  mount(true)
  const approval = screen.getByRole('button', { name: 'Approve' })
  for (const title of ['Preview unavailable', 'Protected item unavailable']) {
    expect(await screen.findByText(title)).toBeVisible()
    expect(approval).toBeDisabled()
    const retry = screen.getByRole('button', { name: 'Try again' })
    expect(retry).toHaveAttribute('type', 'button')
    fireEvent.click(retry)
  }
  await reviewImage()
  expect(approval).toBeEnabled()
  expect(submit).not.toHaveBeenCalled()
  expect(getPreview).toHaveBeenCalledTimes(2)
  expect(media).toHaveBeenCalledTimes(2)
})

it('revokes a failed image and recovers once when a token changes; no approval survives a failed reinspection', async () => {
  const { rotate, store } = mount(true)
  const approval = screen.getByRole('button', { name: 'Approve' })
  await reviewImage()
  expect(approval).toBeEnabled()
  fireEvent.error(screen.getByRole('img'))
  expect(revoke).toHaveBeenCalledTimes(1)
  expect(approval).toBeDisabled()
  rotate()
  await reviewImage()
  expect(approval).toBeEnabled()
  expect(media).toHaveBeenCalledTimes(2)
  getPreview.mockResolvedValueOnce(Response.json({ review_revision: 'new', scenes: [scene] }))
  await act(async () => { await store.dispatch(toursAdminApi.endpoints.getTourPreview.initiate('t', { forceRefetch: true })) })
  await waitFor(() => expect(approval).toBeDisabled())
  expect(screen.getByText('0 of 1 reviewed')).toBeVisible()
})

it('rejects an external asset without sending it credentials and aborts pending media on close', async () => {
  getPreview.mockResolvedValueOnce(Response.json({ scenes: [{ image_url: 'https://example.org/api/v1/admin/tours/t/preview/media/' + 'a'.repeat(32) }] }))
  const { view } = mount()
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(media).not.toHaveBeenCalled()
  view.unmount()
  media.mockReturnValueOnce(new Promise(() => undefined))
  const other = mount()
  await waitFor(() => expect(media).toHaveBeenCalledTimes(1))
  other.view.unmount()
  expect(media.mock.calls[0][0].signal.aborted).toBe(true)
  expect(make).not.toHaveBeenCalled()
})

it.each([
  ['image/jpeg', '4'], ['text/html', '3'], ['image/jpeg', '100663297'],
])('rejects invalid image metadata (%s, %s) before approval', async (mime, size) => {
  media.mockResolvedValueOnce(image(mime, size))
  const { done } = mount()
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.queryByText('Mark reviewed')).toBeNull()
  expect(done).not.toHaveBeenCalled()
  expect(make).not.toHaveBeenCalled()
})

it('requires the projected floor and media in the same review without a second fetch', async () => {
  const floor = {
    floor_index: 0, verified: true,
    rooms: [{ id: 'r', polygon: [[0,0],[3,0],[3,4],[0,4]] }],
    walls: [{ id: 'w', a: [0,0], b: [3,0] }],
    openings: [{ id: 'd', kind: 'door', wall_id: 'w', offset_m: 1, width_m: 1 }],
    furniture: [{ id: 'seat', kind: 'chair', x: 8, z: 2, width_m: 0.6, depth_m: 2, yaw_deg: 90 }],
  }
  getPreview.mockResolvedValueOnce(Response.json({ review_revision: 'rev', scenes: [scene], plan_models: [floor] }))
  const { done } = mount()
  await reviewImage()
  expect(done).not.toHaveBeenCalled()
  expect(screen.getByText('1 of 2 reviewed')).toBeVisible()
  const plan = screen.getByRole('img', { name: 'Floor layout for moderation' })
  expect(plan.querySelector('rect')).toHaveAttribute('transform', 'translate(8 -2) rotate(90)')
  expect(plan.querySelectorAll('line')).toHaveLength(2)
  expect(plan).toHaveAttribute('viewBox', '-0.5 -4.5 10 5')
  expect(media).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('Mark reviewed'))
  expect(done).toHaveBeenCalledWith(expect.stringMatching(/^rev\/.+\/1$/))
})

const emptyFloor = { floor_index: 1, verified: true, north_deg: null, rooms: [], walls: [], openings: [], furniture: null }

it('checks each empty layout independently even when there is no other media', async () => {
  getPreview.mockResolvedValueOnce(Response.json({
    review_revision: 'layouts', scene_count: 0,
    plan_models: [emptyFloor, { ...emptyFloor, floor_index: 2, furniture: [] }],
  }))
  mount(true)
  const approval = screen.getByRole('button', { name: 'Approve' })
  expect(await screen.findByText('Floor 1 has no layout geometry')).toBeVisible()
  expect(screen.queryByText('Confirm no media')).toBeNull()
  expect(screen.getByText('0 of 2 reviewed')).toBeVisible()
  expect(approval).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Confirm empty layout' }))
  expect(screen.getByText('Floor 2 has no layout geometry')).toBeVisible()
  expect(screen.getByText('1 of 2 reviewed')).toBeVisible()
  expect(approval).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Confirm empty layout' }))
  expect(approval).toBeEnabled()
  expect(submit).not.toHaveBeenCalled()
  expect(media).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Review scene'), { target: { value: '0' } })
  expect(approval).toBeDisabled()
})

it('requires empty layout confirmation after inspecting the last image before submitting the revision', async () => {
  getPreview.mockResolvedValueOnce(Response.json({
    review_revision: 'mixed', scenes: [scene], plan_models: [{ ...emptyFloor, verified: false }],
  }))
  mount(true)
  const approval = screen.getByRole('button', { name: 'Approve' })
  await reviewImage()
  expect(approval).toBeDisabled()
  expect(screen.getByText('1 of 2 reviewed')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Confirm empty layout' }))
  expect(approval).toBeEnabled()
  expect(submit).not.toHaveBeenCalled()
  fireEvent.click(approval)
  await waitFor(() => expect(submit).toHaveBeenCalledOnce())
  expect(await submit.mock.calls[0][0].json()).toMatchObject({ expected_review_revision: 'mixed' })
})

it.each([
  { plans: null },
  { plans: [{ ...emptyFloor, walls: null }] },
  { plans: [{ ...emptyFloor, rooms: [{ id: 'x', polygon: [] }] }] },
  { plans: [{ ...emptyFloor, openings: [{ id: 'o', wall_id: 'missing', offset_m: 1, width_m: 1, kind: 'door' }] }] },
])('blocks incomplete layout data instead of confirming an empty layout (%#)', async ({ plans }) => {
  getPreview.mockResolvedValueOnce(Response.json({ review_revision: 'broken', scene_count: 0, plan_models: plans }))
  mount(true)
  expect(await screen.findByText('Incomplete review')).toBeVisible()
  expect(screen.queryByText('Confirm no media')).toBeNull()
  expect(screen.queryByText('Confirm empty layout')).toBeNull()
  expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
})

const wall = { id: 'w', a: [1, 1], b: [4, 1] }
const opening = { id: 'o', kind: 'window', wall_id: 'w', offset_m: 1, width_m: 1 }

it.each([
  { problem: 'zero-length wall', walls: [{ ...wall, b: [1, 1] }] },
  { problem: 'wall under one centimetre', walls: [{ a: [0, 0], b: [0.0099, 0] }] },
  { problem: 'zero thickness', walls: [{ ...wall, thickness_m: 0 }] },
  { problem: 'negative thickness', walls: [{ ...wall, thickness_m: -0.1 }] },
  { problem: 'non-numeric thickness', walls: [{ ...wall, thickness_m: '0.1' }] },
  { problem: 'ambiguous wall id', walls: [wall, { ...wall, b: [1, 3] }], openings: [opening] },
  { problem: 'opening beyond wall', walls: [wall], openings: [{ ...opening, offset_m: 10 }] },
  { problem: 'opening past the millimetre tolerance', walls: [wall], openings: [{ ...opening, offset_m: 2.0011 }] },
  { problem: 'opening starts before wall', walls: [wall], openings: [{ ...opening, offset_m: -1 }] },
  { problem: 'coincident vertices', rooms: [{ id: 'r', polygon: [[1, 1], [1, 1], [1, 1]] }] },
  { problem: 'collinear room', rooms: [{ id: 'r', polygon: [[1, 1], [2, 2], [3, 3]] }] },
  { problem: 'room under 0.1 square metres', rooms: [{ id: 'r', polygon: [[0, 0], [1, 0], [0, 0.199]] }] },
  { problem: 'zero-area room next to visible wall', walls: [wall], rooms: [{ id: 'r', polygon: [[0, 0], [2, 2], [0, 2], [2, 0]] }] },
  { problem: 'invalid coordinate', walls: [{ ...wall, b: [null, 3] }] },
  { problem: 'invalid furniture size', furniture: [{ x: 1, z: 2, width_m: 0, depth_m: 1 }] },
])('blocks review of a layout with $problem', async ({ problem: _problem, ...geometry }) => {
  getPreview.mockResolvedValueOnce(Response.json({
    review_revision: 'invalid', scene_count: 0, plan_models: [{ ...emptyFloor, ...geometry }],
  }))
  mount(true)
  expect(await screen.findByText('Incomplete review')).toBeVisible()
  expect(screen.queryByText('Mark reviewed')).toBeNull()
  expect(screen.queryByText('Confirm empty layout')).toBeNull()
  expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
})

it('renders a clockwise closed room and multiple unnamed walls with default or explicit thickness', async () => {
  const floor = {
    ...emptyFloor,
    rooms: [{ id: 'r', polygon: [[1, 1], [1, 3], [4, 3], [4, 1], [1, 1]] }],
    walls: [{ a: [1, 1], b: [1, 3] }, { id: null, a: [1, 3], b: [4, 3], thickness_m: 0.2 }, { ...wall, id: '0' }],
    openings: [{ ...opening, wall_id: '0', offset_m: 2 }],
  }
  getPreview.mockResolvedValueOnce(Response.json({ review_revision: 'valid', scene_count: 0, plan_models: [floor] }))
  mount(true)
  const layout = await screen.findByRole('img', { name: 'Floor layout for moderation' })
  const lines = layout.querySelectorAll('line')
  expect(lines).toHaveLength(4)
  expect(lines[0]).toHaveAttribute('stroke-width', '0.1')
  expect(lines[1]).toHaveAttribute('stroke-width', '0.2')
  fireEvent.click(screen.getByText('Mark reviewed'))
  expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled()
})

it('accepts the backend wall length, room area and opening tolerance boundaries', async () => {
  const floor = {
    ...emptyFloor,
    rooms: [{ id: 'r', polygon: [[0, 0], [1, 0], [0, 0.2]] }],
    walls: [{ a: [0, 0], b: [0.01, 0] }, wall],
    openings: [{ ...opening, offset_m: 2.001 }],
  }
  getPreview.mockResolvedValueOnce(Response.json({ review_revision: 'boundary', scene_count: 0, plan_models: [floor] }))
  mount(true)
  const layout = await screen.findByRole('img', { name: 'Floor layout for moderation' })
  expect(layout.querySelectorAll('line')).toHaveLength(3)
  fireEvent.click(screen.getByText('Mark reviewed'))
  expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled()
})

it('streams an image with no Content-Length and checks its actual bytes', async () => {
  media.mockResolvedValueOnce(new Response('abc', { headers: { 'content-type': 'image/webp' } }))
  const { done } = mount()
  await reviewImage()
  expect(done).toHaveBeenCalledTimes(1)
  expect(make).toHaveBeenCalledWith(expect.objectContaining({ size: 3, type: 'image/webp' }))
})

async function inspect(response: Response, model = true) {
  media.mockResolvedValueOnce(response)
  const receive = vi.fn<(blob: Blob) => void>()
  const result = await createStore().dispatch(toursAdminApi.endpoints.inspectTourMedia.initiate({
    tourId: 't', source: link('a'), model, receive,
  }, { track: false }))
  return { receive, result }
}

it.each([
  { encoding: 'gzip', length: '2', cors: false },
  { encoding: 'br', length: '14', cors: false },
  { encoding: null, length: '2', cors: true },
])('reads decoded model bytes with an encoded wire length ($encoding, CORS $cors)', async ({ encoding, length, cors }) => {
  const response = image('model/gltf-binary', length)
  if (encoding) response.headers.set('content-encoding', encoding)
  if (cors) Object.defineProperty(response, 'type', { value: 'cors' })
  const { receive, result } = await inspect(response)
  expect(result.error).toBeUndefined()
  expect(receive).toHaveBeenCalledWith(expect.objectContaining({ size: 3, type: 'model/gltf-binary' }))
})

it.each(['2', '4'])('checks the identity length even for CORS responses (%s bytes)', async length => {
  const response = image('model/gltf-binary', length)
  response.headers.set('content-encoding', 'identity')
  Object.defineProperty(response, 'type', { value: 'cors' })
  const { receive, result } = await inspect(response)
  expect(result.error).toMatchObject({ status: 'CUSTOM_ERROR' })
  expect(receive).not.toHaveBeenCalled()
})

it.each([
  { model: true, limit: 512, cors: false },
  { model: false, limit: 96, cors: true },
])('cancels decoded media at the $limit MiB limit with CORS $cors', async ({ model, limit, cors }) => {
  // Reuse one chunk, so this exercises both caps without allocating a large Blob.
  const chunk = new Uint8Array(1024 ** 2)
  const cancel = vi.fn()
  let chunks = 0
  const pull = (controller: ReadableStreamDefaultController<Uint8Array>) => {
    if (++chunks > limit + 1) throw new Error('Read beyond the decoded media limit')
    controller.enqueue(chunk)
  }
  const response = new Response(new ReadableStream({ pull, cancel }, { highWaterMark: 0 }), {
    headers: { 'content-type': 'image/jpeg', 'content-length': '5' },
  })
  if (cors) Object.defineProperty(response, 'type', { value: 'cors' })
  else response.headers.set('content-encoding', 'gzip')
  const { receive, result } = await inspect(response, model)
  expect(result.error).toMatchObject({ status: 'CUSTOM_ERROR' })
  expect(receive).not.toHaveBeenCalled()
  expect(chunks).toBe(limit + 1)
  expect(cancel).toHaveBeenCalledOnce()
})

it('requires explicit confirmation for an empty revision without submitting the form', async () => {
  getPreview.mockResolvedValueOnce(Response.json({ review_revision: 'empty', scenes: [], scene_count: 0 }))
  mount(true)
  const approval = screen.getByRole('button', { name: 'Approve' })
  expect(approval).toBeDisabled()
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm no media' }))
  expect(approval).toBeEnabled()
  expect(submit).not.toHaveBeenCalled()
})

it('does not treat an incomplete scene list as an empty revision', async () => {
  getPreview.mockResolvedValueOnce(Response.json({ review_revision: 'missing', scenes: [], scene_count: 1 }))
  mount(true)
  expect(await screen.findByText('Incomplete review')).toBeVisible()
  expect(screen.queryByText('Confirm no media')).toBeNull()
  expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
})

it.each([
  {}, { scene_count: 2 }, { scenes: null, scene_count: 0 },
  { scenes: [], scene_count: 1, floor_plans: [{ image_url: link('c') }] },
  { scenes: [scene], scene_count: 2, worlds: [{ url: link('b') }] },
])('blocks a missing scene even when another asset exists (%#)', async partial => {
  getPreview.mockResolvedValueOnce(Response.json({ review_revision: 'incomplete', ...partial }))
  mount(true)
  expect(await screen.findByText('Incomplete review')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
  expect(screen.queryByText('Mark reviewed')).toBeNull()
  expect(media).not.toHaveBeenCalled()
})

// A one-triangle binary glTF. Let the real loader, controls and CPU renderer
// decide when this protected model can be marked reviewed.
function triangle() {
  const description = JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: 36 }], bufferViews: [{ buffer: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-1, -1, 0], max: [1, 1, 0] }],
  })
  const json = new TextEncoder().encode(description.padEnd(Math.ceil(description.length / 4) * 4))
  const bytes = new ArrayBuffer(28 + json.byteLength + 36)
  new Uint32Array(bytes, 0, 5).set([0x46546c67, 2, bytes.byteLength, json.byteLength, 0x4e4f534a])
  new Uint8Array(bytes, 20).set(json)
  new Uint32Array(bytes, 20 + json.byteLength, 2).set([36, 0x004e4942])
  new Float32Array(bytes, 28 + json.byteLength).set([-1, -1, 0, 1, -1, 0, 0, 1, 0])
  return new Response(bytes, { headers: { 'content-type': 'model/gltf-binary' } })
}

it('shows an explicit empty confirmation only for an omitted list with zero scenes', async () => {
  getPreview.mockResolvedValueOnce(Response.json({ review_revision: 'no-scenes', scene_count: 0 }))
  mount(true)
  const approval = screen.getByRole('button', { name: 'Approve' })
  expect(approval).toBeDisabled()
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm no media' }))
  expect(approval).toBeEnabled()
})

it('keeps other media in the checklist when a known empty scene array is omitted', async () => {
  getPreview.mockResolvedValueOnce(Response.json({
    review_revision: 'only-plan', scene_count: 0, floor_plans: [{ name: 'Lower', image_url: link('c') }],
  }))
  mount(true)
  expect(await screen.findByAltText('Floor plan for moderation')).toBeVisible()
  expect(screen.queryByText('Confirm no media')).toBeNull()
  expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
  await reviewImage()
  expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled()
})

it('removes a prior world review when reinspection fails before the last floor is checked', async () => {
  getPreview.mockResolvedValueOnce(Response.json({
    review_revision: 'models', scenes: [], scene_count: 0,
    worlds: [{ kind: 'mesh', format: 'glb', provenance: 'uploaded', url: link('b') }],
    floor_plans: [{ name: 'Upper', image_url: link('c') }],
  }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  // The fetch stub returns a Node Response. A jsdom Blob can be coerced to
  // the text "[object Blob]" instead of the GLB bytes by that constructor.
  vi.stubGlobal('Blob', NodeBlob)
  const fetchAsset = globalThis.fetch
  let current: Blob
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: (blob: Blob) => { current = blob; return 'blob:protected' },
    revokeObjectURL: revoke,
  }))
  vi.stubGlobal('fetch', (request: RequestInfo | URL, init?: RequestInit) =>
    request === 'blob:protected' ? Promise.resolve(new Response(current)) : fetchAsset(request, init))
  media.mockImplementation(request => Promise.resolve(request.url.endsWith('b') ? triangle() : image()))
  mount(true)
  const approval = screen.getByRole('button', { name: 'Approve' })
  expect(approval).toBeDisabled()
  expect(await screen.findByText(/Geometry preview without WebGL/, {}, { timeout: 2400 })).toBeVisible()
  fireEvent.click(screen.getByText('Mark reviewed'))
  expect(await screen.findByText('1 of 2 reviewed')).toBeVisible()
  await screen.findByAltText('Floor plan for moderation')
  const selector = screen.getByRole('combobox', { name: 'Review scene' })
  // The transfer succeeds, but the second GLB is truncated.
  media.mockResolvedValueOnce(image('model/gltf-binary'))
  fireEvent.change(selector, { target: { value: '0' } })
  expect(await screen.findByText('Protected item unavailable')).toBeVisible()
  expect(screen.getByText('0 of 2 reviewed')).toBeVisible()
  fireEvent.change(selector, { target: { value: '1' } })
  await reviewImage()
  expect(approval).toBeDisabled()
  expect(await screen.findByText(/Geometry preview without WebGL/)).toBeVisible()
  fireEvent.click(screen.getByText('Mark reviewed'))
  expect(approval).toBeEnabled()
  expect(submit).not.toHaveBeenCalled()
})

async function openApproval() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query, matches: query.includes('prefers-reduced-motion'),
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }))
  const store = createStore()
  render(<Provider store={store}>
    <MemoryRouter initialEntries={['/tours/moderation']}><TourModerationPage /></MemoryRouter>
  </Provider>)
  fireEvent.click(await screen.findByRole('button', { name: 'Approve' }))
  const dialog = await screen.findByRole('dialog', { name: 'Approve tour' })
  const approval = within(dialog).getByRole('button', { name: 'Approve' })
  expect(approval).toBeDisabled()
  await reviewImage()
  expect(approval).toBeEnabled()
  return { store, dialog, approval }
}

it('requires the active preview request and session even when the revision stays the same', async () => {
  const { store, approval } = await openApproval()
  await act(async () => {
    await store.dispatch(toursAdminApi.endpoints.getTourPreview.initiate('t', { forceRefetch: true }))
  })
  await waitFor(() => expect(approval).toBeDisabled())
  await reviewImage()
  expect(approval).toBeEnabled()
  act(() => { store.dispatch(setCredentials({ token: 'third', user: { ...user, id: 2, supabase_user_id: 'other' } })) })
  await waitFor(() => expect(approval).toBeDisabled())
  expect(submit).not.toHaveBeenCalled()
  await reviewImage()
  expect(approval).toBeEnabled()
  fireEvent.click(approval)
  await waitFor(() => expect(submit).toHaveBeenCalledOnce())
  const request = submit.mock.calls[0][0]
  expect(request.headers.get('authorization')).toBe('Bearer third')
  expect(await request.json()).toStrictEqual({ action: 'approve', expected_review_revision: 'rev' })
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Tour approved' })))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

it('shows an error in the approval dialog and toast when the reviewed tour disappears', async () => {
  const { dialog, approval } = await openApproval()
  submit.mockResolvedValueOnce(Response.json({ error: { code: 'TOUR_NOT_FOUND', message: 'Tour not found' } }, { status: 404 }))
  fireEvent.click(approval)
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({
    title: 'Could not moderate the tour', description: 'Tour not found', variant: 'destructive',
  })))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Tour not found')
})
