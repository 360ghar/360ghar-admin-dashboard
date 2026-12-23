import type { SplatMesh } from '@sparkjsdev/spark'
import { Color, Matrix4, Mesh, Points, Vector3, type PerspectiveCamera, type Scene } from 'three'
import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js'

/** A rotatable CPU projection of the decoded private asset, without a second request. */
export function projectModel(scene: Scene, camera: PerspectiveCamera, splats?: SplatMesh) {
  const clouds: Points[] = []
  let hasMesh = false
  if (!splats) {
    scene.updateMatrixWorld()
    scene.traverseVisible(node => {
      if (node instanceof Points) clouds.push(node as Points)
      if (node instanceof Mesh) hasMesh = true
    })
  }
  if (!splats && (hasMesh || !clouds.length)) {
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
  if (!samples.length) throw Error('No points to inspect')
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
