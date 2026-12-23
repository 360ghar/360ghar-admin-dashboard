import {
  BufferGeometry, Float32BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute,
  Mesh, MeshBasicMaterial, PlaneGeometry, PerspectiveCamera, Points, Scene, Uint8BufferAttribute, Uint16BufferAttribute,
} from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { projectModel } from '../ModelProjection'

afterEach(() => {
  vi.restoreAllMocks()
})

// Each encoding represents the same linear RGB value. GLB COLOR_0 may
// also share a buffer with other vertex attributes.
it.each([
  { encoding: 'normalized byte', color: new Uint8BufferAttribute([64, 128, 192, 255], 4, true) },
  { encoding: 'normalized short', color: new Uint16BufferAttribute([64 * 257, 128 * 257, 192 * 257], 3, true) },
  { encoding: 'float', color: new Float32BufferAttribute([64 / 255, 128 / 255, 192 / 255], 3) },
  {
    encoding: 'interleaved normalized byte',
    color: new InterleavedBufferAttribute(new InterleavedBuffer(new Uint8Array([0, 64, 128, 192]), 4), 3, 1, true),
  },
])('projects $encoding GLB vertex colors into the same sRGB pixel', ({ color }) => {
  const pixels = { data: new Uint8ClampedArray(4) }
  const context = { createImageData: () => pixels, putImageData: vi.fn() }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(context as unknown as CanvasRenderingContext2D)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([0, 0, -1], 3))
  geometry.setAttribute('color', color)
  const scene = new Scene().add(new Points(geometry))
  const preview = projectModel(scene, new PerspectiveCamera())
  preview.resize(1, 1)
  preview.draw()
  expect(context.putImageData).toHaveBeenCalledWith(pixels, 0, 0)
  expect([...pixels.data]).toEqual([137, 188, 225, 255])
})

it('keeps point colours in a mixed mesh and point preview and hides points behind a face', () => {
  const pixels = { data: new Uint8ClampedArray(12) }
  const context = { createImageData: () => pixels, putImageData: vi.fn() }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(context as unknown as CanvasRenderingContext2D)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([-2, 0, -1, 0, 0, -3], 3))
  geometry.setAttribute('color', new Uint8BufferAttribute([64, 128, 192, 0, 255, 0], 3, true))
  const points = new Points(geometry)
  const plane = new Mesh(new PlaneGeometry(8, 2), new MeshBasicMaterial({ color: 0xff0000 }))
  plane.position.z = -2
  const preview = projectModel(new Scene().add(plane, points), new PerspectiveCamera(90, 3))
  preview.resize(3, 1)
  preview.draw()
  expect([...pixels.data.slice(0, 4)]).toEqual([137, 188, 225, 255])
  expect([...pixels.data.slice(4, 8)]).toEqual([255, 0, 0, 255])
  expect(points.visible).toBe(true)
  expect(plane.visible).toBe(true)
})
