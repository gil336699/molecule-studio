// Nucleic acids, lipids and membranes: modified nucleotides, lipid and detergent codes, the names simulation
// programs write, OPM's membrane boundaries, bilayers found from their lipids, and coarse-grained models.
import { describe, expect, it } from 'vitest'
import { buildDrawList, DEFAULT_APPEARANCE } from './appearance'
import { viewRotation } from './axes'
import { membraneAxes, membraneFromHeads } from './membrane'
import { parseMmcif } from './mmcif'
import { parsePdb } from './pdb'
import { BEAD_RADIUS, KIND } from './structure'
import { countSpheres, describeMolecule, legendRows, shortName } from '../app/model'

/** One fixed-column PDB atom line. `name` up to 4 characters, `res` up to 4 (columns 18-21). */
function line(rec: 'ATOM' | 'HETATM', serial: number, name: string, res: string, chain: string, seq: number, xyz: number[], element = '', segid = '') {
  const nm = name.length < 4 ? ' ' + name.padEnd(3) : name
  const [x, y, z] = xyz.map((v) => v.toFixed(3).padStart(8))
  return `${rec.padEnd(6)}${String(serial).padStart(5)} ${nm} ${res.padEnd(4)}${chain}${String(seq).padStart(4)}    ${x}${y}${z}  1.00  0.00      ${segid.padEnd(4)}${element.padStart(2)}`
}

/** An alanine with its backbone, so a file has a protein. */
const alanine = (chain = 'A', at = 0) => [
  line('ATOM', 1, 'N', 'ALA', chain, 1, [at, 0, 0], 'N'),
  line('ATOM', 2, 'CA', 'ALA', chain, 1, [at + 1.5, 0, 0], 'C'),
  line('ATOM', 3, 'C', 'ALA', chain, 1, [at + 2.5, 1, 0], 'C'),
]

const kindOfResidue = (s: ReturnType<typeof parsePdb>, res: string) => {
  const r = s.resNames.indexOf(res)
  const kinds = new Set<number>()
  for (let i = 0; i < s.atomCount; i++) if (s.resName[i] === r) kinds.add(s.kind[i])
  return [...kinds]
}

describe('lipids and detergents', () => {
  it('sorts them by their dictionary codes, apart from the drug they were crystallised with', () => {
    const s = parsePdb(
      [
        ...alanine(),
        line('HETATM', 4, 'C1', 'CLR', 'A', 401, [10, 0, 0], 'C'),
        line('HETATM', 5, 'O3', 'CLR', 'A', 401, [11, 0, 0], 'O'),
        line('HETATM', 6, 'C1', 'BNG', 'A', 402, [20, 0, 0], 'C'),
        line('HETATM', 7, 'C1', 'CAU', 'A', 403, [30, 0, 0], 'C'),
      ].join('\n'),
    )
    expect(kindOfResidue(s, 'CLR')).toEqual([KIND.lipid])
    expect(kindOfResidue(s, 'BNG')).toEqual([KIND.lipid])
    expect(kindOfResidue(s, 'CAU')).toEqual([KIND.ligand])
    const info = describeMolecule(s)
    expect(info.lipids).toEqual(['BNG', 'CLR'])
    expect(info.ligands).toEqual(['CAU'])
    const names = legendRows(s, info, DEFAULT_APPEARANCE).map((r) => r.name)
    expect(names).toContain('Lipids and detergents BNG, CLR')
    expect(names).toContain('Ligand CAU')
  })

  it('can be hidden, in the picture and in the count', () => {
    const s = parsePdb([...alanine(), line('HETATM', 4, 'C1', 'CLR', 'A', 401, [10, 0, 0], 'C'), line('HETATM', 5, 'O3', 'CLR', 'A', 401, [11, 0, 0], 'O')].join('\n'))
    const info = describeMolecule(s)
    const off = { ...DEFAULT_APPEARANCE, showLipids: false }
    expect(buildDrawList(s, DEFAULT_APPEARANCE).count).toBe(5)
    expect(buildDrawList(s, off).count).toBe(3)
    expect(countSpheres(s, info, off)).toBe(3)
    expect(legendRows(s, info, off).some((r) => /Lipid/.test(r.name))).toBe(false)
  })

  it('can have white tails under coloured heads', () => {
    const s = parsePdb([...alanine(), line('HETATM', 4, 'C1', 'CLR', 'A', 401, [10, 0, 0], 'C'), line('HETATM', 5, 'O3', 'CLR', 'A', 401, [11, 0, 0], 'O')].join('\n'))
    const c = buildDrawList(s, { ...DEFAULT_APPEARANCE, lipidHue: 0, lipidSaturation: 0.6, lipidCarbon: 0.1 }).color
    // Carbon (sphere 3) nearly white, oxygen (sphere 4) red.
    expect([c[12], c[13], c[14]]).toEqual([255, 240, 240])
    expect([c[16], c[17], c[18]]).toEqual([255, 102, 102])
  })
})

describe('names simulation programs write', () => {
  it('count only on ATOM records: CLA is chloride there and chlorophyll a as HETATM', () => {
    const s = parsePdb(
      [
        ...alanine(),
        line('ATOM', 4, 'CLA', 'CLA', ' ', 1, [10, 0, 0]),
        line('ATOM', 5, 'SOD', 'SOD', ' ', 2, [12, 0, 0]),
        line('HETATM', 6, 'MG', 'CLA', 'A', 501, [20, 0, 0], 'MG'),
        line('HETATM', 7, 'C1', 'CLA', 'A', 501, [21, 0, 0], 'C'),
      ].join('\n'),
    )
    // Chain ' ' holds the simulation ions, chain A the chlorophyll.
    const ion = [3, 4].map((i) => s.kind[i])
    expect(ion).toEqual([KIND.ion, KIND.ion])
    // Their element columns are blank, and SOD would read as sulfur.
    expect([3, 4].map((i) => s.elements[s.element[i]])).toEqual(['Cl', 'Na'])
    expect([5, 6].map((i) => s.kind[i])).toEqual([KIND.ligand, KIND.ligand])
    // The simulation's ions are its salt, hidden with its water when the file opens; the chlorophyll's magnesium is not.
    expect(s.solventIons).toBe(2)
  })

  it('give way to an amino acid’s backbone or a nucleotide’s sugar, whose dictionary codes they share', () => {
    const s = parsePdb(
      [
        ...alanine(),
        // Dehydroalanine in a peptide (DHA is a Lipid21 tail too), and thymidine 3'-phosphate (T3P is also a water).
        line('ATOM', 4, 'N', 'DHA', 'A', 2, [3.5, 1.5, 0], 'N'),
        line('ATOM', 5, 'CA', 'DHA', 'A', 2, [4.8, 1.8, 0], 'C'),
        line('ATOM', 6, 'C', 'DHA', 'A', 2, [5.5, 3.1, 0], 'C'),
        line('ATOM', 7, "C1'", 'T3P', 'B', 1, [20, 0, 0], 'C'),
        line('ATOM', 8, 'N1', 'T3P', 'B', 1, [21.4, 0, 0], 'N'),
        // A Lipid21 lauroyl tail, written LAL.
        line('ATOM', 9, 'C12', 'LAL', ' ', 5, [30, 0, 0], 'C'),
      ].join('\n'),
    )
    expect(kindOfResidue(s, 'DHA')).toEqual([KIND.protein])
    expect(kindOfResidue(s, 'T3P')).toEqual([KIND.nucleic])
    expect(kindOfResidue(s, 'LAL')).toEqual([KIND.lipid])
  })

  it('include the dictionary’s POPC, DOPS and alkanes, and CHARMM’s barium', () => {
    const s = parsePdb(
      [
        ...alanine(),
        line('HETATM', 4, 'P', 'LBN', 'A', 401, [10, 0, 0], 'P'),
        line('HETATM', 5, 'P', '17F', 'A', 402, [20, 0, 0], 'P'),
        line('HETATM', 6, 'C1', 'TRD', 'A', 403, [30, 0, 0], 'C'),
        line('ATOM', 7, 'BAR', 'BAR', ' ', 1, [40, 0, 0]),
      ].join('\n'),
    )
    for (const r of ['LBN', '17F', 'TRD']) expect(kindOfResidue(s, r)).toEqual([KIND.lipid])
    expect(kindOfResidue(s, 'BAR')).toEqual([KIND.ion])
    expect(s.elements[s.element[6]]).toBe('Ba')
  })

  it('read Martini water W as water, but tungsten W as an ion', () => {
    const s = parsePdb([...alanine(), line('ATOM', 4, 'W', 'W', ' ', 7, [10, 0, 0]), line('HETATM', 5, 'W', 'W', 'A', 601, [20, 0, 0], 'W')].join('\n'))
    expect(s.kind[3]).toBe(KIND.water)
    expect(s.kind[4]).toBe(KIND.ion)
  })

  it('read 4-letter residue names whole and lipids cut to 3 letters', () => {
    const s = parsePdb(
      [
        ...alanine(),
        line('ATOM', 4, 'P', 'POPC', ' ', 2, [10, 0, 0]),
        line('ATOM', 5, 'C1', 'DPP', ' ', 3, [20, 0, 0]),
        line('ATOM', 6, 'P8', 'DPP', ' ', 3, [21, 0, 0]),
      ].join('\n'),
    )
    expect(s.resNames).toContain('POPC')
    expect(kindOfResidue(s, 'POPC')).toEqual([KIND.lipid])
    expect(kindOfResidue(s, 'DPP')).toEqual([KIND.lipid])
  })

  it('name a chain with no id for what it holds, or by its segment id', () => {
    const bare = parsePdb(alanine(' ').join('\n'))
    expect(describeMolecule(bare).entities[0].name).toBe('Protein')
    const charmm = parsePdb([line('ATOM', 1, 'N', 'ALA', ' ', 1, [0, 0, 0], '', 'PROA'), line('ATOM', 2, 'CA', 'ALA', ' ', 1, [1.5, 0, 0], '', 'PROA')].join('\n'))
    expect(charmm.chains.map((c) => c.id)).toEqual(['PROA'])
  })
})

/** A small mmCIF of one RNA chain: a guanosine, then N2-methylguanosine (2MG) as HETATM in the polymer entity. */
function rnaCif(names: string[]) {
  return `data_TEST
_entry.id TEST
loop_
_entity.id
_entity.type
_entity.pdbx_description
${names.map((n, i) => `${i + 1} polymer "${n}"`).join('\n')}
loop_
_atom_site.group_PDB
_atom_site.id
_atom_site.type_symbol
_atom_site.label_atom_id
_atom_site.label_comp_id
_atom_site.label_asym_id
_atom_site.label_entity_id
_atom_site.auth_seq_id
_atom_site.auth_asym_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.pdbx_PDB_model_num
${names
  .map((_, e) => {
    const c = String.fromCharCode(73 + e)
    return [
      `ATOM 1 P P G ${c} ${e + 1} 1 ${c} 0 ${e * 20} 0 1`,
      `ATOM 2 C "C1'" G ${c} ${e + 1} 1 ${c} 1 ${e * 20} 0 1`,
      `HETATM 3 C "C1'" 2MG ${c} ${e + 1} 2 ${c} 9 ${e * 20} 0 1`,
      `HETATM 4 N N2 2MG ${c} ${e + 1} 2 ${c} 10 ${e * 20} 0 1`,
    ].join('\n')
  })
  .join('\n')}
`
}

describe('nucleic acids', () => {
  it('judges a modified nucleotide by its sugar, not its name', () => {
    const s = parseMmcif(rnaCif(['TRANSFER RNA (PHE)']))
    expect([...s.kind]).toEqual([KIND.nucleic, KIND.nucleic, KIND.nucleic, KIND.nucleic])
  })

  it('judges one listed by MODRES the same way in a PDB file', () => {
    const s = parsePdb(
      [
        'MODRES 1EHZ PSU A   39    U  PSEUDOURIDINE-5\'-MONOPHOSPHATE',
        line('ATOM', 1, 'P', 'G', 'A', 38, [0, 0, 0], 'P'),
        line('HETATM', 2, "C1'", 'PSU', 'A', 39, [9, 0, 0], 'C'),
      ].join('\n'),
    )
    expect(s.kind[1]).toBe(KIND.nucleic)
  })

  it('names strands written as sequences DNA or RNA, and tells two apart by their chains', () => {
    expect(shortName("DNA (5'-D(*CP*GP*CP*GP*AP*AP*TP*TP*CP*GP*CP*G)-3')")).toBe('DNA')
    expect(shortName("DNA (5'(ATCAATATCCACCTGCAGATACTACC)3')")).toBe('DNA')
    expect(shortName("5'-R(*GP*CP*UP*AP*G)-3'")).toBe('RNA')
    expect(shortName('DNA polymerase I')).toBe('DNA polymerase I')
    expect(shortName('RNA (76-MER)')).toBe('RNA (76-MER)')
    const s = parseMmcif(rnaCif(["DNA (5'(ATCAATATCC)3')", "DNA (5'(GGATATTGAT)3')"]))
    expect(describeMolecule(s).entities.map((e) => e.name)).toEqual(['DNA, chain I', 'DNA, chain J'])
  })
})

describe('membranes', () => {
  it('come from OPM’s dummy atoms, which are not drawn', () => {
    const dummies: string[] = []
    let n = 10
    for (let x = -20; x <= 20; x += 10)
      for (let y = -20; y <= 20; y += 10) {
        dummies.push(line('HETATM', n++, 'N', 'DUM', ' ', n, [x, y, -15.2]))
        dummies.push(line('HETATM', n++, 'O', 'DUM', ' ', n, [x, y, 15.2]))
      }
    const s = parsePdb(['HEADER    ION TRANSPORT                           28-JUL-99   XXXX', ...alanine(), ...dummies].join('\n'), 'opm-file')
    expect(s.id).toBe('opm-file')
    expect(s.atomCount).toBe(3)
    expect(s.resNames).not.toContain('DUM')
    const m = s.membrane!
    expect(m.planes).toBe('core')
    expect(m.sided).toBe(true)
    // N is the inner side, O the outer: the normal points out.
    expect(m.normal).toEqual([0, 0, 1])
    expect(m.halfThickness).toBeCloseTo(15.2)
    expect(s.notes.join(' ')).toMatch(/30\.4 Å thick/)
  })

  /** Heads of a bilayer whose normal is `normal`: two jittered sheets 2 x `half` apart. */
  function bilayer(normal: number[], half: number, count = 200) {
    const seedAxis = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]
    const cross = (p: number[], q: number[]) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
    const u = cross(normal, seedAxis)
    const uu = u.map((v) => v / Math.hypot(...u))
    const vv = cross(normal, uu)
    const heads: [number, number, number][] = []
    let seed = 1
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? half : -half
      const s = 40 * rand()
      const t = 40 * rand()
      const h = side + 1.5 * rand()
      heads.push([0, 1, 2].map((k) => 5 + s * uu[k] + t * vv[k] + h * normal[k]) as [number, number, number])
    }
    return heads
  }

  it('are found from a bilayer’s lipid phosphates, at any tilt', () => {
    const n = [0, 0.6, 0.8]
    const m = membraneFromHeads(bilayer(n, 19))!
    expect(m.planes).toBe('phosphate')
    expect(m.sided).toBe(false)
    for (let k = 0; k < 3; k++) expect(m.normal[k]).toBeCloseTo(n[k], 2)
    expect(m.halfThickness).toBeCloseTo(19, 0)
  })

  it('are found in a patch narrower than the bilayer is thick, from the way the lipids point', () => {
    // Half a bilayer cut away in front of a protein: 120 Å across, 25 Å deep, 38 Å thick.
    let seed = 3
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
    const heads: [number, number, number][] = []
    const middles: [number, number, number][] = []
    for (let i = 0; i < 120; i++) {
      const side = i % 2 ? 19 : -19
      const p: [number, number, number] = [60 * rand(), 12.5 * rand(), side + rand()]
      heads.push(p)
      middles.push([p[0] + 2 * rand(), p[1] + 2 * rand(), p[2] - Math.sign(side) * 10])
    }
    const m = membraneFromHeads(heads, middles)!
    expect(m.normal[2]).toBeCloseTo(1, 2)
    expect(m.halfThickness).toBeCloseTo(19, 0)
  })

  it('are not found in a few bound lipids or a ball of them', () => {
    expect(membraneFromHeads(bilayer([0, 0, 1], 19, 12))).toBeNull()
    let seed = 7
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
    const ball: [number, number, number][] = Array.from({ length: 200 }, () => [30 * rand(), 30 * rand(), 30 * rand()])
    expect(membraneFromHeads(ball)).toBeNull()
  })

  it('are not found in lipids that fill two thick slabs rather than two sheets', () => {
    let seed = 11
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
    const slabs: [number, number, number][] = Array.from({ length: 200 }, (_, i) => [40 * rand(), 40 * rand(), (i % 2 ? 1 : -1) * (16 + 14 * rand())])
    expect(membraneFromHeads(slabs)).toBeNull()
  })

  it('turn the views so the membrane is level and its outer side up', () => {
    const m = { normal: [0, 0.6, 0.8] as [number, number, number], center: [0, 0, 0] as [number, number, number], halfThickness: 15, planes: 'core' as const, sided: true }
    // Points spread most along x, which lies in the membrane.
    const pts = new Float32Array([-30, 0, 0, 30, 0, 0, 0, 8, -6, 0, -8, 6])
    const axes = membraneAxes(m, pts, 4)
    expect(axes[1]).toEqual(m.normal)
    expect(Math.abs(axes[0][0])).toBeCloseTo(1)
    // Front maps the normal to the screen's up (y): rotate it by the view's quaternion.
    const [x, y, z, w] = viewRotation(axes, 'front')
    const v = m.normal
    const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]
    const r = [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])]
    expect(r[0]).toBeCloseTo(0)
    expect(r[1]).toBeCloseTo(1)
    expect(r[2]).toBeCloseTo(0)
  })

  it('let the protein, not the bilayer round it, set which way is across', () => {
    const m = { normal: [0, 0, 1] as [number, number, number], center: [0, 0, 0] as [number, number, number], halfThickness: 19, planes: 'phosphate' as const, sided: false }
    // A protein long along y (points 0-1) in a bilayer patch long along x (points 2-3).
    const pts = new Float32Array([0, -20, 0, 0, 20, 0, -60, 0, 0, 60, 0, 0])
    expect(Math.abs(membraneAxes(m, pts, 4)[0][0])).toBeCloseTo(1)
    expect(Math.abs(membraneAxes(m, pts, 4, (i) => i < 2)[0][1])).toBeCloseTo(1)
  })

  it('are found when a simulation file is read', () => {
    const lines = [...alanine()]
    bilayer([0, 0, 1], 19, 60).forEach((p, i) => lines.push(line('ATOM', 10 + i, 'P8', 'DPP', ' ', 100 + i, p)))
    const s = parsePdb(lines.join('\n'))
    expect(s.membrane?.halfThickness).toBeCloseTo(19, 0)
    expect(s.notes.join(' ')).toMatch(/bilayer, 38\.\d Å between its phosphate sheets/)
  })
})

describe('coarse-grained models', () => {
  it('are known by amino acids without alpha carbons, and drawn as beads', () => {
    const s = parsePdb(
      [
        line('ATOM', 1, 'BB', 'PHE', 'A', 7, [0, 0, 0]),
        line('ATOM', 2, 'SC1', 'PHE', 'A', 7, [3, 0, 0]),
        line('ATOM', 3, 'NC3', 'DPPC', ' ', 8, [10, 0, 0]),
        line('ATOM', 4, 'PO4', 'DPPC', ' ', 8, [10, 0, 4]),
      ].join('\n'),
    )
    expect(s.coarse).toBe(true)
    for (const r of buildDrawList(s, DEFAULT_APPEARANCE).radius) expect(r).toBeCloseTo(BEAD_RADIUS, 5)
    expect(parsePdb(alanine().join('\n')).coarse).toBe(false)
  })
})
