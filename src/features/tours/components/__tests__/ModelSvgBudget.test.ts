import {
  BufferGeometry, DirectionalLight, Float32BufferAttribute, InstancedMesh, InterleavedBuffer,
  InterleavedBufferAttribute, Line, LineSegments, Mesh, MeshBasicMaterial, PerspectiveCamera,
  Points, PointsMaterial, Scene, Uint16BufferAttribute, type Object3D,
} from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { projectModel } from '../ModelProjection'
import { ProjectionLimitError } from '../ModelRaster'

afterEach(() => { vi.restoreAllMocks() })

function geometry(vertices: number, indices?: number) {
  const result = new BufferGeometry()
  result.setAttribute('position', new Float32BufferAttribute(new Float32Array(vertices * 3), 3))
  if (indices !== undefined) result.setIndex(new Uint16BufferAttribute(new Uint16Array(indices), 1))
  result.setDrawRange(0, 3) // The installed SVG Projector ignores this limit.
  return result
}

// Never draw the large test cases. Rejection must happen before constructing SVGRenderer.
function preview(...objects: Object3D[]) {
  return projectModel(new Scene().add(...objects), new PerspectiveCamera()).element
}

it.each([
  ['indexed triangles', (n: number) => new Mesh(geometry(3, n * 3))],
  ['unindexed triangles', (n: number) => new Mesh(geometry(n * 3))],
  ['indexed segments', (n: number) => new LineSegments(geometry(2, n * 2))],
  ['unindexed segments', (n: number) => new LineSegments(geometry(n * 2))],
  ['line strip', (n: number) => new Line(geometry(n + 1))],
] as const)('bounds SVG %s even with a tiny drawRange', (_, make) => {
  expect(preview(make(16_384))).toBeInstanceOf(SVGElement)
  expect(() => preview(make(16_385))).toThrow(ProjectionLimitError)
})

it('counts repeated mesh nodes and lines against the same SVG budget', () => {
  const shared = geometry(3, 8192 * 3)
  const first = new Mesh(shared), second = new Mesh(shared)
  expect(preview(first, second)).toBeInstanceOf(SVGElement)
  expect(() => preview(first, second, new LineSegments(geometry(2)))).toThrow(ProjectionLimitError)
})

it.each([true, false])('charges repeated SVG groups, indexed=%s', indexed => {
  const source = indexed ? geometry(3, 8192 * 3) : geometry(8192 * 3)
  const mesh = new Mesh(source, [new MeshBasicMaterial()])
  source.addGroup(0, 8192 * 3, 0)
  source.addGroup(0, 8192 * 3, 0)
  expect(preview(mesh)).toBeInstanceOf(SVGElement)
  source.addGroup(0, 3, 0)
  expect(() => preview(mesh)).toThrow(ProjectionLimitError)
})

it('bounds group traversal even for zero-count groups', () => {
  const source = geometry(3)
  source.groups.length = 16_385
  Object.defineProperty(source.groups, 0, { get() { throw Error('visited oversized group list') } })
  expect(() => preview(new Mesh(source))).toThrow(ProjectionLimitError)
})

it.each([[-1, 3], [0, Infinity], [Number.NaN, 3], [0, 0.5], [1, 3]])(
  'refuses invalid group start %s and count %s',
  (start, count) => {
    const source = geometry(3)
    source.addGroup(start, count)
    expect(() => preview(new Mesh(source))).toThrow(ProjectionLimitError)
  },
)

it('bounds projected positions even for tiny indices, before cloning or constructing SVG', () => {
  expect(preview(new Mesh(geometry(65_536, 3)))).toBeInstanceOf(SVGElement)
  const oversize = new Mesh(geometry(65_537, 3))
  const clone = vi.spyOn(oversize, 'clone')
  const create = vi.spyOn(document, 'createElementNS')
  const hidden = new Points(geometry(1), new PointsMaterial({ transparent: true, opacity: 0 }))
  expect(() => preview(oversize, new LineSegments(geometry(2)), hidden)).toThrow(ProjectionLimitError)
  expect(clone).not.toHaveBeenCalled()
  expect(create).not.toHaveBeenCalled()
})

it('counts the entire raw position array and ignores filtered transparent clouds', () => {
  const source = geometry(65_537, 3)
  Object.defineProperty(source.attributes.position, 'count', { value: 3 })
  expect(() => preview(new Mesh(source))).toThrow(ProjectionLimitError)
  const hidden = new Points(source, new PointsMaterial({ transparent: true, opacity: 0 }))
  expect(preview(hidden, new LineSegments(geometry(2)))).toBeInstanceOf(SVGElement)
})

it.each(['position', 'normal', 'uv', 'color'])('refuses interleaved SVG %s data even below the work caps', name => {
  const source = geometry(3, 3)
  const data = new InterleavedBuffer(new Float32Array(3 * 6), 6)
  source.setAttribute(name, new InterleavedBufferAttribute(data, name === 'uv' ? 2 : 3, 0))
  expect(() => preview(new Mesh(source))).toThrow(ProjectionLimitError)
})

it.each(['SVG', 'raster'])('requires WebGL for instanced meshes on the %s path', path => {
  const mesh = new InstancedMesh(geometry(3), new MeshBasicMaterial(), 2)
  const points = path === 'raster' ? [new Points(geometry(1))] : []
  expect(() => preview(mesh, ...points)).toThrow(ProjectionLimitError)
})

it('bounds position morphs and auxiliary attribute visits', () => {
  const source = geometry(4096, 3)
  const mesh = new Mesh(source)
  source.morphAttributes.position = Array(64).fill(source.attributes.position)
  expect(preview(mesh)).toBeInstanceOf(SVGElement)
  source.setAttribute('uv', new Float32BufferAttribute([0, 0], 2))
  expect(() => preview(mesh)).toThrow(ProjectionLimitError)
})

it('bounds per-triangle light visits on a mesh-only preview', () => {
  const mesh = new Mesh(geometry(3, 16_384 * 3))
  const lights = Array.from({ length: 16 }, () => new DirectionalLight())
  expect(preview(mesh, ...lights)).toBeInstanceOf(SVGElement)
  expect(() => preview(mesh, ...lights, new DirectionalLight())).toThrow(ProjectionLimitError)
})
