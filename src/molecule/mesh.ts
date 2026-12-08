// Triangle meshes for the representations that aren't spheres (cartoons, tubes, bonds, surfaces). Every vertex
// carries the draw-list sphere it stands for, so colour, picking, highlights and the drawing lines treat a piece of
// ribbon or surface as that atom. Plain typed arrays, so a worker can build them and hand them over without copying.

export interface Mesh {
  /** xyz per vertex, Å, in the draw list's frame. */
  position: Float32Array
  /** Unit normal per vertex. */
  normal: Float32Array
  /** Draw-list sphere per vertex, + 1 (as in the renderer's data pass). */
  group: Float32Array
  /** Three vertices per triangle. */
  index: Uint32Array
}

class GrowF32 {
  data: Float32Array
  length = 0
  constructor(n = 4096) {
    this.data = new Float32Array(n)
  }
  push3(a: number, b: number, c: number) {
    if (this.length + 3 > this.data.length) this.grow()
    this.data[this.length++] = a
    this.data[this.length++] = b
    this.data[this.length++] = c
  }
  push(a: number) {
    if (this.length + 1 > this.data.length) this.grow()
    this.data[this.length++] = a
  }
  private grow() {
    const d = new Float32Array(this.data.length * 2)
    d.set(this.data)
    this.data = d
  }
  done() {
    return this.data.slice(0, this.length)
  }
}

class GrowU32 {
  data: Uint32Array
  length = 0
  constructor(n = 4096) {
    this.data = new Uint32Array(n)
  }
  push3(a: number, b: number, c: number) {
    if (this.length + 3 > this.data.length) {
      const d = new Uint32Array(this.data.length * 2)
      d.set(this.data)
      this.data = d
    }
    this.data[this.length++] = a
    this.data[this.length++] = b
    this.data[this.length++] = c
  }
  done() {
    return this.data.slice(0, this.length)
  }
}

export class MeshBuilder {
  private pos = new GrowF32()
  private nrm = new GrowF32()
  private grp = new GrowF32(2048)
  private tri = new GrowU32()

  get vertexCount() {
    return this.pos.length / 3
  }
  get triangleCount() {
    return this.tri.length / 3
  }

  /** Adds a vertex; `group` is the draw-list sphere it stands for (0-based). Returns its index. */
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, group: number): number {
    const l = Math.hypot(nx, ny, nz) || 1
    this.pos.push3(x, y, z)
    this.nrm.push3(nx / l, ny / l, nz / l)
    this.grp.push(group + 1)
    return this.vertexCount - 1
  }

  triangle(a: number, b: number, c: number) {
    this.tri.push3(a, b, c)
  }

  /** Two triangles; the last vertex of each (WebGL's provoking vertex, which sets a flat attribute) is c, then d. */
  quad(a: number, b: number, c: number, d: number) {
    this.tri.push3(a, b, c)
    this.tri.push3(a, c, d)
  }

  /** Moves a vertex (for smoothing). */
  positions(): Float32Array {
    return this.pos.data
  }

  build(): Mesh {
    return { position: this.pos.done(), normal: this.nrm.done(), group: this.grp.done(), index: this.tri.done() }
  }
}

/** Joins meshes into one. */
export function joinMeshes(meshes: Mesh[]): Mesh {
  let nv = 0
  let ni = 0
  for (const m of meshes) {
    nv += m.position.length / 3
    ni += m.index.length
  }
  const out: Mesh = { position: new Float32Array(nv * 3), normal: new Float32Array(nv * 3), group: new Float32Array(nv), index: new Uint32Array(ni) }
  let v = 0
  let i = 0
  for (const m of meshes) {
    out.position.set(m.position, v * 3)
    out.normal.set(m.normal, v * 3)
    out.group.set(m.group, v)
    for (let k = 0; k < m.index.length; k++) out.index[i + k] = m.index[k] + v
    v += m.position.length / 3
    i += m.index.length
  }
  return out
}
