// Representations: how the molecule's atoms are drawn. Spacefill is the draw list's own spheres. The others swap the
// polymer's spheres for a mesh (cartoon, tube, pipes and planks, surfaces) or shrink every sphere and add bonds (ball
// and stick, sticks). Every mesh vertex names a draw-list sphere, so the renderer's colour, lines, picking and
// highlights work on all of them unchanged. Ligands, ions and lipids stay spheres beside a cartoon or surface.
import type { DrawList } from './appearance'
import { joinMeshes, MeshBuilder, type Mesh } from './mesh'
import { backboneOf, SS, type Backbone } from './secondary'
import { KIND, type Structure } from './structure'
import { buildSurface } from './surface'

export type RepKind = 'spacefill' | 'molecular' | 'gaussian' | 'cartoon' | 'tube' | 'pipes' | 'ballstick' | 'sticks'

/** Names in the app, in sentence case. Molecular Nodes calls the tube a ribbon. */
export const REP_NAMES: Record<RepKind, string> = {
  spacefill: 'Spacefill',
  molecular: 'Molecular surface',
  gaussian: 'Smooth surface',
  cartoon: 'Cartoon',
  tube: 'Tube',
  pipes: 'Pipes and planks',
  ballstick: 'Ball and stick',
  sticks: 'Sticks',
}

export interface RepGeometry {
  kind: RepKind
  /** Draw-list spheres to draw, and their radii; null draws them all at their own radius. */
  spheres: { index: Uint32Array; radius: Float32Array } | null
  mesh: Mesh | null
  /**
   * How far each draw-list sphere's part of the drawing reaches round its centre, Å; 0 where it isn't drawn on its
   * own (a side chain under a cartoon). Callouts anchor on, and are covered by, only what is drawn. Null: its radius.
   */
  reach: Float32Array | null
  /** For the numbers table and the status line; secondary says where a cartoon's helices and strands came from. */
  stats: { triangles: number; ms: number; spacing?: number; secondary?: 'file' | 'bonds' }
}

/**
 * The thinnest part each representation draws, Å, which line weights must not swamp: an atom; a surface's
 * smallest bumps; a cartoon's coil; the tube; a stick (for ball and stick, between its sticks and its balls).
 */
export const REP_FEATURE: Record<RepKind, number> = { spacefill: 3, molecular: 3, gaussian: 3, cartoon: 0.9, tube: 2.6, pipes: 0.9, ballstick: 0.6, sticks: 0.54 }

interface Profile {
  hw: number
  ht: number
  e: number
}

const ROUND = (r: number): Profile => ({ hw: r, ht: r, e: 1 })

/** Builds a representation of the draw list's atoms. */
export interface RepOptions {
  /** Surfaces: colour each patch as its residue (default) or as its nearest atom (for colour by element). */
  surfaceColor?: 'residue' | 'atom'
  blobby?: number
  spacing?: number
}

/** The draw list's parts a representation reads. */
export type RepList = Pick<DrawList, 'count' | 'position' | 'radius' | 'atom' | 'copy' | 'subunit'>

export function buildRepresentation(s: Structure, list: RepList, kind: RepKind, backbone?: Backbone, options: RepOptions = {}): RepGeometry {
  const t0 = performance.now()
  const done = (g: Omit<RepGeometry, 'stats' | 'kind' | 'reach'>, spacing?: number, secondary?: 'file' | 'bonds'): RepGeometry => ({
    kind,
    ...g,
    reach: g.spheres ? reachOf(list, g, kind === 'molecular' || kind === 'gaussian') : null,
    stats: { triangles: g.mesh ? g.mesh.index.length / 3 : 0, ms: performance.now() - t0, spacing, secondary },
  })
  if (kind === 'spacefill') return done({ spheres: null, mesh: null })
  const polymer = (j: number) => s.kind[list.atom[j]] <= KIND.nucleic
  if (kind === 'ballstick' || kind === 'sticks') {
    const stick = kind === 'sticks' ? 0.27 : 0.16
    const index = new Uint32Array(list.count)
    const radius = new Float32Array(list.count)
    for (let j = 0; j < list.count; j++) {
      index[j] = j
      const k = s.kind[list.atom[j]]
      // Ions and water have no bonds, so they keep a ball either way.
      radius[j] = k === KIND.ion || k === KIND.water ? list.radius[j] * 0.45 : kind === 'sticks' ? stick : list.radius[j] * 0.27
    }
    return done({ spheres: { index, radius }, mesh: bondMesh(s, list, stick) })
  }
  // The rest keep the non-polymer spheres as they are.
  const keep: number[] = []
  for (let j = 0; j < list.count; j++) if (!polymer(j)) keep.push(j)
  const others = { index: Uint32Array.from(keep), radius: Float32Array.from(keep.map((j) => list.radius[j])) }
  if (kind === 'molecular' || kind === 'gaussian') {
    const atoms: number[] = []
    for (let j = 0; j < list.count; j++) if (polymer(j)) atoms.push(j)
    if (!atoms.length) return done({ spheres: others, mesh: null })
    const position = new Float32Array(atoms.length * 3)
    const radius = new Float32Array(atoms.length)
    // Each patch of surface is drawn as its residue (its CA or P), so a residue reads as one colour rather than a
    // mottle of carbon and the rest; highlights, which colour whole residues, still show.
    const b = backbone ?? backboneOf(s)
    const first = firstEntries(s, list)
    const traceOf = new Map<number, number>()
    for (let k = 0; k < b.count; k++) if (b.trace[k] >= 0) traceOf.set(b.residue[k], b.trace[k])
    const group = new Uint32Array(atoms.length)
    atoms.forEach((j, n) => {
      position.set(list.position.subarray(j * 3, j * 3 + 3), n * 3)
      radius[n] = list.radius[j]
      const t = traceOf.get(s.residue[list.atom[j]])
      const tj = t !== undefined && first[t] >= 0 ? first[t] + list.copy[j] : -1
      group[n] = options.surfaceColor === 'atom' || tj < 0 || list.atom[tj] !== t ? j : tj
    })
    // One closed surface per subunit (a chain in one assembly copy): where two meet, the line between them is
    // where their surfaces cross, a clean curve, rather than a seam through one surface's grid.
    const bySub = new Map<number, number[]>()
    atoms.forEach((j, n) => {
      const l = bySub.get(list.subunit[j])
      if (l) l.push(n)
      else bySub.set(list.subunit[j], [n])
    })
    const meshes: Mesh[] = []
    let spacing = 0
    const budget = Math.max(1.5e6, 2.4e7 / bySub.size)
    // An assembly's copies of a chain are that chain moved by its operators, so its surface is built once and moved
    // with them: 2MS2's capsid builds 3 grids rather than 180. A copy is moved only when its atoms fit the move.
    const builtFor = new Map<number, { mesh: Mesh; js: number[]; copy: number }>()
    for (const ns of bySub.values()) {
      const js = ns.map((n) => atoms[n])
      const chain = s.chain[list.atom[js[0]]]
      const copy = list.copy[js[0]]
      const base = builtFor.get(chain)
      const moved = base && base.js.length === js.length ? moveSurface(list, base, copy) : null
      if (moved) {
        meshes.push(moved)
        continue
      }
      const p = new Float32Array(ns.length * 3)
      const rr = new Float32Array(ns.length)
      const gg = new Uint32Array(ns.length)
      ns.forEach((n, i) => {
        p.set(position.subarray(n * 3, n * 3 + 3), i * 3)
        rr[i] = radius[n]
        gg[i] = group[n]
      })
      const r = buildSurface({ position: p, radius: rr, group: gg, count: ns.length }, { kind, blobby: options.blobby, spacing: options.spacing, maxVoxels: Math.min(6e6, budget) })
      meshes.push(r.mesh)
      spacing = Math.max(spacing, r.spacing)
      if (!base) builtFor.set(chain, { mesh: r.mesh, js, copy })
    }
    return done({ spheres: others, mesh: joinMeshes(meshes) }, spacing)
  }
  const b = backbone ?? backboneOf(s)
  const extra: { j: number; r: number }[] = []
  const mesh = cartoonMesh(s, list, b, kind, extra)
  for (const e of extra) {
    keep.push(e.j)
  }
  const spheres = { index: Uint32Array.from(keep), radius: Float32Array.from([...others.radius, ...extra.map((e) => e.r)]) }
  let protein = false
  for (let k = 0; k < b.count && !protein; k++) protein = b.kind[k] === KIND.protein
  // A tube shows no helices or strands, so it doesn't say where they came from.
  return done({ spheres, mesh }, undefined, protein && kind !== 'tube' ? b.ssFrom : undefined)
}

// ---------- vectors ----------
type V = [number, number, number]
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: V): V => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const anyPerp = (t: V): V => norm(Math.abs(t[0]) < 0.9 ? cross(t, [1, 0, 0]) : cross(t, [0, 1, 0]))

/** Catmull-Rom through points, with its tangent, at parameter t in [0, n - 1]. */
function spline(P: V[], t: number): { p: V; d: V } {
  const n = P.length
  if (n === 1) return { p: P[0], d: [1, 0, 0] }
  const s = Math.min(n - 2, Math.max(0, Math.floor(t)))
  const u = t - s
  const at = (i: number): V => (i < 0 ? sub(mul(P[0], 2), P[1]) : i >= n ? sub(mul(P[n - 1], 2), P[n - 2]) : P[i])
  const p0 = at(s - 1), p1 = at(s), p2 = at(s + 1), p3 = at(s + 2)
  const p: V = [0, 0, 0]
  const d: V = [0, 0, 0]
  for (let c = 0; c < 3; c++) {
    const a = -p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]
    const b = 2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]
    const e = -p0[c] + p2[c]
    p[c] = 0.5 * (2 * p1[c] + e * u + b * u * u + a * u * u * u)
    d[c] = 0.5 * (e + 2 * b * u + 3 * a * u * u)
  }
  return { p, d }
}

/** A superellipse cross-section: half width along W, half thickness along N; e 1 is an ellipse, smaller is boxier. */
function section(pr: Profile, m: number): { x: number[]; y: number[]; nx: number[]; ny: number[] } {
  const x: number[] = [], y: number[] = [], nx: number[] = [], ny: number[] = []
  for (let i = 0; i < m; i++) {
    const th = (2 * Math.PI * i) / m
    const c = Math.cos(th), s = Math.sin(th)
    x.push(pr.hw * Math.sign(c) * Math.abs(c) ** pr.e)
    y.push(pr.ht * Math.sign(s) * Math.abs(s) ** pr.e)
    nx.push((Math.sign(c) * Math.abs(c) ** (2 - pr.e)) / pr.hw)
    ny.push((Math.sign(s) * Math.abs(s) ** (2 - pr.e)) / pr.ht)
  }
  return { x, y, nx, ny }
}

const lerpP = (a: Profile, b: Profile, w: number): Profile => ({ hw: a.hw + (b.hw - a.hw) * w, ht: a.ht + (b.ht - a.ht) * w, e: a.e + (b.e - a.e) * w })

/**
 * A chain's surface moved onto another copy of it. Each atom's copies are side by side in the draw list, so copy c of
 * sphere j is j + (c - c0). The move is the least-squares affine map from the built copy's atoms to this copy's, kept
 * only when every atom lands within 0.01 Å; otherwise (null) the copy is built on its own.
 */
export function moveSurface(list: RepList, base: { mesh: Mesh; js: number[]; copy: number }, copy: number): Mesh | null {
  const dc = copy - base.copy
  const n = base.js.length
  if (n < 4) return null
  const P = list.position
  const a = new Float64Array(3)
  const b = new Float64Array(3)
  for (const j of base.js) {
    const k = j + dc
    if (k < 0 || k >= list.count || list.atom[k] !== list.atom[j] || list.copy[k] !== copy) return null
    for (let d = 0; d < 3; d++) {
      a[d] += P[j * 3 + d]
      b[d] += P[k * 3 + d]
    }
  }
  for (let d = 0; d < 3; d++) {
    a[d] /= n
    b[d] /= n
  }
  // A = Sba · Saa⁻¹, from the covariances about the centroids.
  const saa = new Float64Array(9)
  const sba = new Float64Array(9)
  for (const j of base.js) {
    const k = j + dc
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) {
        saa[r * 3 + c] += (P[j * 3 + r] - a[r]) * (P[j * 3 + c] - a[c])
        sba[r * 3 + c] += (P[k * 3 + r] - b[r]) * (P[j * 3 + c] - a[c])
      }
  }
  const inv = invert3(saa)
  if (!inv) return null
  const A = new Float64Array(9)
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let m = 0; m < 3; m++) A[r * 3 + c] += sba[r * 3 + m] * inv[m * 3 + c]
  const t = [0, 1, 2].map((r) => b[r] - (A[r * 3] * a[0] + A[r * 3 + 1] * a[1] + A[r * 3 + 2] * a[2]))
  for (const j of base.js) {
    const k = j + dc
    for (let r = 0; r < 3; r++) {
      const q = A[r * 3] * P[j * 3] + A[r * 3 + 1] * P[j * 3 + 1] + A[r * 3 + 2] * P[j * 3 + 2] + t[r]
      if (Math.abs(q - P[k * 3 + r]) > 0.01) return null
    }
  }
  const m = base.mesh
  const nv = m.position.length / 3
  const out: Mesh = { position: new Float32Array(nv * 3), normal: new Float32Array(nv * 3), group: new Float32Array(nv), index: m.index.slice() }
  for (let v = 0; v < nv; v++) {
    const x = m.position[v * 3], y = m.position[v * 3 + 1], z = m.position[v * 3 + 2]
    const nx = m.normal[v * 3], ny = m.normal[v * 3 + 1], nz = m.normal[v * 3 + 2]
    let l = 0
    for (let r = 0; r < 3; r++) {
      out.position[v * 3 + r] = A[r * 3] * x + A[r * 3 + 1] * y + A[r * 3 + 2] * z + t[r]
      const w = A[r * 3] * nx + A[r * 3 + 1] * ny + A[r * 3 + 2] * nz
      out.normal[v * 3 + r] = w
      l += w * w
    }
    l = Math.sqrt(l) || 1
    for (let r = 0; r < 3; r++) out.normal[v * 3 + r] /= l
    const g = m.group[v] - 1 + dc
    out.group[v] = g >= 0 && g < list.count && list.atom[g] === list.atom[m.group[v] - 1] ? g + 1 : m.group[v]
  }
  // A mirror (none in real assemblies) turns the triangles inside out; wind them the other way.
  const det = A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6])
  if (det < 0) for (let i = 0; i < out.index.length; i += 3) [out.index[i + 1], out.index[i + 2]] = [out.index[i + 2], out.index[i + 1]]
  return out
}

function invert3(m: Float64Array): Float64Array | null {
  const [a, b, c, d, e, f, g, h, i] = m
  const A = e * i - f * h
  const B = -(d * i - f * g)
  const C = d * h - e * g
  const det = a * A + b * B + c * C
  if (!(Math.abs(det) > 1e-9)) return null
  const k = 1 / det
  return Float64Array.from([A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k])
}

/** List index of each atom's first copy (-1 where it isn't drawn); copy c is that + c. */
function firstEntries(s: Structure, list: RepList): Int32Array {
  const f = new Int32Array(s.atomCount).fill(-1)
  for (let j = 0; j < list.count; j++) if (j === 0 || list.atom[j] !== list.atom[j - 1]) f[list.atom[j]] = j
  return f
}

function cartoonMesh(s: Structure, list: RepList, b: Backbone, kind: 'cartoon' | 'tube' | 'pipes', extra: { j: number; r: number }[]): Mesh {
  const first = firstEntries(s, list)
  let copies = 1
  for (let j = 0; j < list.count; j++) if (list.copy[j] + 1 > copies) copies = list.copy[j] + 1
  const mb = new MeshBuilder()
  const pos = (j: number): V => [list.position[j * 3], list.position[j * 3 + 1], list.position[j * 3 + 2]]
  // Pieces: runs of joined residues whose trace atom is drawn.
  const pieces: number[][] = []
  let cur: number[] = []
  for (let k = 0; k < b.count; k++) {
    const ok = b.trace[k] >= 0 && first[b.trace[k]] >= 0
    if (!ok || b.brk[k]) {
      if (cur.length) pieces.push(cur)
      cur = []
    }
    if (ok) cur.push(k)
  }
  if (cur.length) pieces.push(cur)
  const tubeR = 1.3
  for (let c = 0; c < copies; c++) {
    const at = (atom: number) => (atom >= 0 && first[atom] >= 0 && list.copy[first[atom] + c] === c && list.atom[first[atom] + c] === atom ? first[atom] + c : -1)
    for (const piece of pieces) {
      const js = piece.map((k) => at(b.trace[k]))
      if (js.some((j) => j < 0)) continue
      const nucleic = b.kind[piece[0]] === KIND.nucleic
      const ss = piece.map((k) => (nucleic || kind === 'tube' ? SS.coil : b.ss[k]))
      if (piece.length === 1) {
        extra.push({ j: js[0], r: kind === 'tube' ? tubeR : 0.9 })
        continue
      }
      // Control points: the trace, with strands smoothed (their pleat taken out) and, for pipes, helices on their axis.
      const P: V[] = js.map(pos)
      for (let k = 1; k + 1 < P.length; k++) {
        if (ss[k] === SS.strand && ss[k - 1] === SS.strand && ss[k + 1] === SS.strand) P[k] = mul(add(add(pos(js[k - 1]), pos(js[k + 1])), mul(pos(js[k]), 2)), 0.25)
      }
      const helices = runs(ss, SS.helix)
      if (kind === 'pipes') {
        for (const [h0, h1] of helices) {
          if (h1 - h0 + 1 < 4) continue
          const axis = helixAxis(js.slice(h0, h1 + 1).map(pos))
          for (let k = h0; k <= h1; k++) P[k] = add(axis.o, mul(axis.d, dot(sub(pos(js[k]), axis.o), axis.d)))
          cylinder(mb, axis, P, h0, h1, js)
        }
      }
      // Width directions: the C=O of each residue, its sign kept from one to the next and its part along the chain taken
      // out below, as ribbons follow the peptide planes (Carson and Bugg 1986, J Mol Graph 4:121; Richardson 1981).
      let guides: (V | null)[] = piece.map((k) => {
        const C = at(b.c[k]), O = at(b.o[k])
        return !nucleic && C >= 0 && O >= 0 ? norm(sub(pos(O), pos(C))) : null
      })
      if (guides.some((g) => !g)) guides = guides.map(() => null)
      for (let k = 1; k < guides.length; k++) if (guides[k] && guides[k - 1] && dot(guides[k]!, guides[k - 1]!) < 0) guides[k] = mul(guides[k]!, -1)
      const prof = (k: number): Profile => {
        if (kind === 'tube') return ROUND(tubeR)
        if (nucleic) return ROUND(0.9)
        if (ss[k] === SS.helix && kind === 'cartoon') return { hw: 1.5, ht: 0.32, e: 0.55 }
        if (ss[k] === SS.strand) return { hw: 1.6, ht: 0.42, e: 0.3 }
        return ROUND(0.45)
      }
      const arrow = (k: number) => kind !== 'tube' && ss[k] === SS.strand && (k + 1 >= ss.length || ss[k + 1] !== SS.strand)
      const M = kind === 'tube' || nucleic ? 14 : 18
      const S = 8
      let W: V | null = null
      for (let k = 0; k < piece.length; k++) {
        const a = Math.max(0, k - 0.5)
        const z = Math.min(piece.length - 1, k + 0.5)
        const steps = Math.max(1, Math.round(((z - a) / 1) * S))
        let prevRing = -1
        for (let q = 0; q <= steps; q++) {
          const t = a + ((z - a) * q) / steps
          const { p, d } = spline(P, t)
          const T = norm(d)
          // The width direction: the guides where there are some, else carried along without twisting.
          let w: V
          const s0 = Math.min(piece.length - 2, Math.max(0, Math.floor(t)))
          const g0 = guides[s0], g1 = guides[s0 + 1]
          if (g0 && g1) {
            const u = t - s0
            w = add(mul(g0, 1 - u), mul(g1, u))
          } else w = W ?? anyPerp(T)
          w = sub(w, mul(T, dot(w, T)))
          if (Math.hypot(...w) < 1e-4) w = anyPerp(T)
          w = norm(w)
          W = w
          const N = cross(T, w)
          let pr: Profile
          if (arrow(k)) {
            const f = (t - a) / Math.max(1e-6, z - a)
            pr = { hw: 2.5 + (0.15 - 2.5) * f, ht: 0.42, e: 0.3 }
          } else {
            pr = prof(k)
            const blendWith = (n: number) => (n < 0 || n >= piece.length || arrow(n) ? null : prof(n))
            const dt = t - k
            const other = dt < 0 ? blendWith(k - 1) : blendWith(k + 1)
            if (other) pr = lerpP(pr, other, 0.5 * smooth(Math.min(1, Math.abs(dt) / 0.5)))
          }
          const sec = section(pr, M)
          const ring = mb.vertexCount
          for (let i = 0; i < M; i++) {
            const v = add(p, add(mul(w, sec.x[i]), mul(N, sec.y[i])))
            const n = add(mul(w, sec.nx[i]), mul(N, sec.ny[i]))
            mb.vertex(v[0], v[1], v[2], n[0], n[1], n[2], js[k])
          }
          if (prevRing >= 0) for (let i = 0; i < M; i++) mb.quad(prevRing + i, prevRing + ((i + 1) % M), ring + ((i + 1) % M), ring + i)
          // Caps: the ends of the piece, and the back of an arrowhead.
          const start = q === 0 && (k === 0 || (arrow(k) && kind !== 'tube'))
          const end = q === steps && k === piece.length - 1
          if (start || end) {
            if (pr.e === 1 && Math.abs(pr.hw - pr.ht) < 1e-6) extra.push({ j: js[k], r: pr.hw })
            else disc(mb, p, start ? mul(T, -1) : T, w, N, sec, js[k])
          }
          prevRing = ring
        }
      }
      if (nucleic) bases(mb, b, piece, at, pos, P, kind === 'tube')
    }
  }
  return mb.build()
}

const smooth = (x: number) => x * x * (3 - 2 * x)

function runs(ss: number[], code: number): [number, number][] {
  const out: [number, number][] = []
  for (let k = 0; k < ss.length; k++) {
    if (ss[k] !== code) continue
    let e = k
    while (e + 1 < ss.length && ss[e + 1] === code) e++
    out.push([k, e])
    k = e
  }
  return out
}

function disc(mb: MeshBuilder, p: V, n: V, w: V, N: V, sec: { x: number[]; y: number[] }, group: number) {
  const c = mb.vertex(p[0], p[1], p[2], n[0], n[1], n[2], group)
  const m = sec.x.length
  const ring = mb.vertexCount
  for (let i = 0; i < m; i++) {
    const v = add(p, add(mul(w, sec.x[i]), mul(N, sec.y[i])))
    mb.vertex(v[0], v[1], v[2], n[0], n[1], n[2], group)
  }
  for (let i = 0; i < m; i++) mb.triangle(c, ring + i, ring + ((i + 1) % m))
}

/** A helix's axis: from the bisectors at each CA (as in Kahn's method), the line through their tips. */
function helixAxis(ca: V[]): { o: V; d: V; t0: number; t1: number } {
  const tips: V[] = []
  for (let i = 1; i + 1 < ca.length; i++) {
    const bis = add(sub(ca[i - 1], ca[i]), sub(ca[i + 1], ca[i]))
    tips.push(add(ca[i], mul(norm(bis), 2.3)))
  }
  const o: V = mul(tips.reduce((a, b) => add(a, b), [0, 0, 0] as V), 1 / tips.length)
  // Principal direction by power iteration.
  let d: V = norm(sub(tips[tips.length - 1], tips[0]))
  for (let it = 0; it < 20; it++) {
    let nd: V = [0, 0, 0]
    for (const t of tips) {
      const r = sub(t, o)
      nd = add(nd, mul(r, dot(r, d)))
    }
    d = norm(nd)
  }
  if (dot(d, sub(ca[ca.length - 1], ca[0])) < 0) d = mul(d, -1)
  return { o, d, t0: dot(sub(ca[0], o), d) - 1.2, t1: dot(sub(ca[ca.length - 1], o), d) + 1.2 }
}

/** A pipe: the helix's cylinder in one slice per residue, closed at both ends. */
function cylinder(mb: MeshBuilder, axis: { o: V; d: V; t0: number; t1: number }, _P: V[], h0: number, h1: number, js: number[]) {
  const R = 2.3
  const M = 24
  const u = anyPerp(axis.d)
  const v = cross(axis.d, u)
  const n = h1 - h0 + 1
  const sec = { x: [] as number[], y: [] as number[] }
  for (let i = 0; i < M; i++) {
    sec.x.push(R * Math.cos((2 * Math.PI * i) / M))
    sec.y.push(R * Math.sin((2 * Math.PI * i) / M))
  }
  for (let k = 0; k < n; k++) {
    const a = axis.t0 + ((axis.t1 - axis.t0) * k) / n
    const z = axis.t0 + ((axis.t1 - axis.t0) * (k + 1)) / n
    const g = js[h0 + k]
    const r0 = mb.vertexCount
    for (const t of [a, z]) {
      const c = add(axis.o, mul(axis.d, t))
      for (let i = 0; i < M; i++) {
        const nn = add(mul(u, sec.x[i]), mul(v, sec.y[i]))
        const p = add(c, nn)
        mb.vertex(p[0], p[1], p[2], nn[0], nn[1], nn[2], g)
      }
    }
    for (let i = 0; i < M; i++) mb.quad(r0 + i, r0 + ((i + 1) % M), r0 + M + ((i + 1) % M), r0 + M + i)
  }
  disc(mb, add(axis.o, mul(axis.d, axis.t0)), mul(axis.d, -1), u, v, sec, js[h0])
  disc(mb, add(axis.o, mul(axis.d, axis.t1)), axis.d, u, v, sec, js[h1])
}

/** Nucleotide bases: a rod from the backbone to the base, and (in a cartoon) the base's rings as a slab. */
function bases(mb: MeshBuilder, b: Backbone, piece: number[], at: (atom: number) => number, pos: (j: number) => V, P: V[], ladder: boolean) {
  for (let k = 0; k < piece.length; k++) {
    const ring = b.ring[piece[k]]
    if (!ring.length) continue
    const js = Array.from(ring, (a) => at(a))
    if (js.some((j) => j < 0)) continue
    const group = at(b.c1[piece[k]]) >= 0 ? at(b.c1[piece[k]]) : js[0]
    const pts = js.map(pos)
    const centre = mul(pts.reduce((a, c) => add(a, c), [0, 0, 0] as V), 1 / pts.length)
    const from = spline(P, Math.min(P.length - 1, k + 0.5)).p
    rod(mb, from, ladder ? centre : pts[0], ladder ? 0.7 : 0.45, group)
    if (ladder) continue
    // Newell's normal of the ring outline.
    let nrm: V = [0, 0, 0]
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length]
      nrm = add(nrm, [(a[1] - c[1]) * (a[2] + c[2]), (a[2] - c[2]) * (a[0] + c[0]), (a[0] - c[0]) * (a[1] + c[1])])
    }
    nrm = norm(nrm)
    const th = 0.45
    for (const side of [1, -1]) {
      const off = mul(nrm, th * side)
      const c0 = mb.vertex(...add(centre, off), ...mul(nrm, side), group)
      const r0 = mb.vertexCount
      for (const p of pts) mb.vertex(...add(p, off), ...mul(nrm, side), group)
      for (let i = 0; i < pts.length; i++) {
        if (side > 0) mb.triangle(c0, r0 + i, r0 + ((i + 1) % pts.length))
        else mb.triangle(c0, r0 + ((i + 1) % pts.length), r0 + i)
      }
    }
    // The slab's edge.
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length]
      const out = norm(cross(sub(c, a), nrm))
      const v0 = mb.vertex(...add(a, mul(nrm, th)), ...out, group)
      mb.vertex(...add(c, mul(nrm, th)), ...out, group)
      mb.vertex(...add(c, mul(nrm, -th)), ...out, group)
      mb.vertex(...add(a, mul(nrm, -th)), ...out, group)
      mb.quad(v0, v0 + 1, v0 + 2, v0 + 3)
    }
  }
}

/** An open cylinder from a to b, every vertex standing for `group`. */
function rod(mb: MeshBuilder, a: V, b: V, r: number, group: number, m = 10) {
  const axis = sub(b, a)
  if (Math.hypot(...axis) < 1e-4) return
  const d = norm(axis)
  const u = anyPerp(d)
  const v = cross(d, u)
  const r0 = mb.vertexCount
  for (const p of [a, b])
    for (let i = 0; i < m; i++) {
      const th = (2 * Math.PI * i) / m
      const n = add(mul(u, Math.cos(th)), mul(v, Math.sin(th)))
      const q = add(p, mul(n, r))
      mb.vertex(q[0], q[1], q[2], n[0], n[1], n[2], group)
    }
  for (let i = 0; i < m; i++) mb.quad(r0 + i, r0 + ((i + 1) % m), r0 + m + ((i + 1) % m), r0 + m + i)
}

/** Covalent radii, Å (Cordero et al. 2008), for finding bonds by distance. */
const COVALENT: Record<string, number> = { H: 0.31, D: 0.31, C: 0.76, N: 0.71, O: 0.66, S: 1.05, P: 1.07, SE: 1.2, Se: 1.2, F: 0.57, CL: 1.02, Cl: 1.02, BR: 1.2, Br: 1.2, I: 1.39, FE: 1.32, Fe: 1.32, ZN: 1.22, Zn: 1.22, MG: 1.41, Mg: 1.41, CU: 1.32, Cu: 1.32, MN: 1.39, Mn: 1.39, CO: 1.26, Co: 1.26, NI: 1.24, Ni: 1.24, B: 0.84, SI: 1.11, Si: 1.11 }

/** Bonds by distance (within the sum of covalent radii + 0.45 Å), in the same assembly copy; each half is its atom's. */
/**
 * Each sphere's reach as drawn: its own sphere, else the farthest point of the mesh that stands for it. A surface
 * follows its atoms' spheres (its patches stand for whole residues, so the mesh can't say which atom reaches where).
 */
function reachOf(list: RepList, g: Pick<RepGeometry, 'spheres' | 'mesh'>, surface: boolean): Float32Array {
  const reach = new Float32Array(list.count)
  if (surface && g.mesh) for (let j = 0; j < list.count; j++) reach[j] = list.radius[j]
  else if (g.mesh) {
    const m = g.mesh
    for (let v = 0; v < m.group.length; v++) {
      const j = m.group[v] - 1
      const d = Math.hypot(m.position[v * 3] - list.position[j * 3], m.position[v * 3 + 1] - list.position[j * 3 + 1], m.position[v * 3 + 2] - list.position[j * 3 + 2])
      if (d > reach[j]) reach[j] = d
    }
  }
  if (g.spheres) g.spheres.index.forEach((j, n) => (reach[j] = Math.max(reach[j], g.spheres!.radius[n])))
  return reach
}

/**
 * Covalent bonds by distance, as pairs of draw-list entries: two atoms of one copy closer than their covalent radii
 * (Cordero 2008) and 0.45 Å; ions and water bond to nothing, hydrogens never to each other.
 */
export function bondsOf(s: Structure, list: RepList): Uint32Array {
  const cell = 2.5
  const grid = new Map<number, number[]>()
  const key = (i: number, j: number, k: number) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512)
  const cov = new Float32Array(list.count)
  for (let j = 0; j < list.count; j++) {
    const k = s.kind[list.atom[j]]
    if (k === KIND.ion || k === KIND.water) {
      cov[j] = -1
      continue
    }
    cov[j] = COVALENT[s.elements[s.element[list.atom[j]]]] ?? 0.9
    const c = key(Math.floor(list.position[j * 3] / cell), Math.floor(list.position[j * 3 + 1] / cell), Math.floor(list.position[j * 3 + 2] / cell))
    const l = grid.get(c)
    if (l) l.push(j)
    else grid.set(c, [j])
  }
  const isH = (j: number) => {
    const e = s.elements[s.element[list.atom[j]]]
    return e === 'H' || e === 'D'
  }
  const pairs: number[] = []
  for (let a = 0; a < list.count; a++) {
    if (cov[a] < 0) continue
    const x = list.position[a * 3], y = list.position[a * 3 + 1], z = list.position[a * 3 + 2]
    const gi = Math.floor(x / cell), gj = Math.floor(y / cell), gk = Math.floor(z / cell)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++)
          for (const c of grid.get(key(gi + i, gj + j, gk + k)) ?? []) {
            if (c <= a || list.copy[c] !== list.copy[a]) continue
            if (isH(a) && isH(c)) continue
            const d = Math.hypot(list.position[c * 3] - x, list.position[c * 3 + 1] - y, list.position[c * 3 + 2] - z)
            if (d < 0.4 || d > cov[a] + cov[c] + 0.45) continue
            pairs.push(a, c)
          }
  }
  return Uint32Array.from(pairs)
}

/** Each bond as two half rods, each half its own atom's, so it takes that atom's colour and picks it. */
function bondMesh(s: Structure, list: RepList, r: number): Mesh {
  const mb = new MeshBuilder()
  const pairs = bondsOf(s, list)
  const at = (j: number): V => [list.position[j * 3], list.position[j * 3 + 1], list.position[j * 3 + 2]]
  for (let n = 0; n < pairs.length; n += 2) {
    const a = pairs[n], c = pairs[n + 1]
    const p = at(a), q = at(c)
    const mid = mul(add(p, q), 0.5)
    rod(mb, p, mid, r, a, 10)
    rod(mb, mid, q, r, c, 10)
  }
  return mb.build()
}

export { joinMeshes }
