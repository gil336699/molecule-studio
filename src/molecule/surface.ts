// Molecular surfaces as triangle meshes, built on a grid.
//
// - The molecular (solvent-excluded) surface: where a probe of a water molecule's radius, 1.4 Å, can't reach (Richards
//   1977, Connolly 1983). Built in EDTSurf's way (Xu and Zhang 2009, PLoS ONE 4:e8140): mark the volume a probe's
//   centre can't enter (each atom grown by the probe), then a Euclidean distance transform gives each point's distance to the
//   solvent the probe's centre can reach; the surface is where that distance is the probe's radius. The transform
//   is Felzenszwalb and Huttenlocher's (2012, Theory of Computing 8:415), our choice rather than EDTSurf's own. The atoms' own spheres are added back, so the faces where atoms touch the solvent stay round.
// - A Gaussian surface: an isosurface of a smooth density with one blob per atom (Blinn 1982), softer, for large
//   assemblies drawn small. The field is the sum of exp(-B (d²/r² - 1)) over the atoms, less 1 once: the surface is
//   where the sum is 1. (Blinn writes B with the other sign.)
//
// The isosurface is a surface net (Gibson 1998): one vertex per grid cell the surface crosses, joined by a quad
// across every grid edge it crosses, which gives an even, closed mesh. A light Taubin smoothing takes out the grid.
// Every vertex stands for the atom whose surface is nearest it.
import { MeshBuilder, type Mesh } from './mesh'

export interface SurfaceAtoms {
  /** xyz per atom, Å. */
  position: Float32Array
  radius: Float32Array
  /** The draw-list sphere each atom is (0-based). */
  group: Uint32Array
  count: number
}

export interface SurfaceOptions {
  kind: 'molecular' | 'gaussian'
  /** Probe radius for the molecular surface, Å. */
  probe?: number
  /** Gaussian blobbiness: smaller is smoother (Blinn's B). */
  blobby?: number
  /** Grid spacing, Å; grown as needed to stay under `maxVoxels`. */
  spacing?: number
  maxVoxels?: number
}

export interface SurfaceResult {
  mesh: Mesh
  spacing: number
  voxels: number
}

interface Grid {
  nx: number
  ny: number
  nz: number
  ox: number
  oy: number
  oz: number
  h: number
}

function gridFor(a: SurfaceAtoms, pad: number, spacing: number, maxVoxels: number): Grid {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
  for (let i = 0; i < a.count; i++) {
    const x = a.position[i * 3], y = a.position[i * 3 + 1], z = a.position[i * 3 + 2]
    if (x < x0) x0 = x
    if (y < y0) y0 = y
    if (z < z0) z0 = z
    if (x > x1) x1 = x
    if (y > y1) y1 = y
    if (z > z1) z1 = z
  }
  x0 -= pad
  y0 -= pad
  z0 -= pad
  x1 += pad
  y1 += pad
  z1 += pad
  let h = spacing
  const volume = (x1 - x0) * (y1 - y0) * (z1 - z0)
  if (volume / (h * h * h) > maxVoxels) h = Math.cbrt(volume / maxVoxels)
  return { nx: Math.ceil((x1 - x0) / h) + 1, ny: Math.ceil((y1 - y0) / h) + 1, nz: Math.ceil((z1 - z0) / h) + 1, ox: x0, oy: y0, oz: z0, h }
}

/** Calls f(index, dx, dy, dz) for every grid point within `reach` of a point, with its offset in Å. */
function forBall(g: Grid, x: number, y: number, z: number, reach: number, f: (i: number, d2: number) => void) {
  const { nx, ny, nz, ox, oy, oz, h } = g
  const i0 = Math.max(0, Math.floor((x - reach - ox) / h)), i1 = Math.min(nx - 1, Math.ceil((x + reach - ox) / h))
  const j0 = Math.max(0, Math.floor((y - reach - oy) / h)), j1 = Math.min(ny - 1, Math.ceil((y + reach - oy) / h))
  const k0 = Math.max(0, Math.floor((z - reach - oz) / h)), k1 = Math.min(nz - 1, Math.ceil((z + reach - oz) / h))
  const r2 = reach * reach
  for (let k = k0; k <= k1; k++) {
    const dz = oz + k * h - z
    for (let j = j0; j <= j1; j++) {
      const dy = oy + j * h - y
      const dyz = dy * dy + dz * dz
      if (dyz > r2) continue
      const row = (k * ny + j) * nx
      for (let i = i0; i <= i1; i++) {
        const dx = ox + i * h - x
        const d2 = dx * dx + dyz
        if (d2 <= r2) f(row + i, d2)
      }
    }
  }
}

/** Felzenszwalb and Huttenlocher's squared distance transform of one line, in place. */
function dt1d(f: Float32Array, off: number, stride: number, n: number, buf: { g: Float64Array; d: Float64Array; v: Int32Array; z: Float64Array }) {
  const { g, d, v, z } = buf
  for (let q = 0; q < n; q++) g[q] = f[off + q * stride]
  let k = 0
  v[0] = 0
  z[0] = -Infinity
  z[1] = Infinity
  for (let q = 1; q < n; q++) {
    let s = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = Infinity
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    d[q] = (q - v[k]) * (q - v[k]) + g[v[k]]
  }
  for (let q = 0; q < n; q++) f[off + q * stride] = d[q]
}

/** The molecular surface's field: positive inside, about the distance to the surface in Å near it. */
function molecularField(a: SurfaceAtoms, g: Grid, probe: number): Float32Array {
  const N = g.nx * g.ny * g.nz
  // Squared distance (in grid steps) to the solvent the probe's centre reaches, capped where it no longer matters.
  const cap = (probe / g.h + 3) ** 2
  const dist = new Float32Array(N).fill(0)
  for (let i = 0; i < a.count; i++) forBall(g, a.position[i * 3], a.position[i * 3 + 1], a.position[i * 3 + 2], a.radius[i] + probe, (p) => (dist[p] = cap))
  const m = Math.max(g.nx, g.ny, g.nz)
  const buf = { g: new Float64Array(m), d: new Float64Array(m), v: new Int32Array(m), z: new Float64Array(m + 1) }
  for (let k = 0; k < g.nz; k++) for (let j = 0; j < g.ny; j++) dt1d(dist, (k * g.ny + j) * g.nx, 1, g.nx, buf)
  for (let k = 0; k < g.nz; k++) for (let i = 0; i < g.nx; i++) dt1d(dist, k * g.ny * g.nx + i, g.nx, g.ny, buf)
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) dt1d(dist, j * g.nx + i, g.nx * g.ny, g.nz, buf)
  // The solvent's edge lies about half a step short of the nearest outside grid point.
  for (let p = 0; p < N; p++) dist[p] = Math.sqrt(dist[p]) * g.h - 0.5 * g.h - probe
  // The atoms' own spheres: where an atom meets the solvent, the surface is that atom's.
  for (let i = 0; i < a.count; i++) {
    const r = a.radius[i]
    forBall(g, a.position[i * 3], a.position[i * 3 + 1], a.position[i * 3 + 2], r + 2 * g.h, (p, d2) => {
      const v = r - Math.sqrt(d2)
      if (v > dist[p]) dist[p] = v
    })
  }
  return dist
}

/** A Gaussian (blobby) density minus 1: positive inside. */
function gaussianField(a: SurfaceAtoms, g: Grid, blobby: number): Float32Array {
  const N = g.nx * g.ny * g.nz
  const f = new Float32Array(N)
  const cut = Math.log(200) / blobby
  for (let i = 0; i < a.count; i++) {
    const r = a.radius[i]
    const r2 = r * r
    forBall(g, a.position[i * 3], a.position[i * 3 + 1], a.position[i * 3 + 2], r * Math.sqrt(1 + cut), (p, d2) => {
      f[p] += Math.exp(-blobby * (d2 / r2 - 1))
    })
  }
  for (let p = 0; p < N; p++) f[p] -= 1
  return f
}

export function buildSurface(a: SurfaceAtoms, o: SurfaceOptions): SurfaceResult {
  const probe = o.probe ?? 1.4
  const pad = (o.kind === 'molecular' ? probe : 2) + 3
  const g = gridFor(a, pad, o.spacing ?? 0.5, o.maxVoxels ?? 6e6)
  const field = o.kind === 'molecular' ? molecularField(a, g, probe) : gaussianField(a, g, o.blobby ?? 1.2)
  const mesh = surfaceNet(field, g, a)
  return { mesh, spacing: g.h, voxels: g.nx * g.ny * g.nz }
}

/** The isosurface field = 0 as a surface net, smoothed, with each vertex given its nearest atom. */
function surfaceNet(field: Float32Array, g: Grid, a: SurfaceAtoms): Mesh {
  const { nx, ny, nz, ox, oy, oz, h } = g
  const sx = 1, sy = nx, sz = nx * ny
  const cells = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1)
  const cx = nx - 1, cy = ny - 1
  const cellOf = (i: number, j: number, k: number) => (k * cy + j) * cx + i
  const px: number[] = []
  const corner = new Float32Array(8)
  // Vertices: the mean of the crossings on a cell's edges.
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  const OFF = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]]
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const p = i * sx + j * sy + k * sz
        let mask = 0
        for (let c = 0; c < 8; c++) {
          const v = field[p + OFF[c][0] * sx + OFF[c][1] * sy + OFF[c][2] * sz]
          corner[c] = v
          if (v > 0) mask |= 1 << c
        }
        if (mask === 0 || mask === 255) continue
        let ax = 0, ay = 0, az = 0, n = 0
        for (const [e0, e1] of EDGES) {
          const v0 = corner[e0], v1 = corner[e1]
          if (v0 > 0 === v1 > 0) continue
          const t = v0 / (v0 - v1)
          ax += OFF[e0][0] + t * (OFF[e1][0] - OFF[e0][0])
          ay += OFF[e0][1] + t * (OFF[e1][1] - OFF[e0][1])
          az += OFF[e0][2] + t * (OFF[e1][2] - OFF[e0][2])
          n++
        }
        cells[cellOf(i, j, k)] = px.length / 3
        px.push(i + ax / n, j + ay / n, k + az / n)
      }
  const nv = px.length / 3
  // Quads: one across each grid edge the surface crosses, joining the four cells round it.
  const quads: number[] = []
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const p = i * sx + j * sy + k * sz
        const inside = field[p] > 0
        // x edge: cells (i, j-1..j, k-1..k)
        if (i < nx - 1 && inside !== field[p + sx] > 0) {
          const q = [cellOf(i, j - 1, k - 1), cellOf(i, j, k - 1), cellOf(i, j, k), cellOf(i, j - 1, k)]
          push(q, inside)
        }
        if (j < ny - 1 && inside !== field[p + sy] > 0) {
          const q = [cellOf(i - 1, j, k - 1), cellOf(i - 1, j, k), cellOf(i, j, k), cellOf(i, j, k - 1)]
          push(q, inside)
        }
        if (k < nz - 1 && inside !== field[p + sz] > 0) {
          const q = [cellOf(i - 1, j - 1, k), cellOf(i, j - 1, k), cellOf(i, j, k), cellOf(i - 1, j, k)]
          push(q, inside)
        }
      }
  function push(q: number[], inside: boolean) {
    const v = q.map((c) => cells[c])
    if (v.some((x) => x < 0)) return
    if (inside) quads.push(v[0], v[1], v[2], v[3])
    else quads.push(v[3], v[2], v[1], v[0])
  }
  // Taubin smoothing (λ 0.5, μ -0.53) over the quads' edges, three rounds.
  const deg = new Int32Array(nv + 1)
  for (let q = 0; q < quads.length; q += 4) for (let e = 0; e < 4; e++) deg[quads[q + e] + 1] += 2
  for (let v = 0; v < nv; v++) deg[v + 1] += deg[v]
  const nb = new Int32Array(deg[nv])
  const fill = deg.slice(0, nv)
  for (let q = 0; q < quads.length; q += 4)
    for (let e = 0; e < 4; e++) {
      const a0 = quads[q + e], a1 = quads[q + ((e + 1) % 4)]
      nb[fill[a0]++] = a1
      nb[fill[a1]++] = a0
    }
  const pos = Float64Array.from(px)
  const tmp = new Float64Array(pos.length)
  for (let round = 0; round < 3; round++)
    for (const w of [0.5, -0.53]) {
      for (let v = 0; v < nv; v++) {
        const d0 = deg[v], d1 = deg[v + 1]
        if (d1 === d0) {
          tmp[v * 3] = pos[v * 3]
          tmp[v * 3 + 1] = pos[v * 3 + 1]
          tmp[v * 3 + 2] = pos[v * 3 + 2]
          continue
        }
        let mx = 0, my = 0, mz = 0
        for (let e = d0; e < d1; e++) {
          mx += pos[nb[e] * 3]
          my += pos[nb[e] * 3 + 1]
          mz += pos[nb[e] * 3 + 2]
        }
        const c = d1 - d0
        tmp[v * 3] = pos[v * 3] + w * (mx / c - pos[v * 3])
        tmp[v * 3 + 1] = pos[v * 3 + 1] + w * (my / c - pos[v * 3 + 1])
        tmp[v * 3 + 2] = pos[v * 3 + 2] + w * (mz / c - pos[v * 3 + 2])
      }
      pos.set(tmp)
    }
  // Normals from the field's gradient; each vertex's atom is the one whose surface is nearest.
  const sample = (x: number, y: number, z: number) => {
    const i = Math.min(nx - 2, Math.max(0, Math.floor(x)))
    const j = Math.min(ny - 2, Math.max(0, Math.floor(y)))
    const k = Math.min(nz - 2, Math.max(0, Math.floor(z)))
    const fx = x - i, fy = y - j, fz = z - k
    const p = i + j * sy + k * sz
    const c00 = field[p] * (1 - fx) + field[p + 1] * fx
    const c10 = field[p + sy] * (1 - fx) + field[p + sy + 1] * fx
    const c01 = field[p + sz] * (1 - fx) + field[p + sz + 1] * fx
    const c11 = field[p + sy + sz] * (1 - fx) + field[p + sy + sz + 1] * fx
    return (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz
  }
  const near = nearestAtoms(a)
  const mb = new MeshBuilder()
  for (let v = 0; v < nv; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]
    const e = 0.5
    const gx = sample(x - e, y, z) - sample(x + e, y, z)
    const gy = sample(x, y - e, z) - sample(x, y + e, z)
    const gz = sample(x, y, z - e) - sample(x, y, z + e)
    const wx = ox + x * h, wy = oy + y * h, wz = oz + z * h
    mb.vertex(wx, wy, wz, gx, gy, gz, near(wx, wy, wz))
  }
  for (let q = 0; q < quads.length; q += 4) mb.quad(quads[q], quads[q + 1], quads[q + 2], quads[q + 3])
  return mb.build()
}

/** The draw-list sphere whose surface is nearest a point. */
function nearestAtoms(a: SurfaceAtoms) {
  const cell = 4
  const grid = new Map<number, number[]>()
  const key = (i: number, j: number, k: number) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512)
  for (let n = 0; n < a.count; n++) {
    const c = key(Math.floor(a.position[n * 3] / cell), Math.floor(a.position[n * 3 + 1] / cell), Math.floor(a.position[n * 3 + 2] / cell))
    const l = grid.get(c)
    if (l) l.push(n)
    else grid.set(c, [n])
  }
  return (x: number, y: number, z: number) => {
    const gi = Math.floor(x / cell), gj = Math.floor(y / cell), gk = Math.floor(z / cell)
    let best = -1
    let bestD = Infinity
    for (let reach = 1; reach <= 3 && best < 0; reach++)
      for (let i = -reach; i <= reach; i++)
        for (let j = -reach; j <= reach; j++)
          for (let k = -reach; k <= reach; k++) {
            for (const n of grid.get(key(gi + i, gj + j, gk + k)) ?? []) {
              const d = Math.hypot(x - a.position[n * 3], y - a.position[n * 3 + 1], z - a.position[n * 3 + 2]) - a.radius[n]
              if (d < bestD) {
                bestD = d
                best = n
              }
            }
          }
    return best < 0 ? 0 : a.group[best]
  }
}
