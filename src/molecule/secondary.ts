// The polymer's backbone, residue by residue, and its secondary structure, for cartoons and tubes.
//
// Secondary structure comes from the file's own HELIX and SHEET records (mmCIF struct_conf and struct_sheet_range)
// when it has them, as ChimeraX and PyMOL do: the wwPDB adds them to most protein entries, computed with PROMOTIF or
// given by the authors, though a short peptide whose strands pair only with symmetry copies has none. Files without
// them (models, simulations, edited files, converted files, such peptides) get it from the
// backbone's hydrogen bonds as DSSP does (Kabsch and Sander 1983, Biopolymers 22:2577), cut down to what a drawing
// shows: α helices (H, two consecutive i → i + 4 turns), β strands (E, ladders of two or more bridges, with a gap of
// one residue kept in the strand), and π (I) and 3₁₀ (G) helices, all drawn as helices. Turns and bends are coil.
import { KIND, type Structure } from './structure'

export const SS = { coil: 0, helix: 1, strand: 2 } as const

/** The polymer residues of a structure in file order, with their backbone atoms (-1 where missing). */
export interface Backbone {
  count: number
  /** Structure chain index. */
  chain: Uint16Array
  /** KIND.protein or KIND.nucleic. */
  kind: Uint8Array
  /** Structure residue number (Structure.residue) of each. */
  residue: Int32Array
  /** First and last + 1 atom of each. */
  start: Int32Array
  end: Int32Array
  /** The atom the backbone passes through: CA for proteins (BB for Martini beads), P for nucleotides (else C4'). */
  trace: Int32Array
  n: Int32Array
  c: Int32Array
  o: Int32Array
  /** Nucleotides: C1' and the base's ring atoms, in order round the ring (purines: the outline of both rings). */
  c1: Int32Array
  ring: Int32Array[]
  /** 1 where this residue isn't joined to the one before it (a new chain, a gap, a change of kind). */
  brk: Uint8Array
  ss: Uint8Array
  /** Where ss came from: the file's records, or the hydrogen bonds. */
  ssFrom: 'file' | 'bonds'
}

const PURINE = ['N9', 'C8', 'N7', 'C5', 'C6', 'N1', 'C2', 'N3', 'C4']
const PYRIMIDINE = ['N1', 'C2', 'N3', 'C4', 'C5', 'C6']

export function backboneOf(s: Structure): Backbone {
  const name = s.atomNames.map((n) => n.replace(/\*/g, "'"))
  const rows: { chain: number; kind: number; residue: number; start: number; end: number }[] = []
  for (let i = 0; i < s.atomCount; i++) {
    const k = s.kind[i]
    if (k !== KIND.protein && k !== KIND.nucleic) continue
    const last = rows[rows.length - 1]
    if (last && last.residue === s.residue[i] && last.end === i) last.end = i + 1
    else rows.push({ chain: s.chain[i], kind: k, residue: s.residue[i], start: i, end: i + 1 })
  }
  const count = rows.length
  const b: Backbone = {
    count,
    chain: new Uint16Array(count),
    kind: new Uint8Array(count),
    residue: new Int32Array(count),
    start: new Int32Array(count),
    end: new Int32Array(count),
    trace: new Int32Array(count).fill(-1),
    n: new Int32Array(count).fill(-1),
    c: new Int32Array(count).fill(-1),
    o: new Int32Array(count).fill(-1),
    c1: new Int32Array(count).fill(-1),
    ring: [],
    brk: new Uint8Array(count),
    ss: new Uint8Array(count),
    ssFrom: 'bonds',
  }
  const empty = new Int32Array(0)
  rows.forEach((r, k) => {
    b.chain[k] = r.chain
    b.kind[k] = r.kind
    b.residue[k] = r.residue
    b.start[k] = r.start
    b.end[k] = r.end
    const at: Record<string, number> = {}
    for (let i = r.start; i < r.end; i++) if (!(name[s.atomName[i]] in at)) at[name[s.atomName[i]]] = i
    if (r.kind === KIND.protein) {
      b.trace[k] = at.CA ?? at.BB ?? -1
      b.n[k] = at.N ?? -1
      b.c[k] = at.C ?? -1
      b.o[k] = at.O ?? at.OT1 ?? at.O1 ?? -1
      b.ring.push(empty)
    } else {
      b.trace[k] = at.P ?? at["C4'"] ?? at.BB1 ?? -1
      b.c1[k] = at["C1'"] ?? -1
      const purine = 'N9' in at && 'C8' in at
      const names = purine ? PURINE : PYRIMIDINE
      const ring = names.map((nm) => at[nm] ?? -1)
      b.ring.push(ring.every((x) => x >= 0) ? Int32Array.from(ring) : empty)
    }
  })
  const d = (i: number, j: number) => Math.hypot(s.x[i] - s.x[j], s.y[i] - s.y[j], s.z[i] - s.z[j])
  for (let k = 0; k < count; k++) {
    if (k === 0 || b.chain[k] !== b.chain[k - 1] || b.kind[k] !== b.kind[k - 1]) {
      b.brk[k] = 1
      continue
    }
    if (b.kind[k] === KIND.protein && b.c[k - 1] >= 0 && b.n[k] >= 0) b.brk[k] = d(b.c[k - 1], b.n[k]) > 2.2 ? 1 : 0
    else if (b.trace[k] >= 0 && b.trace[k - 1] >= 0) b.brk[k] = d(b.trace[k - 1], b.trace[k]) > (b.kind[k] === KIND.protein ? 4.3 : 8.5) ? 1 : 0
    else b.brk[k] = 1
  }
  if (secondaryFromFile(s, b)) b.ssFrom = 'file'
  else assignSecondary(s, b)
  return b
}

/**
 * Marks the helices and strands the file records, ends included; false when it records none that match its
 * residues. A range whose end residues aren't in the file runs from the first residue after its start to the last
 * before its end.
 */
function secondaryFromFile(s: Structure, b: Backbone): boolean {
  if (!s.secondary?.length) return false
  const byChain = new Map<string, number[]>()
  for (let k = 0; k < b.count; k++) {
    if (b.kind[k] !== KIND.protein) continue
    const id = s.chains[b.chain[k]].id
    const list = byChain.get(id)
    if (list) list.push(k)
    else byChain.set(id, [k])
  }
  const seq = (k: number) => s.resSeq[b.start[k]]
  const ins = (k: number) => (s.insCode[b.start[k]] ? String.fromCharCode(s.insCode[b.start[k]]) : '')
  let marked = 0
  for (const r of s.secondary) {
    const list = byChain.get(r.chain)
    if (!list) continue
    const at = (n: number, code: string) => (k: number) => seq(k) === n && ins(k) === code.charAt(0)
    let i0 = list.findIndex(at(r.start, r.startIns))
    if (i0 < 0) i0 = list.findIndex((k) => seq(k) > r.start)
    let i1 = lastIndex(list, at(r.end, r.endIns))
    if (i1 < 0) i1 = lastIndex(list, (k) => seq(k) < r.end)
    // Numbers that restart or jump (a chain renumbered part way) would make a range run on: skip it.
    if (i0 < 0 || i1 < i0 || i1 - i0 > r.end - r.start + 12) continue
    for (let i = i0; i <= i1; i++) b.ss[list[i]] = r.kind
    marked += i1 - i0 + 1
  }
  return marked > 0
}

function lastIndex(list: number[], test: (k: number) => boolean) {
  for (let i = list.length - 1; i >= 0; i--) if (test(list[i])) return i
  return -1
}

/**
 * DSSP's electrostatic hydrogen bond energy between the C=O of residue i and the N-H of residue j, kcal/mol
 * (0.084 x 332 x (1/rON + 1/rCH - 1/rOH - 1/rCN)); the H is placed 1 Å from N, away from the C=O before it.
 */
function hbondEnergy(s: Structure, b: Backbone, i: number, j: number): number {
  const O = b.o[i]
  const C = b.c[i]
  const N = b.n[j]
  // Proline's N carries no H, and the first residue after a break has no C=O before it to place one by.
  if (O < 0 || C < 0 || N < 0 || b.brk[j] || j === 0 || s.resNames[s.resName[b.start[j]]] === 'PRO') return 0
  const cp = b.c[j - 1]
  const op = b.o[j - 1]
  if (cp < 0 || op < 0) return 0
  let hx = s.x[cp] - s.x[op]
  let hy = s.y[cp] - s.y[op]
  let hz = s.z[cp] - s.z[op]
  const l = Math.hypot(hx, hy, hz) || 1
  hx = s.x[N] + hx / l
  hy = s.y[N] + hy / l
  hz = s.z[N] + hz / l
  const r = (ax: number, ay: number, az: number, a: number) => Math.max(0.5, Math.hypot(ax - s.x[a], ay - s.y[a], az - s.z[a]))
  const rON = r(s.x[N], s.y[N], s.z[N], O)
  const rCH = r(hx, hy, hz, C)
  const rOH = r(hx, hy, hz, O)
  const rCN = r(s.x[N], s.y[N], s.z[N], C)
  // DSSP floors the energy at -9.9, so two atoms too close make no stronger bond than that.
  return Math.max(-9.9, 27.888 * (1 / rON + 1 / rCH - 1 / rOH - 1 / rCN))
}

function assignSecondary(s: Structure, b: Backbone) {
  const n = b.count
  // Candidate pairs: protein residues whose CAs are within 9 Å, found on a grid.
  const ca = b.trace
  const cell = 9
  const grid = new Map<string, number[]>()
  const key = (x: number, y: number, z: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`
  for (let k = 0; k < n; k++) {
    if (b.kind[k] !== KIND.protein || ca[k] < 0) continue
    const g = key(s.x[ca[k]], s.y[ca[k]], s.z[ca[k]])
    const list = grid.get(g)
    if (list) list.push(k)
    else grid.set(g, [k])
  }
  // As in DSSP, each N-H keeps its two best bonds (lowest energy, under -0.5 kcal/mol): best[j] is j's two C=Os.
  const best = Array.from({ length: n }, () => [-1, 0, -1, 0])
  for (let i = 0; i < n; i++) {
    if (b.kind[i] !== KIND.protein || ca[i] < 0 || b.o[i] < 0) continue
    const gx = Math.floor(s.x[ca[i]] / cell)
    const gy = Math.floor(s.y[ca[i]] / cell)
    const gz = Math.floor(s.z[ca[i]] / cell)
    for (let a = -1; a <= 1; a++)
      for (let c = -1; c <= 1; c++)
        for (let e = -1; e <= 1; e++) {
          for (const j of grid.get(`${gx + a},${gy + c},${gz + e}`) ?? []) {
            if (Math.abs(i - j) < 2 && b.chain[i] === b.chain[j]) continue
            const dx = s.x[ca[i]] - s.x[ca[j]]
            const dy = s.y[ca[i]] - s.y[ca[j]]
            const dz = s.z[ca[i]] - s.z[ca[j]]
            if (dx * dx + dy * dy + dz * dz > 81) continue
            const e = hbondEnergy(s, b, i, j)
            if (e >= -0.5) continue
            const q = best[j]
            if (q[0] < 0 || e < q[1]) {
              q[2] = q[0]
              q[3] = q[1]
              q[0] = i
              q[1] = e
            } else if (q[2] < 0 || e < q[3]) {
              q[2] = i
              q[3] = e
            }
          }
        }
  }
  // hb[i] holds every j whose N-H bonds to the C=O of i.
  const hb: number[][] = Array.from({ length: n }, () => [])
  let bonds = 0
  for (let j = 0; j < n; j++)
    for (const i of [best[j][0], best[j][2]])
      if (i >= 0) {
        hb[i].push(j)
        bonds++
      }
  if (!bonds) return
  const has = (i: number, j: number) => i >= 0 && j >= 0 && i < n && j < n && hb[i].includes(j)
  // Joined: residues i..j belong to one unbroken piece.
  const joined = (i: number, j: number) => {
    if (i < 0 || j >= n) return false
    for (let k = i + 1; k <= j; k++) if (b.brk[k]) return false
    return true
  }
  // α helices: two consecutive 4-turns at i - 1 and i make i..i + 3 helical.
  const turn = (i: number) => joined(i, i + 4) && has(i, i + 4)
  for (let i = 1; i + 4 < n; i++) if (turn(i - 1) && turn(i)) for (let k = i; k <= i + 3; k++) b.ss[k] = SS.helix
  // β bridges, then strands where bridged residues sit next to each other.
  const bridged = new Uint8Array(n)
  for (let i = 1; i + 1 < n; i++) {
    if (!joined(i - 1, i + 1) || b.kind[i] !== KIND.protein) continue
    for (const j0 of candidates(i)) {
      const j = j0
      if (j < 1 || j + 1 >= n || !joined(j - 1, j + 1)) continue
      if (b.chain[i] === b.chain[j] && Math.abs(i - j) < 3) continue
      const parallel = (has(i - 1, j) && has(j, i + 1)) || (has(j - 1, i) && has(i, j + 1))
      const anti = (has(i, j) && has(j, i)) || (has(i - 1, j + 1) && has(j - 1, i + 1))
      if (parallel || anti) {
        bridged[i] = 1
        bridged[j] = 1
      }
    }
  }
  function candidates(i: number): number[] {
    const out: number[] = []
    if (ca[i] < 0) return out
    const gx = Math.floor(s.x[ca[i]] / cell)
    const gy = Math.floor(s.y[ca[i]] / cell)
    const gz = Math.floor(s.z[ca[i]] / cell)
    for (let a = -1; a <= 1; a++)
      for (let c = -1; c <= 1; c++)
        for (let e = -1; e <= 1; e++)
          for (const j of grid.get(`${gx + a},${gy + c},${gz + e}`) ?? []) {
            const dx = s.x[ca[i]] - s.x[ca[j]]
            const dy = s.y[ca[i]] - s.y[ca[j]]
            const dz = s.z[ca[i]] - s.z[ca[j]]
            if (dx * dx + dy * dy + dz * dz < 49) out.push(j)
          }
    return out
  }
  for (let i = 0; i < n; i++) {
    if (!bridged[i] || b.ss[i] === SS.helix) continue
    const ladder = (i > 0 && !b.brk[i] && bridged[i - 1]) || (i + 1 < n && !b.brk[i + 1] && bridged[i + 1])
    if (ladder) b.ss[i] = SS.strand
  }
  // One-residue bulges inside a strand stay in it.
  for (let i = 1; i + 1 < n; i++) {
    if (b.ss[i] === SS.coil && b.ss[i - 1] === SS.strand && b.ss[i + 1] === SS.strand && joined(i - 1, i + 1)) b.ss[i] = SS.strand
  }
  // π helices (DSSP's I, two consecutive i → i + 5 turns), drawn as helices as Mol* and ChimeraX do: most are a
  // bulge of one turn inside an α helix, which would otherwise be cut in two. Strands keep their residues.
  const turn5 = (i: number) => joined(i, i + 5) && has(i, i + 5)
  for (let i = 1; i + 5 < n; i++) if (turn5(i - 1) && turn5(i)) for (let k = i; k <= i + 4; k++) if (b.ss[k] !== SS.strand) b.ss[k] = SS.helix
  // 3₁₀ helices (DSSP's G, two consecutive i → i + 3 turns) where nothing else is: drawn as helices, as cartoons do.
  const turn3 = (i: number) => joined(i, i + 3) && has(i, i + 3)
  const g = new Uint8Array(n)
  for (let i = 1; i + 3 < n; i++) {
    if (!turn3(i - 1) || !turn3(i)) continue
    let free = true
    for (let k = i; k <= i + 2; k++) if (b.ss[k] !== SS.coil) free = false
    if (free) for (let k = i; k <= i + 2; k++) g[k] = 1
  }
  for (let i = 0; i < n; i++) if (g[i]) b.ss[i] = SS.helix
}
