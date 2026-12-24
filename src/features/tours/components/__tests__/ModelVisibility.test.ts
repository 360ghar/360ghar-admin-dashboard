import {
  Bone, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Line, Matrix4, Mesh, MeshBasicMaterial,
  Points, PointsMaterial, Scene, Skeleton, SkinnedMesh, Vector3,
} from 'three'
import { expect, it, vi } from 'vitest'
import { ProjectionLimitError, visibleBounds } from '../ModelVisibility'

it('frames the transformed visible mesh without distant transparent or hidden geometry', () => {
  const points = new Points(new BoxGeometry(), new PointsMaterial({ transparent: true, opacity: 0 }))
  points.position.z = 1000
  const hidden = new Group().add(new Mesh(new BoxGeometry(500, 500, 500)))
  hidden.visible = false
  const parent = new Mesh(new BoxGeometry(100, 100, 100), new MeshBasicMaterial({ visible: false }))
  const solid = new Mesh(new BoxGeometry(2, 4, 6), new MeshBasicMaterial({ opacity: 0 }))
  parent.position.x = 3
  solid.position.y = 4
  parent.add(solid)
  const scene = new Scene().add(points, hidden, parent)
  scene.position.z = 5
  const box = visibleBounds(scene)
  expect(box.getCenter(new Vector3()).toArray()).toEqual([3, 4, 5])
  expect(box.getSize(new Vector3()).toArray()).toEqual([2, 4, 6])
  solid.material.alphaTest = 0.5
  expect(visibleBounds(scene).isEmpty()).toBe(true)
})

it('frames every instance in WebGL mode without changing local geometry bounds', () => {
  const mesh = new InstancedMesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial(), 2)
  mesh.geometry.computeBoundingBox()
  const local = mesh.geometry.boundingBox
  expect(local).not.toBeNull()
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(6, 0, 0))
  mesh.position.y = 1
  const box = visibleBounds(mesh)
  expect(box.min.toArray()).toEqual([-1, 0, -1])
  expect(box.max.toArray()).toEqual([7, 2, 1])
  expect(mesh.geometry.boundingBox).toBe(local)
  expect(local?.min.toArray()).toEqual([-1, -1, -1])
  expect(local?.max.toArray()).toEqual([1, 1, 1])
})

function grouped(indexed: boolean) {
  const geometry = new BufferGeometry()
  // The two outer triangles share the visible material but lie outside drawRange.
  const offsets = [-400, 0, 600, -700, 50, 400]
  const positions = (indexed ? [...offsets].reverse() : offsets)
    .flatMap(x => [x, 0, 0, x + 2, 0, 0, x, 4, 6])
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  if (indexed) geometry.setIndex([15, 16, 17, 12, 13, 14, 9, 10, 11, 6, 7, 8, 3, 4, 5, 0, 1, 2])
  geometry.addGroup(0, 6, 0)
  geometry.addGroup(6, 3, 1)
  geometry.addGroup(9, 3, 2)
  geometry.addGroup(12, 6, 0)
  geometry.setDrawRange(3, 12)
  return new Mesh(geometry, [
    new MeshBasicMaterial(),
    new MeshBasicMaterial({ visible: false }),
    new MeshBasicMaterial({ transparent: true, opacity: 0 }),
  ])
}

it.each([true, false])('intersects visible groups with both draw range edges (indexed %s)', indexed => {
  const mesh = grouped(indexed)
  const box = visibleBounds(mesh)
  expect(box.min.toArray()).toEqual([0, 0, 0])
  expect(box.max.toArray()).toEqual([52, 4, 6])
  mesh.geometry.setDrawRange(3, 3)
  expect(visibleBounds(mesh).max.toArray()).toEqual([2, 4, 6])
  mesh.geometry.setDrawRange(6, 6)
  expect(visibleBounds(mesh).isEmpty()).toBe(true)
  mesh.geometry.setDrawRange(0, Infinity)
  const full = visibleBounds(mesh)
  expect(full.min.toArray()).toEqual([-400, 0, 0])
  expect(full.max.toArray()).toEqual([402, 4, 6])
})

it('excludes off-range triangles even with a single material', () => {
  const { geometry } = grouped(true)
  geometry.setDrawRange(12, 3)
  const box = visibleBounds(new Mesh(geometry, new MeshBasicMaterial()))
  expect(box.min.toArray()).toEqual([50, 0, 0])
  expect(box.max.toArray()).toEqual([52, 4, 6])
})

it.each(['mesh', 'points', 'instances'])('ignores unreferenced vertices at the default draw range for %s', kind => {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([
    0, 0, 0, 1_000_000, 0, 0, 2, 0, 0, 0, 4, 6, 2, 4, 6,
  ], 3))
  // More indices than positions still doesn't imply every vertex is used.
  geometry.setIndex([0, 2, 3, 3, 2, 4])
  geometry.computeBoundingBox()
  const object = kind === 'points' ? new Points(geometry, new PointsMaterial())
    : kind === 'instances' ? new InstancedMesh(geometry, new MeshBasicMaterial(), 2)
      : new Mesh(geometry, new MeshBasicMaterial())
  if (object instanceof InstancedMesh) object.setMatrixAt(1, new Matrix4().makeTranslation(8, 0, 0))
  const box = visibleBounds(object)
  expect(box.min.toArray()).toEqual([0, 0, 0])
  expect(box.max.toArray()).toEqual([kind === 'instances' ? 10 : 2, 4, 6])
  expect(geometry.boundingBox?.max.toArray()).toEqual([1_000_000, 4, 6])
})

it('applies instance and parent transforms only to visible indexed group primitives', () => {
  const { geometry, material } = grouped(true)
  geometry.setDrawRange(3, 9)
  const mesh = new InstancedMesh(geometry, material, 2)
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(-8, 0, 6))
  mesh.position.x = 1
  const parent = new Group().add(mesh)
  parent.scale.x = 2
  parent.position.y = 3
  const box = visibleBounds(parent)
  expect(box.min.toArray()).toEqual([-14, 3, 0])
  expect(box.max.toArray()).toEqual([6, 7, 12])
})

it('stops an oversized indexed CPU preview before reading any positions', () => {
  const { geometry } = grouped(true)
  geometry.setDrawRange(0, Infinity)
  Object.defineProperty(geometry.index, 'count', { value: 3_000_000 })
  geometry.index!.getX = () => { throw Error('unexpected index read') }
  const mesh = new Mesh(geometry, new MeshBasicMaterial())
  expect(() => visibleBounds(mesh, true)).toThrow(ProjectionLimitError)
})

it('rejects oversized non-indexed CPU geometry before computing uncached bounds or reading positions', () => {
  const geometry = new BufferGeometry()
  const position = new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)
  Object.defineProperty(position, 'count', { value: 3_000_000 })
  geometry.setAttribute('position', position)
  const mesh = new Mesh(geometry, new MeshBasicMaterial())
  const compute = vi.spyOn(geometry, 'computeBoundingBox')
  const read = vi.spyOn(position, 'getX').mockImplementation(() => { throw Error('unexpected position read') })
  expect(geometry.boundingBox).toBeNull()
  expect(() => visibleBounds(mesh, true)).toThrow(ProjectionLimitError)
  expect(compute).not.toHaveBeenCalled()
  expect(read).not.toHaveBeenCalled()
})

it('rejects large instanced CPU previews before visiting any instance matrices', () => {
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 1)
  mesh.count = 3_000_000
  const read = vi.spyOn(mesh, 'getMatrixAt').mockImplementation(() => { throw Error('unexpected instance read') })
  expect(() => visibleBounds(mesh, true)).toThrow(ProjectionLimitError)
  expect(read).not.toHaveBeenCalled()
})

it('counts inactive mesh morph targets in the CPU framing budget', () => {
  const geometry = new BufferGeometry()
  const position = new Float32BufferAttribute([0, 0, 0], 3)
  Object.defineProperty(position, 'count', { value: 1_200_000 })
  geometry.setAttribute('position', position)
  geometry.morphAttributes.position = [position]
  const mesh = new Mesh(geometry, new MeshBasicMaterial())
  const read = vi.spyOn(mesh, 'getVertexPosition').mockImplementation(() => { throw Error('unexpected vertex read') })
  expect(() => visibleBounds(mesh, true)).toThrow(ProjectionLimitError)
  expect(read).not.toHaveBeenCalled()
})

it.each(['points', 'line'])('does not charge inactive morphs for CPU %s framing', kind => {
  const geometry = new BufferGeometry()
  const position = new Float32BufferAttribute(new Float32Array(1200 * 3), 3)
  position.setXYZ(1199, 2, 4, 6)
  geometry.setAttribute('position', position)
  const target = position.clone()
  target.setXYZ(0, 100, 100, 100)
  geometry.morphAttributes.position = Array.from({ length: 2000 }, () => target)
  const object = kind === 'points' ? new Points(geometry) : new Line(geometry)
  const read = vi.spyOn(target, 'getX')
  const box = visibleBounds(object, true)
  expect(box.min.toArray()).toEqual([0, 0, 0])
  expect(box.max.toArray()).toEqual([2, 4, 6])
  expect(read).not.toHaveBeenCalled()
})

it.each(['mesh', 'points', 'line', 'skinned mesh'])('requires WebGL before framing an active %s morph', kind => {
  const geometry = new BufferGeometry()
  const position = new Float32BufferAttribute([0, 0, 0, 2, 0, 0, 0, 4, 6], 3)
  geometry.setAttribute('position', position)
  geometry.morphAttributes.position = [new Float32BufferAttribute([100, 0, 0, 102, 0, 0, 100, 4, 6], 3)]
  const object = kind === 'points' ? new Points(geometry)
    : kind === 'line' ? new Line(geometry)
      : kind === 'mesh' ? new Mesh(geometry) : new SkinnedMesh(geometry)
  if (object instanceof SkinnedMesh) {
    geometry.setAttribute('skinIndex', new Float32BufferAttribute(new Float32Array(12), 4))
    geometry.setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4))
    object.bind(new Skeleton([new Bone()]))
  }
  object.morphTargetInfluences![0] = 1
  const read = vi.spyOn(position, 'getX')
  expect(() => visibleBounds(object, true)).toThrow(ProjectionLimitError)
  expect(read).not.toHaveBeenCalled()
  expect(visibleBounds(object).max.toArray()).toEqual([102, 4, 6])
})

it.each([
  { relative: false, min: [51, -2, 4], max: [53, 2, 10] },
  { relative: true, min: [52, 0, 7], max: [55, 6, 16] },
])('frames only the active WebGL morph on points and lines (relative $relative)', ({ relative, min, max }) => {
  for (const indexed of [false, true]) {
    const geometry = new BufferGeometry()
    // Indexed data includes a distant unused vertex in both the base and the target.
    const unused = indexed ? [10_000, 10_000, 10_000] : []
    geometry.setAttribute('position', new Float32BufferAttribute([2, 4, 6, 4, 4, 6, 2, 8, 12, ...unused], 3))
    geometry.morphAttributes.position = [
      new Float32BufferAttribute([100, -8, 2, 102, -8, 2, 100, -4, 8, ...unused], 3),
    ]
    geometry.morphTargetsRelative = relative
    if (indexed) geometry.setIndex([2, 0, 1])
    for (const object of [new Points(geometry), new Line(geometry)]) {
      object.morphTargetInfluences![0] = 0.5
      const bounds = visibleBounds(object)
      expect(bounds.min.toArray()).toEqual(min)
      expect(bounds.max.toArray()).toEqual(max)
    }
  }
})
