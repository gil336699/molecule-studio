// The molecule the engine draws: flat typed arrays, one entry per atom, so a 500,000-atom file stays small
// and can move between the worker and the page without copying.

export const KIND = { protein: 0, nucleic: 1, ligand: 2, ion: 3, water: 4 } as const
export type Kind = (typeof KIND)[keyof typeof KIND]
export const KIND_NAMES = ['Protein', 'Nucleic acid', 'Ligand', 'Ion', 'Water'] as const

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

/** One biological assembly: groups of chains, each copied by a list of 3 x 4 operator matrices (row major). */
export interface Assembly {
  id: string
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
  /** 1 where the file says the atom's molecule is not a polymer (mmCIF entity types), so its name can't make it protein. */
  nonPolymer = new Uint8Array(this.cap)
  readonly elements = new Table()
  readonly atomNames = new Table()
  readonly resNames = new Table()
  readonly chainIds = new Table()

  add(x: number, y: number, z: number, element: string, atomName: string, resName: string, resSeq: number, chainId: string, het: boolean, insCode = '', nonPolymer = false) {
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
  }

  /**
   * The kind of every atom, residue by residue. ATOM records are protein or nucleic acid. A HETATM residue belongs
   * to its chain when it is bonded into it (a peptide bond C-N, or a phosphodiester O3'-P, to the residue before or
   * after) or when MODRES lists it: phosphoserine (SEP) in a file without MODRES lines is still protein. Any other
   * HETATM residue is a ligand, an ion or water, even one named like a residue: a free glutamate is a ligand.
   */
  private kinds(residue: Int32Array, polymerHet: Set<string>): Uint8Array {
    const n = this.count
    const kind = new Uint8Array(n)
    const resNames = this.resNames.values
    const elements = this.elements.values
    const names = this.atomNames.values
    const ids = (...v: string[]) => v.map((a) => names.indexOf(a)).filter((k) => k >= 0)
    const N = ids('N')
    const C = ids('C')
    const P = ids('P')
    const O3 = ids("O3'", 'O3*')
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
    for (let r = 0; r < count; r++) {
      const i0 = start[r]
      const res = resNames[this.resName[i0]]
      let whole: Kind | -1 = -1
      if (WATER.has(res)) whole = KIND.water
      else if (!this.isHet[i0]) whole = classify(res, '', false)
      else if (!this.nonPolymer[i0]) {
        whole = linked(r)
        if (whole < 0 && polymerHet.has(res)) whole = NUCLEIC.has(res) ? KIND.nucleic : KIND.protein
      }
      for (let i = i0; i < start[r + 1]; i++) kind[i] = whole >= 0 ? whole : classify(res, elements[this.element[i]], true)
    }
    return kind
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
  }): Structure {
    const n = this.count
    const resNames = this.resNames.values
    const elements = this.elements.values
    const residue = new Int32Array(n)
    for (let i = 1; i < n; i++) {
      const same = this.chain[i] === this.chain[i - 1] && this.resSeq[i] === this.resSeq[i - 1] && this.insCode[i] === this.insCode[i - 1] && this.resName[i] === this.resName[i - 1]
      residue[i] = residue[i - 1] + (same ? 0 : 1)
    }
    const kind = this.kinds(residue, meta.polymerHet)
    const entities = meta.entities.slice()
    const chains: Chain[] = this.chainIds.values.map((id) => {
      let entity = meta.entityOfChain.get(id)
      if (entity === undefined) {
        // Files without COMPND records: every chain is its own molecule.
        entity = entities.length
        entities.push({ name: id.trim() ? `Chain ${id}` : 'Chain', kind: 'polymer' })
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
      notes: meta.notes ?? [],
      hetNames: meta.hetNames ?? {},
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
const WATER = new Set(['HOH', 'WAT', 'DOD', 'H2O', 'TIP', 'TIP3', 'SOL'])
const NOBLE = new Set(['HE', 'NE', 'AR', 'KR', 'XE'])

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
