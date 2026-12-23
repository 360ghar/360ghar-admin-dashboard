import { Box3, InstancedMesh, Line, Mesh, NormalBlending, Points, SkinnedMesh, type Material, type Object3D } from 'three'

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

// Box3.setFromObject includes hidden descendants. Frame only the primitives
// that can appear, including visible children of a transparent parent mesh.
export function visibleBounds(root: Object3D) {
  const box = new Box3(), part = new Box3()
  root.updateWorldMatrix(true, true)
  root.traverseVisible(node => {
    if (!(node instanceof Mesh || node instanceof Points || node instanceof Line)) return
    const drawable = node as Mesh | Points | Line
    if (!hasVisibleMaterial(drawable.material)) return
    const source = node instanceof InstancedMesh || node instanceof SkinnedMesh ? node : drawable.geometry
    if (!source.boundingBox) source.computeBoundingBox()
    if (source.boundingBox) box.union(part.copy(source.boundingBox).applyMatrix4(node.matrixWorld))
  })
  return box
}
