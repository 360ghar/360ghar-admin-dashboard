import type { SplatMesh } from '@sparkjsdev/spark'
import { Color, InstancedMesh, InterleavedBufferAttribute, Light, Line, LineLoop, LineSegments, Matrix4, Mesh, Points, Scene, Vector3, type Material, type PerspectiveCamera } from 'three'
import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js'
import { drawFaces, ModelRaster, ProjectionLimitError } from './ModelRaster'
import { hasVisibleMaterial, opacity, visible } from './ModelVisibility'

// Five float32s per point (RGB24 fits exactly). Require WebGL above 40 MB
// so we never present a sampled subset as the entire model.
const maxPoints = 2_000_000

// SVGRenderer builds and sorts a pool of JS objects on every draw. Three r187's
// Projector reads raw arrays without applying strides, ignores drawRange
// and visits repeated groups and shared geometry once per occurrence.
function checkSvgBudget(meshes: Mesh[], lines: Line[], lights: number) {
  let positions = 65_536, primitives = 16_384, groups = 16_384, auxiliary = 262_144
  function spend(left: number, count: number) {
    if (!Number.isSafeInteger(count) || count < 0 || count > left) throw new ProjectionLimitError()
    return left - count
  }
  function visits(attribute: { count: number; array: ArrayLike<number> }, stride: number) {
    if (attribute instanceof InterleavedBufferAttribute) throw new ProjectionLimitError()
    const { count, array } = attribute
    if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(array.length) || array.length < 0) {
      throw new ProjectionLimitError()
    }
    return Math.max(count, Math.ceil(array.length / stride))
  }
  for (const objects of [meshes, lines]) for (const object of objects) {
    const geometry = object.geometry
    const { position, color, normal, uv } = geometry.attributes
    if (!position) throw new ProjectionLimitError()
    const vertices = visits(position, 3)
    positions = spend(positions, vertices)
    const count = geometry.index ? visits(geometry.index, 1) : vertices
    if (color) auxiliary = spend(auxiliary, visits(color, 3))
    if (object instanceof Line) {
      // Indexed strips and loops have already been refused.
      const segments = object instanceof LineSegments ? Math.ceil(count / 2) : Math.max(0, count - 1)
      primitives = spend(primitives, segments)
      continue
    }
    if (normal) auxiliary = spend(auxiliary, visits(normal, 3))
    if (uv) auxiliary = spend(auxiliary, visits(uv, 2))
    auxiliary = spend(auxiliary, vertices * (geometry.morphAttributes.position?.length ?? 0))
    let faces = Math.ceil(count / 3)
    if (geometry.groups.length) {
      groups = spend(groups, geometry.groups.length)
      faces = 0
      for (const group of geometry.groups) {
        if (!group || !Number.isSafeInteger(group.start) || group.start < 0 ||
          !Number.isSafeInteger(group.count) || group.count < 0 || group.count > count - group.start) {
          throw new ProjectionLimitError()
        }
        faces += Math.ceil(group.count / 3)
      }
    }
    primitives = spend(primitives, faces)
    auxiliary = spend(auxiliary, faces * lights)
  }
}

// SVGRenderer uses the raw opacity, even for opaque materials and hidden groups.
function svgMaterial(material: Material) {
  const alpha = material.visible ? opacity(material, 1) : 0
  if (alpha === material.opacity) return material
  const copy = material.clone()
  copy.opacity = alpha
  return copy
}

// SVGRenderer expands even transparent point clouds. Project only the drawable
// objects, sharing geometry and preserving the source materials for WebGL.
function filteredSvgScene(scene: Scene) {
  const view = new Scene()
  scene.traverseVisible(node => {
    if (!(node instanceof Mesh || node instanceof Line || node instanceof Light)) return
    if (!(node instanceof Light) && !hasVisibleMaterial((node as Mesh | Line).material)) return
    const copy = node.clone(false)
    if (copy instanceof Line || copy instanceof Mesh) {
      const drawable = copy as Line | Mesh
      const { material } = drawable
      drawable.material = Array.isArray(material) ? material.map(svgMaterial) : svgMaterial(material)
    }
    copy.matrixAutoUpdate = false
    copy.matrix.copy(node.matrixWorld)
    view.add(copy)
  })
  return view
}

/** A rotatable CPU projection of the decoded private asset, without a second request. */
export function projectModel(scene: Scene, camera: PerspectiveCamera, splats?: SplatMesh) {
  const clouds: Points[] = []
  const meshes: Mesh[] = []
  const lines: Line[] = []
  let hasPoints = false, filterSvg = false, lights = 0
  if (!splats) {
    scene.updateMatrixWorld()
    scene.traverseVisible(node => {
      if (node instanceof Light) lights++
      if (!(node instanceof Points || node instanceof Mesh || node instanceof Line)) return
      if (node instanceof Points) hasPoints = true
      const { material } = node as Points | Mesh | Line
      if (!hasVisibleMaterial(material)) {
        filterSvg = true
        return
      }
      if (node instanceof Points) {
        clouds.push(node as Points)
        return
      }
      // Neither CPU renderer applies per-instance transforms.
      if (node instanceof InstancedMesh) throw new ProjectionLimitError()
      if (Array.isArray(material) || opacity(material, 1) !== material.opacity) filterSvg = true
      if (node instanceof Mesh) meshes.push(node as Mesh)
      if (node instanceof Line) {
        const line = node as Line
        // Three's SVG projector reads indices in pairs and never closes loops.
        if (line instanceof LineLoop || (line.geometry.index && !(line instanceof LineSegments))) {
          throw new ProjectionLimitError()
        }
        if (Array.isArray(material)) throw new ProjectionLimitError()
        lines.push(line)
      }
    })
    // Neither the point raster nor the SVG renderer can show this combination faithfully.
    if (lines.length && clouds.length) throw new ProjectionLimitError()
    if (!lines.length && !clouds.length && !meshes.length) {
      throw Error(hasPoints ? 'No points to inspect' : 'No visible geometry to inspect')
    }
  }
  if (!splats && !clouds.length) {
    checkSvgBudget(meshes, lines, lights)
    const source = filterSvg ? filteredSvgScene(scene) : scene
    const svg = new SVGRenderer()
    svg.setQuality('low')
    return {
      element: svg.domElement,
      resize: (width: number, height: number) => svg.setSize(width, height),
      draw: () => svg.render(source, camera),
    }
  }

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw Error('No canvas available')
  const capacity = splats?.numSplats ?? clouds.reduce((sum, { geometry }) =>
    sum + (geometry.index?.count ?? geometry.attributes.position.count), 0)
  if (!Number.isSafeInteger(capacity) || capacity < 0 || capacity > maxPoints) throw new ProjectionLimitError()
  const samples = new Float32Array(capacity * 5)
  let length = 0
  const p = new Vector3()
  function append(rgb: number, alpha: number) {
    if (alpha <= 0) return
    if (length + 5 > samples.length) throw new ProjectionLimitError()
    samples[length++] = p.x
    samples[length++] = p.y
    samples[length++] = p.z
    samples[length++] = rgb
    samples[length++] = alpha
  }
  if (splats) {
    splats.updateMatrixWorld()
    splats.forEachSplat((_i, center, _scale, _rotation, alpha, color) => {
      p.copy(center).applyMatrix4(splats.matrixWorld)
      append(color.getHex(), alpha)
    })
  } else {
    const tint = new Color(), vertex = new Color()
    for (const cloud of clouds) {
      const { attributes: { position, color }, drawRange, groups, index } = cloud.geometry
      const count = index?.count ?? position.count
      const ranges = Array.isArray(cloud.material) ? groups : [{ start: 0, count, materialIndex: 0 }]
      for (const group of ranges) {
        const material = Array.isArray(cloud.material) ? cloud.material[group.materialIndex ?? 0] : cloud.material
        if (!visible(material)) continue
        tint.set('color' in material && material.color instanceof Color ? material.color : 0xffffff)
        const vertexColor = material.vertexColors ? color : undefined
        const base = tint.getHex()
        const end = Math.min(count, group.start + group.count, drawRange.start + drawRange.count)
        for (let i = Math.max(group.start, drawRange.start); i < end; i++) {
          const id = index ? index.getX(i) : i
          p.fromBufferAttribute(position, id).applyMatrix4(cloud.matrixWorld)
          // Three's attribute getters normalize integer COLOR_0 channels.
          const rgb = vertexColor ? vertex.fromBufferAttribute(vertexColor, id).multiply(tint).getHex() : base
          const alpha = vertexColor?.itemSize === 4 ? vertexColor.getW(id) : 1
          append(rgb, opacity(material, alpha))
        }
      }
    }
  }
  if (!length && !meshes.length) throw Error('No points to inspect')
  const view = new Matrix4()
  return {
    element: canvas,
    resize: (width: number, height: number) => {
      canvas.width = width
      canvas.height = height
    },
    draw: () => {
      camera.updateMatrixWorld()
      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      const { width, height } = canvas
      const pixels = context.createImageData(width, height)
      const frame = new ModelRaster(width, height, pixels)
      if (meshes.length) drawFaces(meshes, view, frame)
      for (let i = 0; i < length; i += 5) {
        p.fromArray(samples, i).applyMatrix4(view)
        const x = Math.floor((p.x + 1) * width / 2), y = Math.floor((1 - p.y) * height / 2)
        if (x < 0 || x >= width || y < 0 || y >= height || Math.abs(p.z) > 1) continue
        frame.put(y * width + x, p.z, samples[i + 3], samples[i + 4])
      }
      frame.composite()
      context.putImageData(pixels, 0, 0)
    },
  }
}
