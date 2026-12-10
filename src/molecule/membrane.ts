// Where a membrane is, when the file says. Two sources:
//  - OPM files (Orientations of Proteins in Membranes) mark the hydrocarbon core's two boundaries with dummy atoms,
//    residue DUM: N on the inner side (cytoplasm, periplasm, matrix or lumen, whichever the membrane has), O on the
//    outer side (Lomize et al. 2006, Bioinformatics 22:623).
//  - A simulated bilayer: its lipid phosphates lie in two sheets, one per leaflet.
import { symmetricEigen } from './axes'

export interface Membrane {
  /** Unit normal. When `sided`, it points to the outer side (out of the cell, or into the lumen). */
  normal: [number, number, number]
  /** A point on the mid-plane, in file coordinates (Å). */
  center: [number, number, number]
  /** Half the distance between the two planes, in Å. */
  halfThickness: number
  /** What the planes are: the hydrocarbon core's boundaries (OPM) or the phosphate sheets of a bilayer. */
  planes: 'core' | 'phosphate'
  /** Whether the file says which side is outside. */
  sided: boolean
}

type P = [number, number, number]

const mean = (pts: P[]): P => {
  const m: P = [0, 0, 0]
  for (const p of pts) for (let k = 0; k < 3; k++) m[k] += p[k]
  return m.map((v) => v / Math.max(1, pts.length)) as P
}
const dot = (a: P | number[], b: P | number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** The membrane from OPM's dummy atoms: `inner` are the N atoms, `outer` the O atoms. Null unless both planes are there. */
export function membraneFromDummies(inner: P[], outer: P[]): Membrane | null {
  if (!inner.length || !outer.length) return null
  const a = mean(inner)
  const b = mean(outer)
  const d: P = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const len = Math.hypot(...d)
  if (len < 1) return null
  return {
    normal: d.map((v) => v / len) as P,
    center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
    halfThickness: len / 2,
    planes: 'core',
    sided: true,
  }
}

/**
 * The membrane from lipid head atoms (one phosphorus, or phosphate bead, per lipid): the two leaflets are two thin
 * sheets with a gap between them. `middles`, if given, are the same lipids' centres: each lipid points from its head
 * to its middle, along the normal. Null for fewer than 20 heads, or for heads that are not two flat sheets, such as
 * a few lipids bound to a crystallised protein, a micelle or a vesicle.
 */
export function membraneFromHeads(heads: P[], middles?: P[]): Membrane | null {
  const n = heads.length
  if (n < 20) return null
  const c = mean(heads)
  // First guess at the normal: the way the lipids point, whatever the patch's shape. Without their middles, the
  // direction the heads spread least along, which holds only for a patch much wider than the bilayer is thick.
  // Either guess is refined from each sheet on its own, which is thin only along the normal.
  let normal = (middles && pointing(heads, middles)) || leastSpread(heads.map((p) => [p[0] - c[0], p[1] - c[1], p[2] - c[2]] as P))
  let split = leaflets(heads, c, normal)
  if (!split) return null
  for (let round = 0; round < 2 && split; round++) {
    const residuals: P[] = []
    for (const sheet of [split.lower, split.upper]) {
      const m = mean(sheet)
      for (const p of sheet) residuals.push([p[0] - m[0], p[1] - m[1], p[2] - m[2]])
    }
    normal = leastSpread(residuals)
    split = leaflets(heads, c, normal)
  }
  if (!split) return null
  const { lo, hi, sdLo, sdHi } = split
  const half = (hi - lo) / 2
  // Each leaflet must be thin beside the gap between them, or this is not a flat bilayer. A real one's phosphates
  // scatter 2 to 3 Å about their sheet, against a half-thickness near 19 Å.
  if (half < 5 || sdLo > half / 3 || sdHi > half / 3) return null
  const mid = (lo + hi) / 2
  return {
    normal,
    center: [c[0] + normal[0] * mid, c[1] + normal[1] * mid, c[2] + normal[2] * mid],
    halfThickness: half,
    planes: 'phosphate',
    sided: false,
  }
}

/**
 * The axis lipids point along, head to middle, from the average of their directions taken without sign (each
 * leaflet points the other way). Null when the lipids are too short to say, as when the middle is the head.
 */
function pointing(heads: P[], middles: P[]): P | null {
  const t = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]
  let used = 0
  for (let i = 0; i < heads.length; i++) {
    const d = [middles[i][0] - heads[i][0], middles[i][1] - heads[i][1], middles[i][2] - heads[i][2]]
    const len = Math.hypot(d[0], d[1], d[2])
    if (len < 3) continue
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) t[r][k] += (d[r] * d[k]) / (len * len)
    used++
  }
  if (used < heads.length / 2) return null
  const v = symmetricEigen(t).vectors[0] as P
  return v[2] < 0 ? [-v[0], -v[1], -v[2]] : v
}

/** The direction centred points spread least along, pointed along +z: with no side known, simulation boxes put the bilayer in xy. */
function leastSpread(d: P[]): P {
  const cov = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]
  for (const p of d) for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) cov[r][k] += p[r] * p[k]
  const v = symmetricEigen(cov).vectors[2] as P
  return v[2] < 0 ? [-v[0], -v[1], -v[2]] : v
}

/** The heads split into two sheets at the widest gap along `normal`, with each sheet's mean height and spread. */
function leaflets(heads: P[], c: P, normal: P) {
  const n = heads.length
  const order = heads.map((p, i) => ({ i, t: dot([p[0] - c[0], p[1] - c[1], p[2] - c[2]], normal) })).sort((a, b) => a.t - b.t)
  let at = 0
  let gap = 0
  for (let k = 1; k < n; k++)
    if (order[k].t - order[k - 1].t > gap) {
      gap = order[k].t - order[k - 1].t
      at = k
    }
  if (at < n / 4 || n - at < n / 4) return null
  const avg = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length
  const sd = (v: number[], m: number) => Math.sqrt(avg(v.map((x) => (x - m) ** 2)))
  const tl = order.slice(0, at).map((o) => o.t)
  const tu = order.slice(at).map((o) => o.t)
  const lo = avg(tl)
  const hi = avg(tu)
  return {
    lower: order.slice(0, at).map((o) => heads[o.i]),
    upper: order.slice(at).map((o) => heads[o.i]),
    lo,
    hi,
    sdLo: sd(tl, lo),
    sdHi: sd(tu, hi),
  }
}

/**
 * The membrane's own axes for the drawing views, in the order `viewRotation` takes them: across (the longest
 * in-plane direction of the points), up (the normal), and toward the viewer. Front then shows the membrane level and
 * edge-on with its outer side up, and Top looks down on it from the outer side. `include`, if given, picks the
 * points that set the direction across: the protein's, so a square patch of bilayer round it doesn't.
 */
export function membraneAxes(m: Membrane, position: Float32Array, count: number, include?: (i: number) => boolean): number[][] {
  const up = m.normal
  // In-plane spread of the points: a 2 x 2 problem in any basis of the plane.
  const seed = Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]
  const u = unit(cross(up, seed))
  const v = cross(up, u)
  let suu = 0
  let suv = 0
  let svv = 0
  let cu = 0
  let cv = 0
  let used = 0
  const pick = (i: number) => !include || include(i)
  for (let i = 0; i < count; i++) {
    if (!pick(i)) continue
    cu += dot(u, [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]])
    cv += dot(v, [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]])
    used++
  }
  if (include && !used) return membraneAxes(m, position, count)
  cu /= Math.max(1, used)
  cv /= Math.max(1, used)
  for (let i = 0; i < count; i++) {
    if (!pick(i)) continue
    const p = [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]]
    const a = dot(u, p) - cu
    const b = dot(v, p) - cv
    suu += a * a
    suv += a * b
    svv += b * b
  }
  // Angle of the larger principal direction in the (u, v) plane.
  const angle = 0.5 * Math.atan2(2 * suv, suu - svv)
  const across = unit([u[0] * Math.cos(angle) + v[0] * Math.sin(angle), u[1] * Math.cos(angle) + v[1] * Math.sin(angle), u[2] * Math.cos(angle) + v[2] * Math.sin(angle)])
  return [across, [...up], cross(across, up)]
}

function cross(a: number[], b: number[]) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
function unit(a: number[]) {
  const n = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / n, a[1] / n, a[2] / n]
}
