// Which parts of a drawing touch: the scene the colour system solves (see palette). Two chains touch when 20 or more
// pairs of their heavy atoms are within 4.5 Å, assembly copies included; a brush of a few atoms is not a contact
// anyone sees. Ligands and ions are noted with the chains they sit on.
//
// The search runs on chains and is kept per structure and geometry, so changing colours, strength or "colour by"
// does not repeat it. Very large drawings use one atom per residue (CA, P) at 8 Å and 3 pairs, at a fraction of
// the cost: forced on, it finds all 40 of 1AON's contacts by chain and 2 more, and 178 of 6HKT's 179 and 3 more.
import type { Appearance } from './appearance'
import { pairKey, type Part, type PartKind, type Scene } from './palette'
import { KIND, type Structure } from './structure'

const DNA = new Set(['DA', 'DC', 'DG', 'DT', 'DI', 'DU'])
const MIN_PAIRS = 20
/** Above this many spheres, contacts are found on one atom per residue. */
const COARSE_ABOVE = 250_000

interface ChainContacts {
  /** Pairs of chain indices that touch, with how many atom pairs meet. */
  pairs: Map<string, number>
  /** Ligand codes, each with the chains it touches. */
  ligandOn: Map<string, Set<number>>
  ionOn: Set<number>
  /** Spheres drawn per chain, and its kind. */
  size: Map<number, number>
  kind: Map<number, PartKind>
  lipids: boolean
}

/** The draw list's geometry, as the contacts need it. */
export interface Geometry {
  count: number
  position: Float32Array
  atom: Uint32Array
}

const cache = new WeakMap<Structure, Map<string, ChainContacts>>()

export function chainContacts(s: Structure, g: Geometry, key: string): ChainContacts {
  let byKey = cache.get(s)
  if (!byKey) cache.set(s, (byKey = new Map()))
  const hit = byKey.get(key)
  if (hit) return hit
  const coarse = g.count > COARSE_ABOVE
  const cell = coarse ? 8 : s.coarse ? 6.5 : 4.5
  const ca = s.atomNames.indexOf('CA')
  const p = s.atomNames.indexOf('P')
  const hydrogen = new Set(['H', 'D'].map((e) => s.elements.indexOf(e)).filter((e) => e >= 0))
  const size = new Map<number, number>()
  const kind = new Map<number, PartKind>()
  let lipids = false
  const used: number[] = []
  for (let j = 0; j < g.count; j++) {
    const i = g.atom[j]
    const k = s.kind[i]
    if (k === KIND.lipid) lipids = true
    if (k <= KIND.nucleic) {
      const ci = s.chain[i]
      size.set(ci, (size.get(ci) ?? 0) + 1)
      if (!kind.has(ci)) kind.set(ci, k === KIND.protein ? 'protein' : DNA.has(s.resNames[s.resName[i]]) ? 'dna' : 'rna')
    }
    if (k > KIND.ion || hydrogen.has(s.element[i])) continue
    if (coarse && k <= KIND.nucleic && s.atomName[i] !== ca && s.atomName[i] !== p) continue
    used.push(j)
  }
  // A dense grid of cells one cutoff wide, atoms sorted by cell (a counting sort): each pair is met once, from the
  // lower cell of the two (13 neighbouring cells and its own).
  const n = used.length
  const lo = [Infinity, Infinity, Infinity]
  for (const j of used) for (let c = 0; c < 3; c++) lo[c] = Math.min(lo[c], g.position[j * 3 + c])
  const cx = new Int32Array(n * 3)
  const dims = [1, 1, 1]
  used.forEach((j, u) => {
    for (let c = 0; c < 3; c++) {
      const v = Math.floor((g.position[j * 3 + c] - lo[c]) / cell)
      cx[u * 3 + c] = v
      if (v + 1 > dims[c]) dims[c] = v + 1
    }
  })
  const [nx, ny, nz] = dims
  const cellIndex = (x: number, y: number, z: number) => (z * ny + y) * nx + x
  const start = new Int32Array(nx * ny * nz + 1)
  for (let u = 0; u < n; u++) start[cellIndex(cx[u * 3], cx[u * 3 + 1], cx[u * 3 + 2]) + 1]++
  for (let k = 0; k < nx * ny * nz; k++) start[k + 1] += start[k]
  const fill = start.slice(0, nx * ny * nz)
  const order = new Int32Array(n)
  for (let u = 0; u < n; u++) order[fill[cellIndex(cx[u * 3], cx[u * 3 + 1], cx[u * 3 + 2])]++] = used[u]
  const HALF: [number, number, number][] = []
  for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dz > 0 || (dz === 0 && (dy > 0 || (dy === 0 && dx > 0)))) HALF.push([dx, dy, dz])

  const pairs = new Map<string, number>()
  const ligandOn = new Map<string, Set<number>>()
  const ionOn = new Set<number>()
  const r2 = cell * cell
  const meet = (j: number, m: number) => {
    const ij = g.atom[j]
    const im = g.atom[m]
    const kj = s.kind[ij]
    const km = s.kind[im]
    // Only polymer to polymer, ligand or ion pairs matter; most neighbours are in the same chain.
    const pj = kj <= KIND.nucleic
    const pm = km <= KIND.nucleic
    if (!pj && !pm) return
    if (pj && pm && s.chain[ij] === s.chain[im]) return
    const ex = g.position[j * 3] - g.position[m * 3]
    const ey = g.position[j * 3 + 1] - g.position[m * 3 + 1]
    const ez = g.position[j * 3 + 2] - g.position[m * 3 + 2]
    if (ex * ex + ey * ey + ez * ez > r2) return
    if (pj && pm) {
      const k = pairKey(s.chain[ij], s.chain[im])
      pairs.set(k, (pairs.get(k) ?? 0) + 1)
      return
    }
    const poly = pj ? ij : im
    const other = pj ? im : ij
    const ko = pj ? km : kj
    if (ko === KIND.ligand) {
      const code = s.resNames[s.resName[other]]
      let set = ligandOn.get(code)
      if (!set) ligandOn.set(code, (set = new Set()))
      set.add(s.chain[poly])
    } else if (ko === KIND.ion) ionOn.add(s.chain[poly])
  }
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const c0 = cellIndex(x, y, z)
        const a0 = start[c0]
        const a1 = start[c0 + 1]
        if (a0 === a1) continue
        for (let p0 = a0; p0 < a1; p0++) for (let p1 = p0 + 1; p1 < a1; p1++) meet(order[p0], order[p1])
        for (const [dx, dy, dz] of HALF) {
          const X = x + dx
          const Y = y + dy
          const Z = z + dz
          if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue
          const c1 = cellIndex(X, Y, Z)
          for (let p0 = a0; p0 < a1; p0++) for (let p1 = start[c1]; p1 < start[c1 + 1]; p1++) meet(order[p0], order[p1])
        }
      }
  // One atom per residue meets far fewer partners: scale the threshold with it.
  const min = coarse ? 3 : MIN_PAIRS
  for (const [k, v] of pairs) if (v < min) pairs.delete(k)
  const out = { pairs, ligandOn, ionOn, size, kind, lipids }
  byKey.set(key, out)
  return out
}

/** The scene for the colour system: parts are molecules or chains, as the appearance colours them. */
export function sceneOf(s: Structure, a: Appearance, g: Geometry): { scene: Scene; partOfChain: number[] } {
  const key = `${a.assembly}|${a.hiddenChains.join(',')}|${a.showLigands}|${a.showIons}|${a.showLipids}|${g.count}`
  const c = chainContacts(s, g, key)
  const byChain = a.colorBy === 'chain'
  const partOfChain = s.chains.map(() => -1)
  const parts: Part[] = []
  const partOfEntity = new Map<number, number>()
  for (const ci of [...c.size.keys()].sort((x, y) => x - y)) {
    const chain = s.chains[ci]
    const name = s.entities[chain.entity]?.name ?? `Chain ${chain.id}`
    if (byChain) {
      partOfChain[ci] = parts.length
      parts.push({ key: `chain:${chain.id}`, name: `${name}, chain ${chain.id}`, kind: c.kind.get(ci)!, size: c.size.get(ci)!, group: chain.entity })
      continue
    }
    let pi = partOfEntity.get(chain.entity)
    if (pi === undefined) {
      pi = parts.length
      partOfEntity.set(chain.entity, pi)
      parts.push({ key: `entity:${chain.entity}`, name, kind: c.kind.get(ci)!, size: 0, group: chain.entity })
    }
    parts[pi].size += c.size.get(ci)!
    partOfChain[ci] = pi
  }
  const touches = new Map<string, number>()
  for (const [k, v] of c.pairs) {
    const [x, y] = k.split('-').map(Number)
    const a1 = partOfChain[x]
    const b1 = partOfChain[y]
    if (a1 < 0 || b1 < 0 || a1 === b1) continue
    touches.set(pairKey(a1, b1), (touches.get(pairKey(a1, b1)) ?? 0) + v)
  }
  const ligandOn = new Map<string, Set<number>>()
  for (const [code, chains] of c.ligandOn) ligandOn.set(code, new Set([...chains].map((ci) => partOfChain[ci]).filter((x) => x >= 0)))
  const ionOn = new Set([...c.ionOn].map((ci) => partOfChain[ci]).filter((x) => x >= 0))
  return { scene: { parts, touches, ligandOn, ionOn, lipids: c.lipids }, partOfChain }
}
