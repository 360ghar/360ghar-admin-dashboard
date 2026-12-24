import { Box3, InstancedMesh, Line, Matrix4, Mesh, NormalBlending, Points, SkinnedMesh, Vector3, type BufferGeometry, type Material, type Object3D } from 'three'

// Limit memory explicitly. A partial drawing must never pass as a complete inspection.
export class ProjectionLimitError extends Error {
  constructor() {
    super('This model exceeds the CPU preview limit. Use a WebGL device to inspect it.')
    this.name = 'ProjectionLimitError'
  }
}

export function opacity(material: Material, alpha: number) {
  const value = material.opacity * alpha
  if (material.alphaTest > 0 && value < material.alphaTest) return 0
  // Three tests the combined alpha before its OPAQUE shader forces a solid fragment.
  const opaque = !material.transparent && material.blending === NormalBlending && !material.alphaToCoverage
  return opaque ? 1 : value
}

export function visible(material: Material | undefined): material is Material {
  return !!material?.visible && opacity(material, 1) > 0
}

export function hasVisibleMaterial(material: Material | Material[]) {
  return Array.isArray(material) ? material.some(visible) : visible(material)
}

// Three uses a material array only through geometry groups. Intersect each
// active group with the draw range in index space before reading positions.
function rangeBounds(object: Mesh | Line | Points, activeMorph: boolean, budget: { reads: number }) {
  const { geometry, material } = object
  const { index, attributes: { position }, drawRange } = geometry
  const count = index?.count ?? position.count
  const box = new Box3(), vertex = new Vector3()
  const groups = Array.isArray(material) ? geometry.groups : [{ start: 0, count, materialIndex: 0 }]
  for (const group of groups) {
    if (Array.isArray(material) && !visible(material[group.materialIndex ?? 0])) continue
    const start = Math.max(0, drawRange.start, group.start)
    const end = Math.min(count, drawRange.start + drawRange.count, group.start + group.count)
    if (end <= start) continue
    // Points and lines read the raw position unless WebGL deforms them.
    const morphs = object instanceof Mesh || activeMorph ? geometry.morphAttributes.position?.length ?? 0 : 0
    const reads = (end - start) * (1 + morphs)
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || reads > budget.reads) {
      throw new ProjectionLimitError()
    }
    budget.reads -= reads
    for (let i = start; i < end; i++) {
      const id = index ? index.getX(i) : i
      if (object instanceof Mesh) object.getVertexPosition(id, vertex)
      // Points and lines share the same morph attributes and influence
      // weights as Mesh but have no getVertexPosition method of their own.
      else if (activeMorph) Mesh.prototype.getVertexPosition.call(object, id, vertex)
      else vertex.fromBufferAttribute(position, id)
      box.expandByPoint(vertex)
    }
  }
  return box
}

// Box3.setFromObject includes hidden descendants. Frame only the primitives
// that can appear, including visible children of a transparent parent mesh.
export function visibleBounds(root: Object3D, cpu = false) {
  // Framing precedes projection. Bound position reads even on the first load
  // using the combined point and mixed-mesh limits of the CPU renderer.
  const budget = { reads: cpu ? 2_000_000 + 3 * 131_072 : Infinity }
  const box = new Box3(), part = new Box3()
  // A glTF accessor can include unused positions. Scan the indices once
  // per shared static primitive, never once per instance or camera frame.
  const referenced = new Map<BufferGeometry, Box3>()
  root.updateWorldMatrix(true, true)
  root.traverseVisible(node => {
    if (!(node instanceof Mesh || node instanceof Points || node instanceof Line)) return
    const drawable = node as Mesh | Points | Line
    if (!hasVisibleMaterial(drawable.material)) return
    // The CPU raster uses the original positions. Never frame a deformed
    // model and then let the reviewer approve its undeformed geometry.
    const activeMorph = drawable.morphTargetInfluences?.some(weight => weight !== 0) ?? false
    if (cpu && (node instanceof InstancedMesh || node instanceof SkinnedMesh || activeMorph)) {
      throw new ProjectionLimitError()
    }
    const { geometry, material } = drawable
    const { drawRange, index } = geometry
    // Even non-indexed buffers must pass the read budget on the CPU path.
    // BufferGeometry.computeBoundingBox() can otherwise scan all positions.
    if (cpu || activeMorph || index || Array.isArray(material) || drawRange.start !== 0 || drawRange.count !== Infinity) {
      const shared = !Array.isArray(material) && !(node instanceof SkinnedMesh) &&
        !geometry.morphAttributes.position?.length
      let local = shared ? referenced.get(geometry) : undefined
      if (!local) {
        local = rangeBounds(drawable, activeMorph, budget)
        if (shared) referenced.set(geometry, local)
      }
      if (local.isEmpty()) return
      if (node instanceof InstancedMesh) {
        const matrix = new Matrix4()
        for (let i = 0; i < node.count; i++) {
          node.getMatrixAt(i, matrix)
          box.union(part.copy(local).applyMatrix4(matrix.premultiply(node.matrixWorld)))
        }
      } else {
        box.union(part.copy(local).applyMatrix4(node.matrixWorld))
      }
      return
    }
    // For a full non-indexed primitive, every position contributes.
    const source = node instanceof InstancedMesh || node instanceof SkinnedMesh ? node : drawable.geometry
    if (!source.boundingBox) source.computeBoundingBox()
    if (source.boundingBox) box.union(part.copy(source.boundingBox).applyMatrix4(node.matrixWorld))
  })
  return box
}
