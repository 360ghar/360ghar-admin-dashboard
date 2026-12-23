import { render, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import ModelCanvas from '../ModelCanvas'

const lifecycle = vi.hoisted(() => ({
  releaseSplats: vi.fn(),
  releaseSpark: vi.fn(),
  releaseRenderer: vi.fn(),
  sort: vi.fn(),
}))

vi.mock('three', async importOriginal => {
  const three = await importOriginal<typeof import('three')>()
  return {
    ...three,
    WebGLRenderer: class {
      domElement: HTMLCanvasElement
      constructor({ canvas }: { canvas: HTMLCanvasElement }) { this.domElement = canvas }
      dispose = lifecycle.releaseRenderer
      setPixelRatio = vi.fn()
      setAnimationLoop = vi.fn()
      setSize = vi.fn()
      render = vi.fn()
    },
  }
})

vi.mock('@sparkjsdev/spark', async () => {
  const { Object3D, Box3, Vector3 } = await import('three')
  return {
    SplatFileType: { SPZ: 'spz' },
    SplatMesh: class extends Object3D {
      initialized = Promise.resolve()
      getBoundingBox() { return new Box3(new Vector3(), new Vector3(1, 1, 1)) }
      dispose = lifecycle.releaseSplats
    },
    SparkRenderer: class extends Object3D {
      activeSplats = 0
      update = lifecycle.sort
      dispose = lifecycle.releaseSpark
    },
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('invalidates review and immediately releases the decoded model when the first frame is blank', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as WebGL2RenderingContext)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('model')))
  vi.stubGlobal('ResizeObserver', class {
    observe = vi.fn()
    disconnect = vi.fn()
  })
  const onReady = vi.fn()
  const { container, unmount } = render(<ModelCanvas world={{
    id: 'model', tour_id: 'tour', format: 'spz', kind: 'splat', status: 'ready',
    provenance: 'uploaded', url: 'blob:model', created_at: '', updated_at: '',
  }} onReady={onReady} />)

  await waitFor(() => expect(onReady).toHaveBeenCalledWith(false))
  expect(lifecycle.sort).toHaveBeenCalledOnce()
  expect(onReady).not.toHaveBeenCalledWith(true)
  expect(container.querySelector('canvas')).toBeNull()
  expect(lifecycle.releaseSplats).toHaveBeenCalledOnce()
  expect(lifecycle.releaseSpark).toHaveBeenCalledOnce()
  expect(lifecycle.releaseRenderer).toHaveBeenCalledOnce()
  unmount()
  expect(lifecycle.releaseSplats).toHaveBeenCalledOnce()
  expect(lifecycle.releaseSpark).toHaveBeenCalledOnce()
  expect(lifecycle.releaseRenderer).toHaveBeenCalledOnce()
})
