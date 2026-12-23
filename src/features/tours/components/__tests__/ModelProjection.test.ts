import type { SplatMesh } from '@sparkjsdev/spark'
import {
  BufferGeometry, Float32BufferAttribute, Group, InterleavedBuffer, InterleavedBufferAttribute,
  BackSide, Color, DoubleSide, Line, LineBasicMaterial, LineLoop, LineSegments, Matrix4, Mesh, MeshBasicMaterial,
  PointsMaterial, PlaneGeometry,
  PerspectiveCamera, Points, Scene, Uint8BufferAttribute, Uint16BufferAttribute, Vector3,
} from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { projectModel } from '../ModelProjection'
import { ProjectionLimitError } from '../ModelRaster'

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
  const scene = new Scene().add(new Points(geometry, new PointsMaterial({ vertexColors: true })))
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
  const points = new Points(geometry, new PointsMaterial({ vertexColors: true }))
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

function render(objects: Array<Points | Mesh | Line>, width = 1, height = 1, splats?: SplatMesh) {
  const pixels = { data: new Uint8ClampedArray(width * height * 4) }
  const context = { createImageData: () => pixels, putImageData: vi.fn() }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(context as unknown as CanvasRenderingContext2D)
  const scene = new Scene().add(...objects)
  const preview = projectModel(scene, new PerspectiveCamera(90, width / height, 0.2, 4), splats)
  preview.resize(width, height)
  preview.draw()
  return [...pixels.data]
}

function cloud(positions: number[] = [0, 0, -6], colors?: number[]) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  if (colors) geometry.setAttribute('color', new Uint8BufferAttribute(colors, 4, true))
  return new Points(geometry, new PointsMaterial({ vertexColors: true, transparent: true }))
}

function surface(z: number, color: number, opacity = 1) {
  const plane = new Mesh(new PlaneGeometry(28, 8), new MeshBasicMaterial({
    color, opacity, transparent: opacity < 1,
  }))
  plane.position.z = z
  return plane
}

function lineGeometry() {
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute([
    -0.5, 0, -2, 0, 0.5, -2, 0.5, 0, -2, 0, -0.5, -2,
  ], 3))
}

it.each([
  ['segments', new LineSegments(lineGeometry())],
  ['strip', new Line(lineGeometry())],
  ['loop', new LineLoop(lineGeometry())],
] as const)('requires WebGL instead of dropping %s from a mixed mesh and point preview', (_, line) => {
  expect(() => render([surface(-2, 0xff0000), cloud([0, 0, -1]), line])).toThrow(ProjectionLimitError)
})

it('requires WebGL for lines and points even without any mesh, but ignores hidden lines', () => {
  const line = new LineSegments(lineGeometry(), new LineBasicMaterial())
  const point = cloud([0, 0, -1], [255, 0, 0, 255])
  expect(() => render([line, point])).toThrow(ProjectionLimitError)
  line.visible = false
  expect(render([line, point])).toEqual([255, 0, 0, 255])
  line.visible = true
  line.material.visible = false
  expect(render([line, point])).toEqual([255, 0, 0, 255])
})

it('ignores transparent line primitives before choosing the point raster or rejecting loops', () => {
  const point = cloud([0, 0, -1], [255, 0, 0, 255])
  const material = new LineBasicMaterial({ transparent: true, opacity: 0 })
  const segments = new LineSegments(lineGeometry(), material)
  expect(render([segments, point])).toEqual([255, 0, 0, 255])
  expect(render([new LineLoop(lineGeometry(), material), point])).toEqual([255, 0, 0, 255])
  material.opacity = 0.25
  expect(() => render([segments, point])).toThrow(ProjectionLimitError)
  material.opacity = 0
  material.transparent = false
  expect(() => render([segments, point])).toThrow(ProjectionLimitError)
})

it('draws lines without projecting invisible clouds and keeps zero-opacity opaque lines solid', () => {
  const points = cloud([0, 0, -1])
  points.material.opacity = 0
  const line = new LineSegments(lineGeometry(), new LineBasicMaterial({ opacity: 0 }))
  const parent = new Group().add(line)
  parent.position.x = 0.75
  const scene = new Scene().add(points, parent)
  const preview = projectModel(scene, new PerspectiveCamera(90, 1))
  preview.resize(32, 32)
  preview.draw()
  expect(preview.element).toBeInstanceOf(SVGElement)
  const path = preview.element.querySelector('path')
  expect(path?.getAttribute('style')).toContain('stroke-opacity:1')
  // At z = -2 the first x, translated from -0.5 to 0.25, maps to 2 SVG units.
  expect(Number.parseFloat(path?.getAttribute('d')?.slice(1) ?? '')).toBeCloseTo(2)
  expect(line.material.opacity).toBe(0)
  expect(line.parent).toBe(parent)
  expect(points.visible).toBe(true)
  points.material.transparent = false
  expect(() => projectModel(scene, new PerspectiveCamera())).toThrow(ProjectionLimitError)
})

it('does not approve an empty preview when all points are transparent', () => {
  const points = cloud([0, 0, -1])
  points.material.opacity = 0
  expect(() => render([points])).toThrow('No points to inspect')
})

function svgStyles(...objects: Array<Points | Mesh>) {
  const preview = projectModel(new Scene().add(...objects), new PerspectiveCamera(90, 1))
  expect(preview.element).toBeInstanceOf(SVGElement)
  preview.resize(32, 32)
  preview.draw()
  return Array.from(preview.element.querySelectorAll('path'), path => path.getAttribute('style'))
}

it.each(['transparent', 'hidden'])('uses SVG for a mesh beside a %s point cloud', reason => {
  const points = cloud([0, 0, -1])
  if (reason === 'transparent') points.material.opacity = 0
  else points.material.visible = false
  const mesh = surface(-2, 0x00ff00)
  const styles = svgStyles(points, mesh)
  expect(styles).toEqual([expect.stringContaining('fill-opacity:1')])
  expect(points.material.visible).toBe(reason !== 'hidden')
  expect(points.material.opacity).toBe(reason === 'transparent' ? 0 : 1)
})

it.each([0, 0.375])('draws an opaque mesh with source opacity %s as solid SVG', value => {
  const mesh = surface(-2, 0xff0000)
  const original = mesh.material
  original.opacity = value
  expect(svgStyles(mesh)).toEqual([expect.stringContaining('fill-opacity:1')])
  expect(mesh.material).toBe(original)
  expect(original.opacity).toBe(value)
  expect(original.transparent).toBe(false)
})

it('preserves transparent material groups when correcting an opaque SVG face', () => {
  const solid = new MeshBasicMaterial({ color: 0xff0000, opacity: 0 })
  const glass = new MeshBasicMaterial({ color: 0x00ff00, transparent: true, opacity: 0.375 })
  const materials = [solid, glass]
  const mesh = new Mesh(new PlaneGeometry(1, 1), materials)
  mesh.geometry.addGroup(0, 3, 0)
  mesh.geometry.addGroup(3, 3, 1)
  mesh.position.z = -2
  expect(svgStyles(mesh)).toEqual(expect.arrayContaining([
    expect.stringContaining('fill-opacity:1'),
    expect.stringContaining('fill-opacity:0.375'),
  ]))
  expect(mesh.material).toBe(materials)
  expect(materials[0]).toBe(solid)
  expect(materials[1]).toBe(glass)
  expect([solid.opacity, glass.opacity]).toEqual([0, 0.375])
})

it('rejects an empty SVG preview of only invisible faces and lines', () => {
  const line = new LineSegments(lineGeometry(), new LineBasicMaterial({ transparent: true, opacity: 0 }))
  const mesh = surface(-2, 0xff0000)
  mesh.material.visible = false
  const scene = new Scene().add(line, mesh)
  expect(() => projectModel(scene, new PerspectiveCamera())).toThrow(/No visible geometry/)
})

it.each([
  ['indexed strip', new Line(lineGeometry().setIndex([0, 1, 2, 3]))],
  ['closed loop', new LineLoop(lineGeometry())],
] as const)('does not approve a partial SVG drawing for an unsupported %s', (_, line) => {
  expect(() => projectModel(new Scene().add(line), new PerspectiveCamera())).toThrow(ProjectionLimitError)
})

it.each([
  ['segments', new LineSegments(lineGeometry()), 2],
  ['indexed segments', new LineSegments(lineGeometry().setIndex([0, 1, 2, 3])), 2],
  ['strip', new Line(lineGeometry()), 3],
] as const)('preserves all %s in a line-only SVG preview', (_, line, count) => {
  const clone = vi.spyOn(line, 'clone')
  const preview = projectModel(new Scene().add(line), new PerspectiveCamera(90, 1))
  preview.resize(32, 32)
  preview.draw()
  expect(preview.element).toBeInstanceOf(SVGElement)
  const paths = Array.from(preview.element.querySelectorAll('path'), path => path.getAttribute('d'))
  expect(paths.join('').match(/L/g)).toHaveLength(count)
  expect(clone).not.toHaveBeenCalled()
})

it.each(['point', 'face'])('treats opaque %s material and vertex alpha like Three', kind => {
  const front = kind === 'point' ? cloud([0, 0, -1]) : surface(-1, 0xffffff)
  const rear = kind === 'point' ? surface(-2, 0x00ff00) : cloud([0, 0, -2], [0, 255, 0, 255])
  const rgba = Array(front.geometry.attributes.position.count).fill([1, 0, 0, 0.5]).flat()
  front.geometry.setAttribute('color', new Float32BufferAttribute(rgba, 4))
  front.material.vertexColors = true
  front.material.transparent = false
  expect(render([front, rear])).toEqual([255, 0, 0, 255])
  front.material.opacity = 0
  expect(render([front, rear])).toEqual([255, 0, 0, 255])
  front.material.opacity = 0.5
  front.material.alphaTest = 0.25
  expect(render([front, rear])).toEqual([255, 0, 0, 255])
  front.material.alphaTest = 0.3
  expect(render([front, rear])).toEqual([0, 255, 0, 255])
  front.material.transparent = true
  expect(render([front, rear])).toEqual([0, 255, 0, 255])
  front.material.alphaTest = 0.25
  expect(render([front, rear])).toEqual([64, 191, 0, 255])
  front.material.opacity = 0
  // Keep this pixel check on the raster with a drawable point beyond the far plane.
  expect(render([front, rear, cloud()])).toEqual([0, 255, 0, 255])
})

it('composites a translucent face once across the shared edge and preserves front and rear points', () => {
  const points = cloud([-2, 0, -1, 0, 0, -3], [0, 0, 255, 255, 0, 255, 0, 255])
  expect(render([surface(-2, 0xff0000, 0.5), points], 3)).toEqual([
    0, 0, 255, 255, 128, 128, 0, 255, 255, 0, 0, 128,
  ])
})

it('orders translucent points and faces per pixel independently of mesh traversal order', () => {
  const near = surface(-1, 0xff0000, 0.5)
  const back = surface(-3, 0x0000ff)
  const middle = cloud([0, 0, -2], [0, 255, 0, 128])
  const hidden = surface(-3.5, 0xffffff, 0.5)
  expect(render([near, middle, back, hidden])).toEqual([128, 64, 63, 255])
  expect(render([hidden, back, middle, near])).toEqual([128, 64, 63, 255])
})

it('interpolates normalized RGBA in linear space with reciprocal depth before sRGB conversion', () => {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, -1, 2, -2, -2, 0, 4, -4], 3))
  geometry.setAttribute('color', new Uint8BufferAttribute([
    255, 0, 0, 255, 0, 255, 0, 0, 0, 0, 255, 0,
  ], 4, true))
  geometry.setIndex([0, 1, 2])
  const material = new MeshBasicMaterial({ vertexColors: true, transparent: true })
  // Screen weights 1/4, 1/4, 1/2 become 1/2, 1/4, 1/4 after perspective correction.
  expect(render([new Mesh(geometry, material), cloud()])).toEqual([188, 137, 137, 128])
})

it.each([
  ['near', 1], ['far', -5],
] as const)('clips through the %s plane without losing a visible triangle', (_, z) => {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([-4, -4, -2, 4, -4, -2, 0, 4, z], 3))
  const material = new MeshBasicMaterial({ color: 0xff0000, side: DoubleSide })
  expect(render([new Mesh(geometry, material), cloud()])).toEqual([255, 0, 0, 255])
})

it('respects material sides on mirrored meshes and alpha-tested cutouts', () => {
  const plane = surface(-2, 0xff0000)
  plane.scale.x = -1
  const point = cloud([0, 0, -3], [0, 255, 0, 255])
  expect(render([plane, point])).toEqual([255, 0, 0, 255])
  plane.material.side = BackSide
  expect(render([plane, point])).toEqual([0, 255, 0, 255])
  plane.material.side = DoubleSide
  plane.material.opacity = 0.2
  plane.material.alphaTest = 0.5
  expect(render([plane, point])).toEqual([0, 255, 0, 255])
})

it('inspects odd-indexed points beyond the old 100k sampling limit', () => {
  const positions = new Float32Array(100_002 * 3).fill(42)
  positions.set([0, 0, -1], 100_001 * 3)
  const points = cloud()
  points.geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  expect(render([points])[3]).toBe(255)
})

it('requires WebGL before inspecting a point count that exceeds the CPU buffer budget', () => {
  const points = cloud()
  Object.defineProperty(points.geometry.attributes.position, 'count', { value: 2_000_001 })
  expect(() => render([points])).toThrow(/WebGL/)
})

it('draws the last odd splat with its opacity and does not treat its index as a stride', () => {
  const splats = {
    matrixWorld: new Matrix4(),
    numSplats: 100_002,
    updateMatrixWorld: vi.fn(),
    forEachSplat: (visit: (i: number, p: Vector3, s: null, q: null, opacity: number, color: Color) => void) => {
      const point = new Vector3(0, 0, -1), color = new Color(0xff0000)
      for (let i = 0; i < 100_002; i++) visit(i, point, null, null, i === 100_001 ? 0.5 : 0, color)
    },
  } as unknown as SplatMesh
  expect(render([], 1, 1, splats)).toEqual([255, 0, 0, 128])
})

it('composites three translucent layers over a transparent canvas without darkening the visible color', () => {
  const near = surface(-1, 0xff0000, 0.5)
  const middle = surface(-2, 0x00ff00, 0.5)
  const back = surface(-3, 0x0000ff, 0.5)
  expect(render([middle, near, back, cloud()])).toEqual([146, 73, 36, 223])
})

it('uses indexed point ranges, excludes hidden points, and applies the point material opacity', () => {
  const points = cloud([0, 0, -1, 0, 0, -3], [255, 0, 0, 255, 0, 255, 0, 255])
  points.geometry.setIndex([1, 0])
  points.geometry.setDrawRange(0, 1)
  points.material.opacity = 0.5
  const hidden = cloud([0, 0, -1])
  hidden.material.visible = false
  expect(render([hidden, points])).toEqual([0, 255, 0, 128])
})

it('discards a face entirely outside the near or far plane and leaves the point visible', () => {
  const points = cloud([0, 0, -1], [0, 255, 0, 255])
  expect(render([surface(-0.1, 0xff0000), surface(-5, 0xff0000), points])).toEqual([0, 255, 0, 255])
})

it('applies point vertex RGB and alpha only when the material opts in', () => {
  const points = cloud([0, 0, -1], [255, 0, 0, 64])
  points.material.color.setHex(0x2468ac)
  points.material.opacity = 0.5
  points.material.vertexColors = false
  expect(render([points])).toEqual([36, 104, 172, 128])
  points.material.vertexColors = true
  expect(render([points])).toEqual([36, 0, 0, 32])
})
