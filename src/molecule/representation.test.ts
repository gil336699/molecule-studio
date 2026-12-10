import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { buildDrawList, DEFAULT_APPEARANCE } from './appearance'
import type { Mesh } from './mesh'
import { parseStructure } from './mmcif'
import { parsePdb } from './pdb'
import { bondsOf, buildRepresentation, moveSurface, type RepKind } from './representation'
import { backboneOf } from './secondary'
import { KIND } from './structure'
import { buildSurface } from './surface'
import { calloutAnchors } from '../lib/callouts'
import { drawnBox } from '../lib/marks'

const crambin = parsePdb(readFileSync('test-fixtures/1CRN.pdb', 'utf8'), '1CRN')
const crambinList = buildDrawList(crambin, DEFAULT_APPEARANCE)
const virus = parseStructure(gunzipSync(readFileSync('test-fixtures/1A34.cif.gz')).toString(), '1A34.cif')

/**
 * Edges on a hole: used by one triangle (or three). Naive surface nets join two sheets that pass through one cell
 * at a vertex, so a few edges are used four times; the surface is still closed.
 */
function openEdges(m: Mesh) {
  const edges = new Map<string, number>()
  for (let t = 0; t < m.index.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = m.index[t + e]
      const b = m.index[t + ((e + 1) % 3)]
      const k = a < b ? `${a},${b}` : `${b},${a}`
      edges.set(k, (edges.get(k) ?? 0) + 1)
    }
  let open = 0
  for (const n of edges.values()) if (n % 2) open++
  return { open, edges: edges.size }
}

const ball = (r: number) => ({ position: Float32Array.from([0, 0, 0]), radius: Float32Array.from([r]), group: Uint32Array.from([0]), count: 1 })

describe('surfaces', () => {
  it('wraps one atom in a closed molecular surface at its own radius', () => {
    const { mesh, spacing } = buildSurface(ball(1.8), { kind: 'molecular', spacing: 0.3 })
    expect(openEdges(mesh).open).toBe(0)
    for (let v = 0; v < mesh.position.length / 3; v++) {
      const d = Math.hypot(mesh.position[v * 3], mesh.position[v * 3 + 1], mesh.position[v * 3 + 2])
      expect(Math.abs(d - 1.8)).toBeLessThan(spacing)
    }
    // Normals point out.
    expect(mesh.normal[0] * mesh.position[0] + mesh.normal[1] * mesh.position[1] + mesh.normal[2] * mesh.position[2]).toBeGreaterThan(0)
  })

  it('bridges the gap between two atoms that the probe can’t pass, and keeps each side its own atom', () => {
    const two = { position: Float32Array.from([-1.9, 0, 0, 1.9, 0, 0]), radius: Float32Array.from([1.7, 1.7]), group: Uint32Array.from([4, 9]), count: 2 }
    const { mesh } = buildSurface(two, { kind: 'molecular', spacing: 0.25 })
    expect(openEdges(mesh).open).toBe(0)
    // A 1.4 Å probe can't reach the middle, so the waist is filled: some vertex near x = 0 sits well off the axis.
    let waist = 0
    for (let v = 0; v < mesh.position.length / 3; v++) {
      if (Math.abs(mesh.position[v * 3]) < 0.2) waist = Math.max(waist, Math.hypot(mesh.position[v * 3 + 1], mesh.position[v * 3 + 2]))
      const side = mesh.position[v * 3] < 0 ? 5 : 10
      if (Math.abs(mesh.position[v * 3]) > 0.5) expect(mesh.group[v]).toBe(side)
    }
    expect(waist).toBeGreaterThan(0.6)
  })

  it('makes crambin’s surfaces closed, with every vertex one of its atoms', () => {
    for (const kind of ['molecular', 'gaussian'] as RepKind[]) {
      const g = buildRepresentation(crambin, crambinList, kind)
      expect(g.mesh).not.toBeNull()
      expect(openEdges(g.mesh!).open).toBe(0)
      for (const v of g.mesh!.group) expect(v >= 1 && v <= crambinList.count).toBe(true)
    }
  })
})

describe('surfaces of an assembly', () => {
  // 1A34's 60 copies of its chains: each chain's surface is built once and moved onto every copy.
  const asm = buildDrawList(virus, { ...DEFAULT_APPEARANCE, assembly: '1' })
  const g = buildRepresentation(virus, asm, 'molecular')
  const m = g.mesh!
  // Vertices per subunit, from the sphere each names.
  const perSubunit = new Map<number, number>()
  for (let v = 0; v < m.group.length; v++) {
    const sub = asm.subunit[m.group[v] - 1]
    perSubunit.set(sub, (perSubunit.get(sub) ?? 0) + 1)
  }

  it('gives every copy of a chain the same surface, moved into place', () => {
    const byChain = new Map<number, Set<number>>()
    for (const [sub, n] of perSubunit) {
      const chain = asm.subunits[sub - 1][0]
      if (!byChain.has(chain)) byChain.set(chain, new Set())
      byChain.get(chain)!.add(n)
    }
    expect(byChain.size).toBeGreaterThan(0)
    // One vertex count per chain: built anew, each copy's grid would fall differently and give its own.
    for (const counts of byChain.values()) expect(counts.size).toBe(1)
    expect(perSubunit.size).toBe(asm.subunits.filter(([ci]) => byChain.has(ci)).length)
  })

  it('keeps the moved surfaces closed, facing out, and on their own copy’s atoms', () => {
    // The protein's 60 copies, coloured by atom, so each vertex names its nearest atom (by residue, its alpha carbon).
    const protein = buildDrawList(virus, { ...DEFAULT_APPEARANCE, assembly: '1', hiddenChains: ['B', 'C'] })
    const byAtom = buildRepresentation(virus, protein, 'molecular', undefined, { surfaceColor: 'atom' })
    const ma = byAtom.mesh!
    // The built copy and a moved one are each closed.
    const subs = [...new Set([...ma.group].map((gv) => protein.subunit[gv - 1]))]
    for (const sub of [subs[0], subs[17]]) {
      const keep = (v: number) => protein.subunit[ma.group[v] - 1] === sub
      const index: number[] = []
      for (let t = 0; t < ma.index.length; t += 3) if (keep(ma.index[t]) && keep(ma.index[t + 1]) && keep(ma.index[t + 2])) index.push(ma.index[t], ma.index[t + 1], ma.index[t + 2])
      expect(index.length).toBeGreaterThan(1000)
      expect(openEdges({ ...ma, index: Uint32Array.from(index) }).open).toBe(0)
    }
    let far = 0
    let inward = 0
    for (let v = 0; v < ma.group.length; v++) {
      const j = ma.group[v] - 1
      const d = [0, 1, 2].map((k) => ma.position[v * 3 + k] - protein.position[j * 3 + k])
      far = Math.max(far, Math.hypot(d[0], d[1], d[2]) - protein.radius[j])
      if (d[0] * ma.normal[v * 3] + d[1] * ma.normal[v * 3 + 1] + d[2] * ma.normal[v * 3 + 2] < 0) inward++
    }
    // A vertex sits on its atom's sphere, or on the probe's re-entrant surface between atoms (under 1.4 Å out).
    expect(far).toBeLessThan(1.4 + byAtom.stats.spacing!)
    expect(inward / ma.group.length).toBeLessThan(0.02)
  })

  it('builds a copy on its own when its atoms don’t fit a rigid move', () => {
    const base = { mesh: m, js: [...Array(asm.count).keys()].filter((j) => asm.copy[j] === 0 && virus.chain[asm.atom[j]] === 0), copy: 0 }
    const moved = { ...asm, position: asm.position.slice() }
    // Compared as booleans: a failing match would print the whole mesh.
    expect(moveSurface(moved, base, 1) !== null, 'copy 1 fits a rigid move').toBe(true)
    // Copy 1's first atom 0.5 Å away from where the move puts it.
    moved.position[(base.js[0] + 1) * 3] += 0.5
    expect(moveSurface(moved, base, 1) === null, 'copy 1, one atom 0.5 Å off, is built on its own').toBe(true)
  })

  it('turns a mirrored copy’s triangles the right way out', () => {
    const base = { mesh: m, js: [...Array(asm.count).keys()].filter((j) => asm.copy[j] === 0 && virus.chain[asm.atom[j]] === 0), copy: 0 }
    // Copy 1 as the mirror image of copy 0 (x to −x): no real assembly does this, but the move must still face out.
    const mirrored = { ...asm, position: asm.position.slice() }
    for (const j of base.js) for (let d = 0; d < 3; d++) mirrored.position[(j + 1) * 3 + d] = asm.position[j * 3 + d] * (d === 0 ? -1 : 1)
    const out = moveSurface(mirrored, base, 1)
    expect(out !== null, 'the mirror fits').toBe(true)
    // Share of triangles whose winding agrees with their vertices' normals, every 97th triangle.
    const agree = (mm: typeof m) => {
      let yes = 0
      let n = 0
      for (let t = 0; t < mm.index.length; t += 3 * 97) {
        const [a, b, c] = [mm.index[t], mm.index[t + 1], mm.index[t + 2]]
        const e = [0, 1, 2].map((k) => mm.position[b * 3 + k] - mm.position[a * 3 + k])
        const f = [0, 1, 2].map((k) => mm.position[c * 3 + k] - mm.position[a * 3 + k])
        const g = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]
        const nv = [0, 1, 2].map((k) => mm.normal[a * 3 + k] + mm.normal[b * 3 + k] + mm.normal[c * 3 + k])
        if (g[0] * nv[0] + g[1] * nv[1] + g[2] * nv[2] > 0) yes++
        n++
      }
      return yes / n
    }
    expect(agree(m)).toBeGreaterThan(0.95)
    expect(agree(out!)).toBeGreaterThan(0.95)
  })
})

describe('representations', () => {
  it('finds crambin’s bonds: every peptide bond and its three disulfides, and nothing too long', () => {
    const pairs = bondsOf(crambin, crambinList)
    const name = (j: number) => crambin.atomNames[crambin.atomName[crambinList.atom[j]]]
    const seq = (j: number) => crambin.resSeq[crambinList.atom[j]]
    let peptide = 0
    const ss: string[] = []
    for (let n = 0; n < pairs.length; n += 2) {
      const a = pairs[n]
      const c = pairs[n + 1]
      const d = Math.hypot(...[0, 1, 2].map((k) => crambinList.position[a * 3 + k] - crambinList.position[c * 3 + k]))
      expect(d).toBeLessThan(2.3)
      const names = [name(a), name(c)].sort().join('-')
      if (names === 'C-N' && Math.abs(seq(a) - seq(c)) === 1) peptide++
      if (names === 'SG-SG') ss.push([seq(a), seq(c)].sort((x, y) => x - y).join('-'))
    }
    expect(peptide).toBe(45)
    expect(ss.sort()).toEqual(['16-26', '3-40', '4-32'])
    // A protein's heavy atoms have a little more bonds than atoms (rings and disulfides close loops).
    expect(pairs.length / 2).toBeGreaterThan(crambinList.count)
    expect(pairs.length / 2).toBeLessThan(crambinList.count * 1.1)
  })

  it('bonds no ion or water, and nothing across assembly copies', () => {
    const list = buildDrawList(virus, { ...DEFAULT_APPEARANCE, assembly: '1', showWater: true })
    const pairs = bondsOf(virus, list)
    for (let n = 0; n < pairs.length; n += 2) {
      expect(list.copy[pairs[n]]).toBe(list.copy[pairs[n + 1]])
      for (const j of [pairs[n], pairs[n + 1]]) expect([KIND.ion, KIND.water]).not.toContain(virus.kind[list.atom[j]])
    }
    // A zinc 2.0 Å from crambin's first N, as at a zinc site, is held there, not bonded.
    const text = readFileSync('test-fixtures/1CRN.pdb', 'utf8')
    const n = text.split('\n').find((l) => l.startsWith('ATOM') && l.slice(12, 16).trim() === 'N')!
    const xyz = [30, 38, 46].map((c) => parseFloat(n.slice(c, c + 8)))
    const zn = 'HETATM  328 ZN    ZN A 101    ' + [xyz[0] + 2, xyz[1], xyz[2]].map((v) => v.toFixed(3).padStart(8)).join('') + '  1.00  0.00          ZN'
    const s = parsePdb(text.replace(/^END\s*$/m, zn + '\nEND'))
    const l = buildDrawList(s, DEFAULT_APPEARANCE)
    const z = l.atom.findIndex((a) => s.kind[a] === KIND.ion)
    expect(z).toBeGreaterThanOrEqual(0)
    expect(Array.from(bondsOf(s, l)).includes(z)).toBe(false)
  })

  it('draws ball and stick and sticks as thinner spheres on the same atoms', () => {
    const bs = buildRepresentation(crambin, crambinList, 'ballstick')
    const st = buildRepresentation(crambin, crambinList, 'sticks')
    expect(bs.spheres!.index.length).toBe(crambinList.count)
    expect(bs.spheres!.radius[0]).toBeCloseTo(crambinList.radius[0] * 0.27, 5)
    expect(st.spheres!.radius[0]).toBeCloseTo(0.27, 5)
    expect(bs.mesh!.index.length).toBeGreaterThan(0)
  })

  it('keeps ligands, ions and water as spheres beside a cartoon or surface, and of the polymer only round end caps', () => {
    const list = buildDrawList(virus, { ...DEFAULT_APPEARANCE, showWater: true })
    for (const kind of ['cartoon', 'tube', 'pipes', 'gaussian'] as RepKind[]) {
      const g = buildRepresentation(virus, list, kind)
      const kept = new Set(Array.from(g.spheres!.index, (j) => virus.kind[list.atom[j]]))
      expect(kept.has(KIND.water)).toBe(true)
      expect(kept.has(KIND.ligand)).toBe(true)
      // The only polymer spheres are a round ribbon's end caps, on its trace atom and no wider than the tube.
      g.spheres!.index.forEach((j, n) => {
        if (virus.kind[list.atom[j]] > KIND.nucleic) return
        expect(['CA', 'P', "C4'"]).toContain(virus.atomNames[virus.atomName[list.atom[j]]])
        expect(g.spheres!.radius[n]).toBeLessThanOrEqual(1.3)
      })
      for (const v of g.mesh!.group) expect(v >= 1 && v <= list.count).toBe(true)
    }
  })

  it('draws a cartoon of a protein and of RNA, whose bases are slabs', () => {
    const b = backboneOf(virus)
    const rna = Array.from(b.kind).filter((k) => k === KIND.nucleic).length
    expect(rna).toBeGreaterThan(0)
    expect(b.ring.filter((r) => r.length).length).toBeGreaterThan(0)
    const list = buildDrawList(virus, DEFAULT_APPEARANCE)
    const g = buildRepresentation(virus, list, 'cartoon', b)
    // Some triangles stand for nucleotides and some for amino acids.
    const kinds = new Set(Array.from(g.mesh!.group, (v) => virus.kind[list.atom[v - 1]]))
    expect(kinds.has(KIND.protein)).toBe(true)
    expect(kinds.has(KIND.nucleic)).toBe(true)
    expect(g.stats.secondary).toBe('file')
  })

  it('draws crambin’s helices as wide ribbons and its coil as a thin tube', () => {
    const g = buildRepresentation(crambin, crambinList, 'cartoon')
    const m = g.mesh!
    const ca = (seq: number) => crambinList.atom.findIndex((a) => crambin.resSeq[a] === seq && crambin.atomNames[crambin.atomName[a]] === 'CA')
    const p = (j: number) => [0, 1, 2].map((k) => crambinList.position[j * 3 + k])
    // Half the ribbon's width at a residue: the farthest its vertices lie from the chain's line through its CA.
    const halfWidth = (seq: number) => {
      const j = ca(seq)
      const [a, o, c] = [p(ca(seq - 1)), p(j), p(ca(seq + 1))]
      const t = [0, 1, 2].map((k) => c[k] - a[k])
      const l = Math.hypot(...t)
      let w = 0
      for (let v = 0; v < m.position.length / 3; v++) {
        if (m.group[v] !== j + 1) continue
        const d = [0, 1, 2].map((k) => m.position[v * 3 + k] - o[k])
        const along = (d[0] * t[0] + d[1] * t[1] + d[2] * t[2]) / l
        if (Math.abs(along) < 0.6) w = Math.max(w, Math.sqrt(Math.max(0, d[0] ** 2 + d[1] ** 2 + d[2] ** 2 - along ** 2)))
      }
      return w
    }
    expect(halfWidth(12)).toBeGreaterThan(1.3)
    expect(halfWidth(41)).toBeLessThan(0.8)
  })

  it('frames and dimensions what is drawn: a cartoon’s box is its ribbon’s, inside the atoms’ box', () => {
    const FRONT: [number, number, number, number] = [0, 0, 0, 1]
    const atoms = drawnBox(crambinList, FRONT)
    const g = buildRepresentation(crambin, crambinList, 'cartoon')
    const ribbon = drawnBox({ ...crambinList, rep: g }, FRONT)
    // The box of every ribbon vertex, worked out plainly.
    const m = g.mesh!.position
    let minX = Infinity
    let maxX = -Infinity
    for (let v = 0; v < m.length; v += 3) {
      minX = Math.min(minX, m[v])
      maxX = Math.max(maxX, m[v])
    }
    expect(ribbon.minX).toBeCloseTo(minX, 4)
    expect(ribbon.maxX).toBeCloseTo(maxX, 4)
    // Side chains reach past the ribbon.
    expect(atoms.maxX - atoms.minX - (ribbon.maxX - ribbon.minX)).toBeGreaterThan(2)
    // Spacefill keeps the atoms' box.
    expect(drawnBox({ ...crambinList, rep: buildRepresentation(crambin, crambinList, 'spacefill') }, FRONT)).toEqual(atoms)
  })

  it('points a callout under a cartoon at the residue’s ribbon, not at a side chain that isn’t drawn', () => {
    const FRONT: [number, number, number, number] = [0, 0, 0, 1]
    // Arg10's side chain is long.
    const h = { chain: 'A', resSeq: 10, insCode: '', label: '', hue: 2, callout: true }
    const g = buildRepresentation(crambin, crambinList, 'cartoon')
    const [a] = calloutAnchors(crambin, { ...crambinList, rep: g }, FRONT, [h])
    const ca = crambinList.atom.findIndex((x) => crambin.resSeq[x] === 10 && crambin.atomNames[crambin.atomName[x]] === 'CA')
    expect(a.x).toBeCloseTo(crambinList.position[ca * 3], 4)
    expect(a.y).toBeCloseTo(crambinList.position[ca * 3 + 1], 4)
    expect(a.r).toBeGreaterThan(1)
  })
})
