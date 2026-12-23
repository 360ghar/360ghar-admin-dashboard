import { BackSide, Color, DoubleSide, Matrix4, NormalBlending, Vector4, type Material, type Mesh } from 'three'

// Limit memory explicitly. A partial drawing must never pass as a complete inspection.
export class ProjectionLimitError extends Error {
  constructor() {
    super('This model exceeds the CPU preview limit. Use a WebGL device to inspect it.')
    this.name = 'ProjectionLimitError'
  }
}

const blockSize = 16384
const maxFragments = 4_194_304 // 64 MiB of translucent fragments
const maxTriangles = 131_072
const maxPixelTests = 4_194_304
type DrawBudget = { triangles: number; pixelTests: number }

class LayerBlock {
  next = new Uint32Array(blockSize)
  depth = new Float32Array(blockSize)
  rgb = new Uint32Array(blockSize)
  alpha = new Float32Array(blockSize)
}

// Opaque points and faces share one depth buffer. Keep translucent fragments
// separately, in lazy blocks, so a glass pane cannot conceal later geometry.
export class ModelRaster {
  private depth: Float32Array
  private head?: Uint32Array
  private blocks: LayerBlock[] = []
  private fragments = 0
  private pixels: Uint8ClampedArray
  constructor(readonly width: number, readonly height: number, image: ImageData) {
    this.depth = new Float32Array(width * height).fill(Infinity)
    this.pixels = image.data
  }

  put(pixel: number, depth: number, rgb: number, alpha: number) {
    const z = Math.fround(depth)
    if (!(alpha > 0 && z < this.depth[pixel])) return
    if (alpha >= 1) {
      this.depth[pixel] = z
      this.write(pixel, rgb >> 16, rgb >> 8 & 255, rgb & 255, 255)
      return
    }
    if (this.fragments >= maxFragments) throw new ProjectionLimitError()
    this.head ??= new Uint32Array(this.depth.length)
    const id = this.fragments++, index = id % blockSize
    if (!index) this.blocks.push(new LayerBlock())
    const block = this.blocks[Math.floor(id / blockSize)]
    block.depth[index] = z
    block.rgb[index] = rgb
    block.alpha[index] = alpha
    block.next[index] = this.head[pixel]
    this.head[pixel] = id + 1 // zero terminates the list
  }

  private write(pixel: number, red: number, green: number, blue: number, alpha: number) {
    const i = 4 * pixel
    this.pixels[i] = red
    this.pixels[i + 1] = green
    this.pixels[i + 2] = blue
    this.pixels[i + 3] = alpha
  }

  composite() {
    if (!this.head) return
    // Reuse one sort buffer. Per-pixel ordering also handles intersecting faces.
    const layers: number[] = []
    const depthOf = (id: number) => this.blocks[Math.floor(id / blockSize)].depth[id % blockSize]
    const nearestFirst = (a: number, b: number) => depthOf(a) - depthOf(b)
    for (let pixel = 0; pixel < this.head.length; pixel++) {
      if (!this.head[pixel]) continue
      let count = 0
      let link = this.head[pixel]
      while (link) {
        const id = link - 1
        if (depthOf(id) < this.depth[pixel]) layers[count++] = id
        link = this.blocks[Math.floor(id / blockSize)].next[id % blockSize]
      }
      if (!count) continue
      // Most pixels have only one or two layers. Keep the scratch array
      // allocated and skip the general sort in that common case.
      if (count === 2 && nearestFirst(layers[0], layers[1]) > 0) {
        const first = layers[0]
        layers[0] = layers[1]
        layers[1] = first
      } else if (count > 2) {
        layers.length = count
        layers.sort(nearestFirst)
      }
      // Front-to-back source-over in canvas sRGB. Unpremultiply only once.
      let r = 0, g = 0, b = 0, a = 0
      for (let n = 0; n < count; n++) {
        const id = layers[n]
        const block = this.blocks[Math.floor(id / blockSize)], index = id % blockSize
        const weight = (1 - a) * block.alpha[index], rgb = block.rgb[index]
        r += weight * (rgb >> 16)
        g += weight * (rgb >> 8 & 255)
        b += weight * (rgb & 255)
        a += weight
      }
      const i = 4 * pixel
      if (this.pixels[i + 3]) {
        r += (1 - a) * this.pixels[i]
        g += (1 - a) * this.pixels[i + 1]
        b += (1 - a) * this.pixels[i + 2]
        a = 1
      }
      this.write(pixel, r / a, g / a, b / a, 255 * a)
    }
  }
}

export function opacity(material: Material, alpha: number) {
  const value = material.opacity * alpha
  if (material.alphaTest > 0 && value < material.alphaTest) return 0
  // Three tests the combined alpha before its OPAQUE shader forces a solid fragment.
  const opaque = !material.transparent && material.blending === NormalBlending && !material.alphaToCoverage
  return opaque ? 1 : value
}

class Vertex {
  p = new Vector4()
  color = new Color()
  alpha = 1

  copy(v: Vertex) {
    this.p.copy(v.p)
    this.color.copy(v.color)
    this.alpha = v.alpha
    return this
  }

  lerp(v: Vertex, t: number) {
    this.p.lerp(v.p, t)
    this.color.lerp(v.color, t)
    this.alpha += (v.alpha - this.alpha) * t
  }
}

type Axis = 'x' | 'y' | 'z'

// Sutherland-Hodgman in homogeneous clip space. Clip before dividing by w
// so even a vertex behind the eye can contribute to a visible polygon.
function clip(input: Vertex[], output: Vertex[], count: number, axis: Axis, sign: number) {
  let previous = input[count - 1]
  let d0 = previous.p.w + sign * previous.p[axis]
  let written = 0
  for (let i = 0; i < count; i++) {
    const current = input[i], d1 = current.p.w + sign * current.p[axis]
    if (d0 * d1 < 0) output[written++].copy(previous).lerp(current, d0 / (d0 - d1))
    if (d1 >= 0) output[written++].copy(current)
    previous = current
    d0 = d1
  }
  return written
}

const axes: Axis[] = ['z', 'x', 'y']
const signs = [1, -1]

// Assign a shared edge to exactly one triangle, including fan diagonals.
function edgeLimit(a: Vector4, b: Vector4, eps: number) {
  return b.y < a.y || (b.y === a.y && b.x > a.x) ? -eps : eps
}

function triangle(
  frame: ModelRaster, a: Vertex, b: Vertex, c: Vertex, material: Material,
  mirrored: boolean, vertexColors: boolean, output: Color, budget: DrawBudget,
) {
  let area = (b.p.x - a.p.x) * (c.p.y - a.p.y) - (b.p.y - a.p.y) * (c.p.x - a.p.x)
  if (!area || !Number.isFinite(area)) return
  const front = mirrored ? area > 0 : area < 0
  if (material.side !== DoubleSide && front === (material.side === BackSide)) return
  if (area < 0) {
    const temp = b
    b = c
    c = temp
    area = -area
  }
  const A = a.p, B = b.p, C = c.p
  const x0 = Math.max(0, Math.floor(Math.min(A.x, B.x, C.x)))
  const x1 = Math.min(frame.width, Math.ceil(Math.max(A.x, B.x, C.x)))
  const y0 = Math.max(0, Math.floor(Math.min(A.y, B.y, C.y)))
  const y1 = Math.min(frame.height, Math.ceil(Math.max(A.y, B.y, C.y)))
  if (x1 <= x0 || y1 <= y0) return
  // Even a sliver or a fully occluded opaque face scans the entire box.
  budget.pixelTests -= (x1 - x0) * (y1 - y0)
  if (budget.pixelTests < 0) throw new ProjectionLimitError()
  const eps = area * 1e-12
  const ab = edgeLimit(A, B, eps), bc = edgeLimit(B, C, eps), ca = edgeLimit(C, A, eps)
  const flat = vertexColors ? 0 : a.color.getHex()
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const dx = x + 0.5 - A.x, dy = y + 0.5 - A.y
    const u = dx * (C.y - A.y) - dy * (C.x - A.x)
    const v = dy * (B.x - A.x) - dx * (B.y - A.y)
    const s = area - u - v
    if (s < bc || u < ca || v < ab) continue
    const z = (s * A.z + u * B.z + v * C.z) / area
    let rgb = flat, alpha = 1
    if (vertexColors) {
      // NDC depth is affine. Linear RGB and alpha need perspective weights.
      const aw = s * A.w, bw = u * B.w, cw = v * C.w, sum = aw + bw + cw
      rgb = output.setRGB(
        (aw * a.color.r + bw * b.color.r + cw * c.color.r) / sum,
        (aw * a.color.g + bw * b.color.g + cw * c.color.g) / sum,
        (aw * a.color.b + bw * b.color.b + cw * c.color.b) / sum,
      ).getHex()
      alpha = (aw * a.alpha + bw * b.alpha + cw * c.alpha) / sum
    }
    frame.put(y * frame.width + x, z, rgb, opacity(material, alpha))
  }
}

export function drawFaces(meshes: Mesh[], view: Matrix4, frame: ModelRaster) {
  const budget: DrawBudget = { triangles: maxTriangles, pixelTests: maxPixelTests }
  const matrix = new Matrix4()
  // A triangle gains at most one vertex per clipping plane.
  let polygon = Array.from({ length: 9 }, () => new Vertex())
  let spare = Array.from({ length: 9 }, () => new Vertex())
  const tint = new Color(), output = new Color()
  for (const mesh of meshes) {
    matrix.multiplyMatrices(view, mesh.matrixWorld)
    const mirrored = mesh.matrixWorld.determinant() < 0
    const { index, attributes, drawRange, groups } = mesh.geometry
    const { position, color } = attributes
    const count = index?.count ?? position.count
    const ranges = Array.isArray(mesh.material) ? groups : [{ start: 0, count, materialIndex: 0 }]
    for (const group of ranges) {
      const material = Array.isArray(mesh.material) ? mesh.material[group.materialIndex ?? 0] : mesh.material
      if (!material?.visible || (material.transparent && material.opacity <= 0)) continue
      const end = Math.min(count, group.start + group.count, drawRange.start + drawRange.count)
      const start = Math.max(0, group.start, drawRange.start)
      if (end <= start) continue
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) throw new ProjectionLimitError()
      // Reserve before reading vertices. Overlapping ranges still cost work.
      budget.triangles -= Math.floor((end - start) / 3)
      if (budget.triangles < 0) throw new ProjectionLimitError()
      const colored = !!color && material.vertexColors
      tint.set('color' in material && material.color instanceof Color ? material.color : 0x888888)
      for (let i = start; i + 2 < end; i += 3) {
        let inside = true
        for (let j = 0; j < 3; j++) {
          const id = index ? index.getX(i + j) : i + j
          const vertex = polygon[j]
          const p = vertex.p.set(position.getX(id), position.getY(id), position.getZ(id), 1).applyMatrix4(matrix)
          if (Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > p.w) inside = false
          if (colored) vertex.color.fromBufferAttribute(color, id).multiply(tint)
          else vertex.color.copy(tint)
          vertex.alpha = colored && color.itemSize === 4 ? color.getW(id) : 1
        }
        let n = 3
        if (!inside) for (const axis of axes) for (const sign of signs) {
          if (n < 3) break
          n = clip(polygon, spare, n, axis, sign)
          const temp = polygon
          polygon = spare
          spare = temp
        }
        if (n < 3) continue
        budget.triangles -= n - 3 // Extra triangles in the clipped fan.
        if (budget.triangles < 0) throw new ProjectionLimitError()
        for (let j = 0; j < n; j++) {
          const p = polygon[j].p
          p.w = 1 / p.w
          p.x = (p.x * p.w + 1) * frame.width / 2
          p.y = (1 - p.y * p.w) * frame.height / 2
          p.z *= p.w
        }
        for (let j = 1; j + 1 < n; j++)
          triangle(frame, polygon[0], polygon[j], polygon[j + 1], material, mirrored, colored, output, budget)
      }
    }
  }
}
