// Reads the fixed-column PDB format (wwPDB format 3.3). Keeps the first model of an ensemble and the first
// alternate location of each atom, reads biological assemblies (REMARK 350) and molecule names (COMPND).
import { membraneFromDummies } from './membrane'
import { AltFilter, isCrystal, readKelvin, StructureBuilder, type Assembly, type Entity, type SecondaryRange, type Structure } from './structure'

export class ParseError extends Error {}

export function parsePdb(text: string, fallbackId = ''): Structure {
  const b = new StructureBuilder()
  const warnings: string[] = []
  const notes: string[] = []
  let id = ''
  const titleParts: string[] = []
  let modelCount = 0
  let inFirstModel = true
  let badLines = 0
  const alts = new AltFilter()
  const polymerHet = new Set<string>(['MSE'])
  const hetNames: Record<string, string> = {}
  const secondary: SecondaryRange[] = []
  // OPM's membrane boundaries: dummy atoms N (inner side) and O (outer side), residue DUM.
  const inner: [number, number, number][] = []
  const outer: [number, number, number][] = []
  let method = ''
  let kelvin: number | null = null
  let partial = false

  // COMPND: MOL_ID: 1; MOLECULE: HEMOGLOBIN (DEOXY) (ALPHA CHAIN); CHAIN: A, C;
  let compnd = ''
  const assemblies: Assembly[] = []
  let current: Assembly | null = null
  let pendingChains: string[] = []
  let operatorRows: number[][] = []

  let start = 0
  const len = text.length
  while (start < len) {
    let end = text.indexOf('\n', start)
    if (end < 0) end = len
    let line = text.slice(start, end)
    start = end + 1
    if (line.endsWith('\r')) line = line.slice(0, -1)
    const rec = line.slice(0, 6)

    if (rec === 'ATOM  ' || rec === 'HETATM') {
      if (!inFirstModel) continue
      const x = parseFloat(line.slice(30, 38))
      const y = parseFloat(line.slice(38, 46))
      const z = parseFloat(line.slice(46, 54))
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        badLines++
        continue
      }
      const rawName = line.slice(12, 16)
      const atomName = rawName.trim()
      const alt = line[16] ?? ' '
      // Columns 18-20, and 21 too: simulation programs write 4-letter names there (POPC, TIP3), which wwPDB leaves blank.
      const resName = line.slice(17, 21).trim()
      if (resName === 'DUM') {
        if (atomName === 'N') inner.push([x, y, z])
        else if (atomName === 'O') outer.push([x, y, z])
        continue
      }
      // A blank chain takes the segment id (columns 73-76) when there is one: CHARMM-GUI names PROA, MEMB, IONS.
      const chainId = (line[21] ?? ' ') === ' ' && line.slice(72, 76).trim() ? line.slice(72, 76).trim() : (line[21] ?? ' ')
      const resSeq = parseInt(line.slice(22, 26), 10) || 0
      const iCode = line[26] ?? ' '
      // The first alternate location of each residue, whatever letter the file uses.
      if (!alts.keep(`${chainId}|${resSeq}|${iCode}`, alt.trim())) continue
      const element = elementOf(line.slice(76, 78), rawName, rec === 'HETATM')
      b.add(x, y, z, element, atomName, resName, resSeq, chainId, rec === 'HETATM', iCode, false, parseFloat(line.slice(60, 66)))
    } else if (rec === 'MODEL ') {
      modelCount++
      inFirstModel = modelCount === 1
    } else if (rec === 'ENDMDL') {
      inFirstModel = false
    } else if (rec === 'HEADER') {
      // OPM and some programs write XXXX where the PDB id goes.
      id = line.slice(62, 66).trim().replace(/^X{4}$/, '')
    } else if (rec === 'EXPDTA') {
      method += ` ${line.slice(10, 79)}`
    } else if (rec === 'REMARK' && /^\s*TEMPERATURE\s+\(KELVIN\)\s*:/.test(line.slice(10)) && kelvin === null) {
      kelvin = readKelvin(line.slice(line.indexOf(':') + 1))
    } else if (rec === 'REMARK' && /^\s*B VALUE TYPE\s*:.*RESIDUAL/.test(line.slice(10))) {
      partial = true
    } else if (rec === 'TITLE ') {
      titleParts.push(line.slice(10, 80).trim())
    } else if (rec === 'COMPND') {
      compnd += ' ' + line.slice(10, 80).trim()
    } else if (rec === 'HETNAM') {
      // Names of the ligands and ions; a long one continues on lines numbered from 2 in columns 9-10.
      const code = line.slice(11, 14).trim()
      const text = line.slice(15, 70).trim()
      const prev = line.slice(8, 10).trim() ? hetNames[code] : undefined
      if (code && text) hetNames[code] = prev ? (prev.endsWith('-') ? prev + text : `${prev} ${text}`) : text
    } else if (rec === 'HELIX ' || rec === 'SHEET ') {
      // HELIX: chain in column 20, residues in 22-25 and 34-37 with insertion codes after; SHEET: chain in 22, residues 23-26 and 34-37.
      const helix = rec === 'HELIX '
      const range: SecondaryRange = {
        kind: helix ? 1 : 2,
        chain: line[helix ? 19 : 21] ?? ' ',
        start: parseInt(line.slice(helix ? 21 : 22, helix ? 25 : 26), 10),
        startIns: (line[helix ? 25 : 26] ?? '').trim(),
        end: parseInt(line.slice(33, 37), 10),
        endIns: (line[37] ?? '').trim(),
      }
      if (Number.isFinite(range.start) && Number.isFinite(range.end)) secondary.push(range)
    } else if (rec === 'MODRES') {
      // A modified residue written as HETATM still belongs to its chain (for example SEP, phosphoserine).
      const name = line.slice(12, 15).trim()
      if (name) polymerHet.add(name)
    } else if (rec === 'REMARK' && line.slice(7, 10) === '350') {
      const body = line.slice(11).trim()
      const bm = /^BIOMOLECULE:\s*(\S+)/.exec(body)
      if (bm) {
        current = { id: bm[1], groups: [] }
        assemblies.push(current)
        pendingChains = []
        operatorRows = []
        continue
      }
      if (!current) continue
      // Its size as the authors give it, or as software (PISA) found it when they give none.
      const unit = /^(AUTHOR|SOFTWARE) DETERMINED (?:BIOLOGICAL UNIT|QUATERNARY STRUCTURE):\s*(\S.*)$/.exec(body)
      if (unit) {
        if (unit[1] === 'AUTHOR' || !current.name) current.name = unit[2].trim().toLowerCase()
        continue
      }
      const ch = /^(?:APPLY THE FOLLOWING TO CHAINS|AND CHAINS):\s*(.*)$/.exec(body)
      if (ch) {
        // A new chain list after operators starts a new group.
        if (operatorRows.length) {
          operatorRows = []
          pendingChains = []
        }
        pendingChains.push(...ch[1].split(',').map((s) => s.trim()).filter(Boolean))
        continue
      }
      const bt = /^BIOMT([123])\s+(\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)/.exec(body)
      if (bt) {
        const row = Number(bt[1])
        const values = [bt[3], bt[4], bt[5], bt[6]].map(Number)
        if (row === 1) operatorRows.push([...values])
        else if (operatorRows.length) operatorRows[operatorRows.length - 1].push(...values)
        if (row === 3 && operatorRows.length) {
          const op = operatorRows[operatorRows.length - 1]
          let group = current.groups[current.groups.length - 1]
          if (!group || group.chains !== pendingChains) {
            group = { chains: pendingChains, operators: [] }
            current.groups.push(group)
          }
          if (op.length === 12 && op.every(Number.isFinite)) group.operators.push(op)
        }
      }
    }
  }

  if (b.count === 0) {
    throw new ParseError('This file has no atoms. A PDB file lists them on lines that start with ATOM or HETATM.')
  }
  const altNote = alts.note()
  if (altNote) notes.push(altNote)
  if (modelCount > 1) notes.push(`Drawing model 1 of ${modelCount}.`)
  if (badLines) warnings.push(`Skipped ${badLines} atom ${badLines === 1 ? 'line' : 'lines'} with unreadable coordinates.`)

  const membrane = membraneFromDummies(inner, outer)
  if (membrane) notes.push(`The membrane’s hydrocarbon core is marked in the file (OPM), ${(membrane.halfThickness * 2).toFixed(1)} Å thick.`)
  const { entities, entityOfChain } = parseCompnd(compnd)
  const title = fileTitle(titleParts.join(' '))
  return b.finish({
    id: id || fallbackId,
    title,
    format: 'pdb',
    entities,
    entityOfChain,
    polymerHet,
    assemblies: assemblies.filter((a) => a.groups.some((g) => g.operators.length)),
    modelCount: Math.max(1, modelCount),
    warnings,
    notes,
    hetNames,
    membrane,
    secondary,
    crystal: isCrystal(method) ? { kelvin, partial } : null,
  })
}

/** Element from columns 77-78, or from the atom name when those are blank (older files). */
export function elementOf(columns: string, rawName: string, het: boolean): string {
  const e = columns.trim().replace(/[^A-Za-z]/g, '')
  if (e) return e.length === 2 ? e[0].toUpperCase() + e[1].toLowerCase() : e.toUpperCase()
  // Atom names put one-letter elements in column 14 (" CA ") and two-letter ones from column 13 ("FE  ").
  const name = rawName.padEnd(4)
  if (name[0] === ' ' || /\d/.test(name[0])) return (name[1] || 'X').toUpperCase()
  if (het) {
    const two = name.slice(0, 2).replace(/[^A-Za-z]/g, '')
    if (two.length === 2) return two[0].toUpperCase() + two[1].toLowerCase()
  }
  // A protein atom name such as "HG12" starting in column 13 is a hydrogen.
  return name[0].toUpperCase()
}

function parseCompnd(text: string): { entities: Entity[]; entityOfChain: Map<string, number> } {
  const entities: Entity[] = []
  const entityOfChain = new Map<string, number>()
  if (!text.trim()) return { entities, entityOfChain }
  // Fields are separated by semicolons; a new MOL_ID starts a new molecule.
  let name = ''
  let chains: string[] = []
  const flush = () => {
    if (!chains.length && !name) return
    const index = entities.length
    entities.push({ name: tidyName(name) || `Molecule ${index + 1}`, kind: 'polymer' })
    for (const c of chains) entityOfChain.set(c, index)
    name = ''
    chains = []
  }
  for (const part of text.split(';')) {
    const m = /^\s*([A-Z_]+):\s*(.*)$/.exec(part)
    if (!m) continue
    const [, key, value] = m
    if (key === 'MOL_ID') flush()
    else if (key === 'MOLECULE') name = value.trim()
    else if (key === 'CHAIN') chains = value.split(',').map((s) => s.trim()).filter(Boolean)
  }
  flush()
  return { entities, entityOfChain }
}

/**
 * The file's title, less what simulation programs write in place of one: GROMACS's random titles ("GROningen MAchine
 * for Chemical Simulation", whose capitals spell GROMACS, forwards or back), the title trjconv gives a file without
 * one, and the time it adds to a title ("t= 900").
 */
export function fileTitle(raw: string): string {
  const t = raw
    .replace(/\s+/g, ' ')
    .replace(/\s*\bt=\s*[-+\d.eE]+(\s+step=\s*\d+)?\s*$/, '')
    .trim()
  const capitals = t.replace(/[^A-Z]/g, '')
  if (capitals === 'GROMACS' || capitals === 'SCAMORG' || /^generated by trjconv$/i.test(t)) return ''
  return t
}

/** "HISTONE DEACETYLASE 8" → "Histone deacetylase 8", keeping short codes such as "HDAC8" or "DNA" upper case. */
export function tidyName(name: string): string {
  // A resolution in ångström, which titles write as A: "AT 1.55 A RESOLUTION".
  const s = name
    .replace(/\s+/g, ' ')
    .replace(/(\d)\s*(?:A|ANGSTROMS?)(?=\s+RESOLUTION\b)/gi, '$1 Å')
    .trim()
  // Names already in mixed case ("GroEL", "Histone deacetylase 8") were written by people: keep them.
  if (!s || /[a-z]/.test(s)) return s
  let first = true
  return s.replace(/[A-Z0-9']+/g, (word, at: number) => {
    const isFirst = first
    first = false
    // Codes: words with digits (HDAC8, E6V) and short words that aren't plain English (DNA, ATP, HBB).
    if (/\d/.test(word) || (word.length <= 3 && !STOP_WORDS.has(word))) return word
    // A letter that ends the name names a variant, not an article: trichostatin A, coenzyme A.
    if (word.length === 1 && !/[A-Z0-9]/.test(s.slice(at + 1))) return word
    const lower = word.toLowerCase()
    const own = OWN_CASE.get(lower)
    if (own) return own
    return isFirst ? lower[0].toUpperCase() + lower.slice(1) : lower
  })
}

/** Names with capitals of their own, which an entry written all in capitals has lost: as the literature writes them. */
const OWN_CASE = new Map('GroEL GroES ATPase GTPase NADH NADPH tRNA mRNA rRNA snRNA siRNA'.split(' ').map((w) => [w.toLowerCase(), w]))

/** Short English words that titles write in capitals but aren't codes. */
const STOP_WORDS = new Set('A AN AND AS AT BY FOR FROM IN INTO OF ON OR THE TO VIA WITH ITS IS ARE BE NOT NEW TWO ONE ALL ION'.split(' '))
