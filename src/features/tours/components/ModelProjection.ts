import type { SplatMesh } from '@sparkjsdev/spark'
import { Color, Light, Line, LineLoop, LineSegments, Matrix4, Mesh, Points, Scene, Vector3, type Material, type PerspectiveCamera } from 'three'
import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js'
import { drawFaces, ModelRaster, opacity, ProjectionLimitError } from './ModelRaster'

// Five float32s per point (RGB24 fits exactly). Require WebGL above 40 MB
// so we never present a sampled subset as the entire model.
const maxPoints = 2_000_000

function visible(material: Material | undefined): material is Material {
  return !!material?.visible && opacity(material, 1) > 0
}

function hasVisibleMaterial(material: Material | Material[]) {
  return Array.isArray(material) ? material.some(visible) : visible(material)
}

// SVGRenderer expands even transparent point clouds and unconditionally drops
// lines with opacity zero. Project only the drawable objects, sharing geometry.
function filteredSvgScene(scene: Scene) {
  const view = new Scene()
  scene.traverseVisible(node => {
    if (!(node instanceof Mesh || node instanceof Line || node instanceof Light)) return
    if (!(node instanceof Light) && !hasVisibleMaterial((node as Mesh | Line).material)) return
    const copy = node.clone(false)
    if (copy instanceof Line) {
      const line = copy as Line
      if (Array.isArray(line.material)) throw new ProjectionLimitError()
      if (!line.material.transparent && line.material.opacity !== 1) {
        line.material = line.material.clone()
        line.material.opacity = 1
      }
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
  let hasPoints = false, hasLines = false, filterSvg = false
  if (!splats) {
    scene.updateMatrixWorld()
    scene.traverseVisible(node => {
      if (!(node instanceof Points || node instanceof Mesh || node instanceof Line)) return
      if (node instanceof Points) hasPoints = true
      const { material } = node as Points | Mesh | Line
      if (!hasVisibleMaterial(material)) {
        filterSvg = true
        return
      }
      if (node instanceof Points) clouds.push(node as Points)
      if (node instanceof Mesh) meshes.push(node as Mesh)
      if (node instanceof Line) {
        const line = node as Line
        // Three's SVG projector reads indices in pairs and never closes loops.
        if (line instanceof LineLoop || (line.geometry.index && !(line instanceof LineSegments))) {
          throw new ProjectionLimitError()
        }
        if (Array.isArray(material) || (!material.transparent && material.opacity !== 1)) filterSvg = true
        hasLines = true
      }
    })
    // Neither the point raster nor the SVG renderer can show this combination faithfully.
    if (hasLines && clouds.length) throw new ProjectionLimitError()
    if (!hasLines && !clouds.length && !meshes.length) {
      throw Error(hasPoints ? 'No points to inspect' : 'No visible geometry to inspect')
    }
  }
  if (!splats && (!hasPoints || hasLines)) {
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
