// The molecule the engine draws: flat typed arrays, one entry per atom, so a 500,000-atom file stays small
// and can move between the worker and the page without copying.
import { membraneFromHeads, type Membrane } from './membrane'

export const KIND = { protein: 0, nucleic: 1, ligand: 2, ion: 3, water: 4, lipid: 5 } as const
export type Kind = (typeof KIND)[keyof typeof KIND]
export const KIND_NAMES = ['Protein', 'Nucleic acid', 'Ligand', 'Ion', 'Water', 'Lipid'] as const

/**
 * A Martini bead's radius in Å: half its Lennard-Jones size, 0.47 nm for the regular beads that stand for about
 * four heavy atoms. Smaller ring beads (0.43 nm) are drawn the same.
 */
export const BEAD_RADIUS = 2.35

/** Whether an id is a PDB ID (1T64, or the extended pdb_00001t64), as opposed to a name taken from a file. */
export const isPdbId = (id: string) => /^[1-9][A-Z0-9]{3}$/i.test(id) || /^pdb_[0-9a-z]{8}$/i.test(id)

/** One chain as written in the file, with the molecule (entity) it belongs to. */
export interface Chain {
  id: string
  /** Index into Structure.entities. */
  entity: number
}

/** A molecule type, such as "HISTONE DEACETYLASE 8", shared by all its chains (COMPND MOL_ID in PDB files). */
export interface Entity {
  name: string
  kind: 'polymer' | 'other'
}

/**
 * A helix or strand as the file records it (PDB HELIX and SHEET, mmCIF struct_conf and struct_sheet_range), by the
 * author's chain id and residue numbers, ends included.
 */
export interface SecondaryRange {
  /** 1 helix, 2 strand (SS in secondary.ts). */
  kind: 1 | 2
  chain: string
  start: number
  startIns: string
  end: number
  endIns: string
}

/** One biological assembly: groups of chains, each copied by a list of 3 x 4 operator matrices (row major). */
export interface Assembly {
  id: string
  /** What the file calls it ("complete icosahedral assembly"), or its size when that is all it says ("tetrameric"). */
  name?: string
  groups: { chains: string[]; operators: number[][] }[]
}

export interface Structure {
  id: string
  title: string
  format: 'pdb' | 'mmcif'
  atomCount: number
  x: Float32Array
  y: Float32Array
  z: Float32Array
  /** Element symbol per atom, as an index into `elements`. */
  element: Uint8Array
  elements: string[]
  /** Atom name per atom ("CA", "NE2"), as an index into `atomNames`. */
  atomName: Uint16Array
  atomNames: string[]
  resName: Uint16Array
  resNames: string[]
  resSeq: Int32Array
  /** Insertion code per atom as a character code (the A of residue 100A), 0 for none. */
  insCode: Uint8Array
  /**
   * Residue per atom, counted through the file: a new one whenever the chain, number, insertion code or name
   * changes. Residues 100, 100A and 100B are three; lines between residues use this.
   */
  residue: Int32Array
  chain: Uint16Array
  chains: Chain[]
  entities: Entity[]
  kind: Uint8Array
  isHet: Uint8Array
  assemblies: Assembly[]
  modelCount: number
  /** Problems with the file, such as unreadable lines. */
  warnings: string[]
  /** Choices made while reading, such as which alternate positions were kept. */
  notes: string[]
  /** Ligand and ion names by residue code, as the file gives them: "TSN" → "TRICHOSTATIN A". */
  hetNames: Record<string, string>
  /** The membrane, when the file marks it (OPM) or its lipids form a bilayer. */
  membrane: Membrane | null
  /** The helices and strands the file records; empty when it has none, and then they are worked out. */
  secondary: SecondaryRange[]
  /**
   * A coarse-grained model (Martini): each bead stands for about four heavy atoms, and its "element" is only the
   * first letter of a bead name.
   */
  coarse: boolean
  /** Ions a simulation added to its water (named by its force field), which are hidden with the water. */
  solventIons: number
  /**
   * Set when the file says it is a crystal structure, with the temperature it was measured at if it gives one.
   * `partial`: its B-factors leave out the movement of whole molecules (TLS), and it couldn't be added back.
   */
  crystal: { kelvin: number | null; partial: boolean } | null
  /** B-factor per atom, Å²: how widely the crystal blurs it. Null unless this is a crystal structure whose atoms differ. */
  blur: Float32Array | null
}

/** The methods whose B-factors say how an atom is blurred. In a prediction that column holds a confidence instead. */
export const isCrystal = (method: string) => /\b(X-RAY DIFFRACTION|NEUTRON DIFFRACTION|POWDER DIFFRACTION|ELECTRON CRYSTALLOGRAPHY)\b/i.test(method)

/** A temperature in kelvin, from a file's text; null for none, or one no crystal was measured at. */
export function readKelvin(text: string | undefined): number | null {
  const t = parseFloat(text ?? '')
  return t > 1 && t < 400 ? t : null
}

/** A builder that grows typed arrays while a file is read. */
export class StructureBuilder {
  count = 0
  private cap = 4096
  x = new Float32Array(this.cap)
  y = new Float32Array(this.cap)
  z = new Float32Array(this.cap)
  element = new Uint8Array(this.cap)
  atomName = new Uint16Array(this.cap)
  resName = new Uint16Array(this.cap)
  resSeq = new Int32Array(this.cap)
  insCode = new Uint8Array(this.cap)
  chain = new Uint16Array(this.cap)
  isHet = new Uint8Array(this.cap)
  blur = new Float32Array(this.cap)
  /** 1 where the file says the atom's molecule is not a polymer (mmCIF entity types), so its name can't make it protein. */
  nonPolymer = new Uint8Array(this.cap)
  readonly elements = new Table()
  readonly atomNames = new Table()
  readonly resNames = new Table()
  readonly chainIds = new Table()

  add(x: number, y: number, z: number, element: string, atomName: string, resName: string, resSeq: number, chainId: string, het: boolean, insCode = '', nonPolymer = false, blur = 0) {
    if (this.count === this.cap) this.grow()
    const i = this.count++
    this.x[i] = x
    this.y[i] = y
    this.z[i] = z
    this.element[i] = Math.min(255, this.elements.index(element))
    this.atomName[i] = Math.min(65535, this.atomNames.index(atomName))
    this.resName[i] = Math.min(65535, this.resNames.index(resName))
    this.resSeq[i] = resSeq
    this.insCode[i] = insCode.trim() ? insCode.trim().charCodeAt(0) & 255 : 0
    this.chain[i] = Math.min(65535, this.chainIds.index(chainId))
    this.isHet[i] = het ? 1 : 0
    this.nonPolymer[i] = nonPolymer ? 1 : 0
    this.blur[i] = blur > 0 && blur < Infinity ? blur : 0
  }

  private grow() {
    this.cap *= 2
    const g = <T extends Float32Array | Uint8Array | Uint16Array | Int32Array>(a: T): T => {
      const b = new (a.constructor as new (n: number) => T)(this.cap)
      b.set(a)
      return b
    }
    this.x = g(this.x)
    this.y = g(this.y)
    this.z = g(this.z)
    this.element = g(this.element)
    this.atomName = g(this.atomName)
    this.resName = g(this.resName)
    this.resSeq = g(this.resSeq)
    this.insCode = g(this.insCode)
    this.chain = g(this.chain)
    this.isHet = g(this.isHet)
    this.nonPolymer = g(this.nonPolymer)
    this.blur = g(this.blur)
  }

  /**
   * The kind of every atom, residue by residue, and whether the model is coarse-grained.
   *
   * Two naming systems meet here. HETATM records come from the PDB, so their residue names are Chemical Component
   * Dictionary codes. Simulation programs write every residue as ATOM, named by their force field; many of those
   * names are other chemicals' codes (CLA is chlorophyll a, POP pyrophosphate, W tungsten), so they count only on
   * ATOM records.
   *
   * ATOM records are protein or nucleic acid, decided by name, then by atoms: a sugar carbon C1' makes a modified
   * nucleotide nucleic acid. A HETATM residue belongs to its chain when it is bonded into it (a peptide bond C-N,
   * or a phosphodiester O3'-P, to the residue before or after) or when MODRES lists it: phosphoserine (SEP) in a
   * file without MODRES lines is still protein. Any other HETATM residue is a lipid, a ligand, an ion or water,
   * even one named like a residue: a free glutamate is a ligand.
   */
  private kinds(residue: Int32Array, polymerHet: Set<string>): { kind: Uint8Array; coarse: boolean; solventIons: number } {
    const n = this.count
    const kind = new Uint8Array(n)
    const resNames = this.resNames.values
    const elements = this.elements.values
    const names = this.atomNames.values
    const ids = (...v: string[]) => v.map((a) => names.indexOf(a)).filter((k) => k >= 0)
    const N = ids('N')
    const CA = ids('CA')
    const C = ids('C')
    const P = ids('P')
    const O3 = ids("O3'", 'O3*')
    const C1 = ids("C1'", 'C1*')
    const count = n ? residue[n - 1] + 1 : 0
    const start = new Int32Array(count + 1)
    for (let i = n - 1; i >= 0; i--) start[residue[i]] = i
    start[count] = n
    const find = (r: number, want: number[]) => {
      for (let i = start[r]; i < start[r + 1]; i++) if (want.includes(this.atomName[i])) return i
      return -1
    }
    // Bonded: 1.9 Å covers a peptide bond (1.33 Å) and a phosphodiester bond (1.6 Å) with room for poor geometry.
    const bonded = (a: number, b: number) => a >= 0 && b >= 0 && (this.x[a] - this.x[b]) ** 2 + (this.y[a] - this.y[b]) ** 2 + (this.z[a] - this.z[b]) ** 2 < 1.9 * 1.9
    const linked = (r: number): Kind | -1 => {
      for (const q of [r - 1, r + 1]) {
        if (q < 0 || q >= count || this.chain[start[q]] !== this.chain[start[r]]) continue
        const [a, b] = q < r ? [q, r] : [r, q]
        if (bonded(find(a, C), find(b, N))) return KIND.protein
        if (bonded(find(a, O3), find(b, P))) return KIND.nucleic
      }
      return -1
    }
    const sugar = (r: number) => find(r, C1) >= 0
    const backbone = (r: number) => find(r, N) >= 0 && find(r, CA) >= 0 && find(r, C) >= 0
    let amino = 0
    let withCA = 0
    let lipidResidues = 0
    let lipidAtoms = 0
    let solventIons = 0
    const hydrogen = new Set(['H', 'D'].map((e) => elements.indexOf(e)))
    for (let r = 0; r < count; r++) {
      const i0 = start[r]
      const res = resNames[this.resName[i0]]
      const het = this.isHet[i0]
      let whole: Kind | -1 = -1
      // Simulation programs' names clash with the dictionary's (DHA is dehydroalanine there, T3P a nucleotide), so a
      // residue with an amino acid's backbone or a nucleotide's sugar keeps its chain.
      const md = !het && !backbone(r) && !sugar(r)
      if (WATER.has(res) || (md && MD_WATER.has(res))) whole = KIND.water
      else if (LIPIDS.has(res) || DETERGENTS.has(res) || (md && MD_LIPIDS.has(res))) whole = KIND.lipid
      else if (!het) {
        if (AMINO.has(res)) whole = KIND.protein
        else if (NUCLEIC.has(res) || sugar(r)) whole = KIND.nucleic
        else if (backbone(r)) whole = KIND.protein
        else if (MD_IONS[res] || (res === 'ION' && MD_IONS[names[this.atomName[i0]]])) {
          whole = KIND.ion
          solventIons += start[r + 1] - i0
          // Their element columns are often blank, and SOD would read as sulfur: name the element.
          for (let i = i0; i < start[r + 1]; i++) this.element[i] = this.elements.index(MD_IONS[res] ?? MD_IONS[names[this.atomName[i]]] ?? 'X')
        } else whole = linked(r) >= 0 ? linked(r) : KIND.protein
      } else if (!this.nonPolymer[i0]) {
        whole = linked(r)
        if (whole < 0 && polymerHet.has(res)) whole = NUCLEIC.has(res) || sugar(r) ? KIND.nucleic : KIND.protein
      }
      // A lone metal or halide atom is an ion whatever its code: CU1 is copper(I), 3CO cobalt(III), IOD iodide.
      if (whole < 0 && het && start[r + 1] - i0 === 1) {
        const el = elements[this.element[i0]].toUpperCase()
        if (!NOBLE.has(el) && !NOT_ION.has(el)) whole = KIND.ion
      }
      if (AMINO.has(res)) {
        amino++
        if (find(r, CA) >= 0) withCA++
      }
      if (whole === KIND.lipid) {
        lipidResidues++
        for (let i = i0; i < start[r + 1]; i++) if (!hydrogen.has(this.element[i])) lipidAtoms++
      }
      for (let i = i0; i < start[r + 1]; i++) kind[i] = whole >= 0 ? whole : classify(res, elements[this.element[i]], true)
    }
    // Coarse-grained: amino acids without alpha carbons, or lipids of a dozen beads (an atomistic one has 40 or more).
    const coarse = amino > 0 ? withCA === 0 : lipidResidues > 0 && lipidAtoms / lipidResidues < 20
    return { kind, coarse, solventIons }
  }

  /**
   * One head atom per lipid (its phosphorus, or a Martini PO4 bead) and the lipid's middle (the mean of its heavy
   * atoms), for finding a bilayer.
   */
  private lipidHeads(kind: Uint8Array, residue: Int32Array): { heads: [number, number, number][]; middles: [number, number, number][] } {
    const P = this.elements.values.indexOf('P')
    const PO4 = this.atomNames.values.indexOf('PO4')
    const hydrogen = new Set(['H', 'D'].map((e) => this.elements.values.indexOf(e)))
    const heads: [number, number, number][] = []
    const middles: [number, number, number][] = []
    let i = 0
    while (i < this.count) {
      const r = residue[i]
      let j = i
      let head = -1
      const m = [0, 0, 0, 0]
      for (; j < this.count && residue[j] === r; j++) {
        if (kind[j] !== KIND.lipid) continue
        if (head < 0 && (this.atomName[j] === PO4 || (P >= 0 && this.element[j] === P))) head = j
        if (hydrogen.has(this.element[j])) continue
        m[0] += this.x[j]
        m[1] += this.y[j]
        m[2] += this.z[j]
        m[3]++
      }
      if (head >= 0) {
        heads.push([this.x[head], this.y[head], this.z[head]])
        middles.push([m[0] / m[3], m[1] / m[3], m[2] / m[3]])
      }
      i = j
    }
    return { heads, middles }
  }

  finish(meta: {
    id: string
    title: string
    format: Structure['format']
    entityOfChain: Map<string, number>
    entities: Entity[]
    polymerHet: Set<string>
    assemblies: Assembly[]
    modelCount: number
    warnings: string[]
    notes?: string[]
    hetNames?: Record<string, string>
    /** A membrane the file marks (OPM's dummy atoms), which wins over one found from lipids. */
    membrane?: Membrane | null
    secondary?: SecondaryRange[]
    crystal?: Structure['crystal']
  }): Structure {
    const n = this.count
    const resNames = this.resNames.values
    const elements = this.elements.values
    const residue = new Int32Array(n)
    for (let i = 1; i < n; i++) {
      const same = this.chain[i] === this.chain[i - 1] && this.resSeq[i] === this.resSeq[i - 1] && this.insCode[i] === this.insCode[i - 1] && this.resName[i] === this.resName[i - 1]
      residue[i] = residue[i - 1] + (same ? 0 : 1)
    }
    const { kind, coarse, solventIons } = this.kinds(residue, meta.polymerHet)
    const notes = (meta.notes ?? []).slice()
    let membrane = meta.membrane ?? null
    if (!membrane) {
      const { heads, middles } = this.lipidHeads(kind, residue)
      membrane = membraneFromHeads(heads, middles)
      if (membrane) notes.push(`The lipids form a bilayer, ${(membrane.halfThickness * 2).toFixed(1)} Å between its phosphate sheets.`)
    }
    if (membrane) notes.push('The views are turned so the membrane is level' + (membrane.sided ? ', its outer side up.' : '.'))
    if (coarse) notes.push(`This is a coarse-grained model: each bead stands for about four heavy atoms with their hydrogens, and is drawn ${BEAD_RADIUS} Å in radius.`)
    const entities = meta.entities.slice()
    // A molecule the file doesn't name is named for what its chain holds.
    const blankName = (ci: number) => {
      let protein = 0
      let nucleic = 0
      for (let i = 0; i < n; i++) {
        if (this.chain[i] !== ci) continue
        if (kind[i] === KIND.protein) protein++
        else if (kind[i] === KIND.nucleic) nucleic++
      }
      return protein && nucleic ? 'Protein and nucleic acid' : nucleic ? 'Nucleic acid' : protein ? 'Protein' : 'Chain'
    }
    // Files without COMPND records (OPM, simulations, predictions) name no molecules. Chains with the same polymer
    // sequence are copies of one molecule, as an mmCIF entity would say; each is named for what it holds ("Protein").
    const sequences = this.chainIds.values.map(() => [] as number[])
    for (let i = 0; i < n; i++) {
      if (kind[i] !== KIND.protein && kind[i] !== KIND.nucleic) continue
      if (i > 0 && residue[i] === residue[i - 1]) continue
      sequences[this.chain[i]].push(this.resName[i])
    }
    const bySequence = new Map<string, number>()
    const chains: Chain[] = this.chainIds.values.map((id, ci) => {
      let entity = meta.entityOfChain.get(id)
      if (entity === undefined) {
        const key = sequences[ci].length ? sequences[ci].join(',') : `chain:${ci}`
        entity = bySequence.get(key)
        if (entity === undefined) {
          entity = entities.length
          entities.push({ name: blankName(ci), kind: 'polymer' })
          bySequence.set(key, entity)
        }
      }
      return { id, entity }
    })
    return {
      id: meta.id,
      title: meta.title,
      format: meta.format,
      atomCount: n,
      x: this.x.slice(0, n),
      y: this.y.slice(0, n),
      z: this.z.slice(0, n),
      element: this.element.slice(0, n),
      elements,
      atomName: this.atomName.slice(0, n),
      atomNames: this.atomNames.values,
      resName: this.resName.slice(0, n),
      resNames,
      resSeq: this.resSeq.slice(0, n),
      insCode: this.insCode.slice(0, n),
      residue,
      chain: this.chain.slice(0, n),
      chains,
      entities,
      kind,
      isHet: this.isHet.slice(0, n),
      assemblies: meta.assemblies,
      modelCount: meta.modelCount,
      warnings: meta.warnings,
      notes,
      hetNames: meta.hetNames ?? {},
      membrane,
      secondary: meta.secondary ?? [],
      coarse,
      solventIons,
      crystal: meta.crystal ?? null,
      blur: meta.crystal && this.blur.subarray(0, n).some((v) => Math.abs(v - this.blur[0]) > 0.01) ? this.blur.slice(0, n) : null,
    }
  }
}

/** Interns strings so each atom stores a small index. */
class Table {
  readonly values: string[] = []
  private map = new Map<string, number>()
  index(value: string) {
    let i = this.map.get(value)
    if (i === undefined) {
      i = this.values.length
      this.values.push(value)
      this.map.set(value, i)
    }
    return i
  }
}

const NUCLEIC = new Set('A C G U T I N DA DC DG DT DI DU DN'.split(' '))
/** Amino acids, with the protonation states and caps simulation force fields name (HSD, HIE, ACE, NME). */
const AMINO = new Set(
  'ALA ARG ASN ASP CYS GLN GLU GLY HIS ILE LEU LYS MET PHE PRO SER THR TRP TYR VAL SEC PYL MSE UNK HSD HSE HSP HID HIE HIP CYX ASH GLH LYN ACE NME NH2'.split(' '),
)
const WATER = new Set(['HOH', 'WAT', 'DOD', 'H2O', 'TIP', 'TIP3', 'SOL'])
/** Water as simulation programs name it (W is Martini's four-water bead), on ATOM records only: W is also tungsten. */
const MD_WATER = new Set('W WF PW SW TW SPC SPCE T3P T4P T5P TIP4 TIP5 OPC'.split(' '))
const NOBLE = new Set(['HE', 'NE', 'AR', 'KR', 'XE'])
/** Elements whose lone atom is not an ion (an oxygen atom, an unknown atom X). */
const NOT_ION = new Set(['C', 'N', 'O', 'H', 'D', 'S', 'P', 'SE', 'B', 'SI', 'X'])

/**
 * Lipids by Chemical Component Dictionary code, each checked against the dictionary (RCSB, December 2026):
 * phospholipids, sphingosine, sterols, fatty acids, monoacylglycerols (the lipid of lipidic cubic phase crystals),
 * glycolipids, archaeal lipids, and the long alkanes built where a lipid's tail is all that can be seen.
 */
export const LIPIDS = new Set(
  [
    // Phosphatidylcholines, -ethanolamines, -glycerols, -serines, phosphatidic acid, cardiolipin, inositides.
    'PC1 PCW POV LBN PLC LPC MC3 PX4 6PL PEE PEF PEV PEK 3PE PTY 8PE PGT PGV PGW LHG PSF P5S 17F LPP 3PH D21 CDL PIO',
    // Sphingosine, cholesterol, cholesteryl hemisuccinate.
    'SPH CLR Y01',
    // Palmitic, myristic, oleic, stearic, lauric acid; monoolein (OLC, and MPG, an isomer depositors use for it);
    // diacylglycerol and the thylakoid glycolipids.
    'PLM MYR OLA STE DAO OLC OLB MPG DGA LMG DGD SQD',
    // Archaeal lipids: archaeol and the chain fragment SQU (trimethyltetracosane); decane to hexadecane.
    'LI1 SQU D10 UND D12 TRD C14 MYS R16',
  ]
    .join(' ')
    .split(' '),
)
/** Detergents used to purify membrane proteins (maltosides, glucosides, LDAO, CHAPS, C8E4, SDS, LMNG, HEGA-10). */
export const DETERGENTS = new Set('LMT DMU UMQ BNG BOG HTG LDA CPS C8E SDS LMN 2CV'.split(' '))
/**
 * Lipids as simulation force fields name them, on ATOM records only: CHARMM-GUI and Martini (POPC, CHL1, CHOL),
 * AMBER Lipid21's split residues (PA, OL, PC), and the 3-letter cuts some programs write (DPP for DPPC).
 */
const MD_LIPIDS = new Set(
  [
    'POPC POPE POPG POPS POPA POPI DPPC DPPE DPPG DPPS DOPC DOPE DOPG DOPS DMPC DMPE DMPG DLPC DLPE DSPC DSPE DYPC',
    // CHARMM's longer names are cut to four letters in PDB files: TOCL1, CER160 and POPI24 come as TOCL, CER1, POPI.
    'PLPC SOPC SDPC SAPC PAPC DAPC DUPC DIPC PVPE CHL1 CHOL ERG PSM SSM DPSM DPCE CER1 CER2 TOCL CDL0 CDL1 CDL2 PIP2 POP2 SAPI',
    // Lipid21's residues (lipid21.lib): tails PA (palmitoyl), OL, ST, MY, LAL, AR, DHA, SA; heads PC, PE, PS, PGR, PGS,
    // PH- (phosphatidic acid), SPM; cholesterol CHL.
    'PA OL ST MY LAL AR DHA SA PC PE PS PGR PGS PH- SPM CHL',
    'DPP POP DOP DMP DLP DSP CHO',
  ]
    .join(' ')
    .split(' '),
)
/** Ions as simulation programs name them, with their elements, on ATOM records only (SOD and CLA are other chemicals' codes). */
const MD_IONS: Record<string, string> = {
  SOD: 'Na', CLA: 'Cl', POT: 'K', CAL: 'Ca', CES: 'Cs', LIT: 'Li', RUB: 'Rb', ZN2: 'Zn', BAR: 'Ba', CD2: 'Cd',
  NA: 'Na', CL: 'Cl', K: 'K', CA: 'Ca', MG: 'Mg', ZN: 'Zn', 'NA+': 'Na', 'CL-': 'Cl', 'K+': 'K', 'CA+': 'Ca', 'Na+': 'Na', 'Cl-': 'Cl',
}

/**
 * Sorts one atom into protein, nucleic acid, ligand, ion or water, the way illustrators group them. `het` means the
 * atom is not part of a polymer chain (StructureBuilder decides that from bonds, MODRES and entity types).
 */
export function classify(resName: string, element: string, het: boolean): Kind {
  if (WATER.has(resName)) return KIND.water
  if (!het) return NUCLEIC.has(resName) ? KIND.nucleic : KIND.protein
  // A residue named after its single element (ZN, MG, NA, CL) is an ion. Elements are stored as "Zn", names as "ZN".
  // Noble gases (XE, KR, AR), soaked into crystals to find cavities, are not ions.
  const el = element.toUpperCase()
  if (!NOBLE.has(el) && (resName === el || resName === el + '2' || resName === el + '3')) return KIND.ion
  return KIND.ligand
}

/**
 * Keeps one alternate location of each residue: the first letter the file gives it. Most files give A and B for the
 * same atoms; where a position holds two residues (a SER in A, a THR in B), this keeps the first whole rather than
 * a mix of the two.
 */
export class AltFilter {
  private first = new Map<string, string>()
  keep(residueKey: string, alt: string): boolean {
    if (!alt) return true
    const f = this.first.get(residueKey)
    if (f === undefined) this.first.set(residueKey, alt)
    return f === undefined || f === alt
  }
  /** The note for the file, if it had alternate positions. */
  note(): string | null {
    const n = this.first.size
    return n ? `${n.toLocaleString('en-US')} residue${n === 1 ? ' has' : 's have'} alternate positions; the first of each is drawn.` : null
  }
}
