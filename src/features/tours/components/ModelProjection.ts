import type { SplatMesh } from '@sparkjsdev/spark'
import { Color, Matrix4, Mesh, Points, Vector3, type PerspectiveCamera, type Scene } from 'three'
import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js'

// Mixed GLBs use the same depth buffer for triangles and points. The SVG
// renderer alone turns every point in a cloud into the same coloured sprite.
function drawFaces(meshes: Mesh[], view: Matrix4, depth: Float32Array, image: ImageData, width: number, height: number) {
  const matrix = new Matrix4()
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  const tint = new Color(), vertex = new Color()
  for (const mesh of meshes) {
    matrix.multiplyMatrices(view, mesh.matrixWorld)
    const { index, attributes, drawRange, groups } = mesh.geometry
    const { position, color } = attributes
    const count = index?.count ?? position.count
    const project = (target: Vector3, i: number) => {
      const id = index ? index.getX(i) : i
      target.fromBufferAttribute(position, id).applyMatrix4(matrix)
      target.x = (target.x + 1) * width / 2
      target.y = (1 - target.y) * height / 2
      return id
    }
    const ranges = Array.isArray(mesh.material) ? groups : [{ start: 0, count, materialIndex: 0 }]
    for (const group of ranges) {
      const material = Array.isArray(mesh.material) ? mesh.material[group.materialIndex ?? 0] : mesh.material
      if (!material?.visible || material.opacity === 0) continue
      const end = Math.min(count, group.start + group.count, drawRange.start + drawRange.count)
      for (let i = Math.max(group.start, drawRange.start); i + 2 < end; i += 3) {
        const id = project(a, i)
        project(b, i + 1)
        project(c, i + 2)
        const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
        if (!area || Math.max(a.z, b.z, c.z) > 1 || Math.min(a.z, b.z, c.z) < -1) continue
        tint.set('color' in material && material.color instanceof Color ? material.color : 0x888888)
        if (color && material.vertexColors) tint.multiply(vertex.fromBufferAttribute(color, id))
        const rgb = tint.getHex()
        const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)))
        const x1 = Math.min(width, Math.ceil(Math.max(a.x, b.x, c.x)))
        const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)))
        const y1 = Math.min(height, Math.ceil(Math.max(a.y, b.y, c.y)))
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const dx = x + 0.5 - a.x, dy = y + 0.5 - a.y
          const u = (dx * (c.y - a.y) - dy * (c.x - a.x)) / area
          const v = (dy * (b.x - a.x) - dx * (b.y - a.y)) / area
          if (u < 0 || v < 0 || u + v > 1) continue
          const z = a.z + u * (b.z - a.z) + v * (c.z - a.z)
          const offset = y * width + x
          if (depth[offset] <= z) continue
          depth[offset] = z
          image.data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255], 4 * offset)
        }
      }
    }
  }
}

/** A rotatable CPU projection of the decoded private asset, without a second request. */
export function projectModel(scene: Scene, camera: PerspectiveCamera, splats?: SplatMesh) {
  const clouds: Points[] = []
  const meshes: Mesh[] = []
  if (!splats) {
    scene.updateMatrixWorld()
    scene.traverseVisible(node => {
      if (node instanceof Points) clouds.push(node as Points)
      if (node instanceof Mesh) meshes.push(node as Mesh)
    })
  }
  if (!splats && !clouds.length) {
    const svg = new SVGRenderer()
    svg.setQuality('low')
    return {
      element: svg.domElement,
      resize: (width: number, height: number) => svg.setSize(width, height),
      draw: () => svg.render(scene, camera),
    }
  }

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw Error('No canvas available')
  const count = splats?.numSplats ?? clouds.reduce((sum, cloud) => sum + cloud.geometry.attributes.position.count, 0)
  const stride = Math.max(1, Math.ceil(count / 100_000))
  const samples: number[] = []
  const p = new Vector3()
  if (splats) {
    splats.updateMatrixWorld()
    splats.forEachSplat((i, center, _scale, _rotation, opacity, color) => {
      if (i % stride || opacity <= 0) return
      p.copy(center).applyMatrix4(splats.matrixWorld)
      samples.push(p.x, p.y, p.z, color.getHex())
    })
  } else {
    // A GLB can also contain vertex-coloured points. SVGRenderer draws
    // those as overlapping sprites, which hides the surface completely.
    const tint = new Color()
    for (const cloud of clouds) {
      const { position, color } = cloud.geometry.attributes
      for (let i = 0; i < position.count; i += stride) {
        p.fromBufferAttribute(position, i).applyMatrix4(cloud.matrixWorld)
        // Three's attribute getters already normalize integer COLOR_0 channels.
        // getHex converts those linear values to sRGB for the canvas.
        const rgb = color ? tint.fromBufferAttribute(color, i).getHex() : 0x888888
        samples.push(p.x, p.y, p.z, rgb)
      }
    }
  }
  if (!samples.length && !meshes.length) throw Error('No points to inspect')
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
      const depth = new Float32Array(width * height).fill(Infinity)
      if (meshes.length) drawFaces(meshes, view, depth, pixels, width, height)
      for (let i = 0; i < samples.length; i += 4) {
        p.fromArray(samples, i).applyMatrix4(view)
        const x = Math.floor((p.x + 1) * width / 2), y = Math.floor((1 - p.y) * height / 2)
        if (x < 0 || x >= width || y < 0 || y >= height || Math.abs(p.z) > 1) continue
        const index = y * width + x
        if (depth[index] <= p.z) continue
        depth[index] = p.z
        const rgb = samples[i + 3]
        pixels.data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255], 4 * index)
      }
      context.putImageData(pixels, 0, 0)
    },
  }
}
