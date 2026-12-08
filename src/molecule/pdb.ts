// Reads the fixed-column PDB format (wwPDB format 3.3). Keeps the first model of an ensemble and the first
// alternate location of each atom, reads biological assemblies (REMARK 350) and molecule names (COMPND).
import { StructureBuilder, type Assembly, type Entity, type Structure } from './structure'

export class ParseError extends Error {}

export function parsePdb(text: string, fallbackId = ''): Structure {
  const b = new StructureBuilder()
  const warnings: string[] = []
  const notes: string[] = []
  let id = ''
  const titleParts: string[] = []
  let modelCount = 0
  let inFirstModel = true
  let skippedAlt = 0
  let badLines = 0
  const seen = new Set<string>()
  const polymerHet = new Set<string>(['MSE'])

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
      const resName = line.slice(17, 20).trim()
      const chainId = line[21] ?? ' '
      const resSeq = parseInt(line.slice(22, 26), 10) || 0
      const iCode = line[26] ?? ' '
      if (alt !== ' ') {
        // Keep the first alternate location of each atom, whatever letter the file uses.
        const key = `${chainId}|${resSeq}|${iCode}|${atomName}`
        if (seen.has(key)) {
          skippedAlt++
          continue
        }
        seen.add(key)
      }
      const element = elementOf(line.slice(76, 78), rawName, rec === 'HETATM')
      b.add(x, y, z, element, atomName, resName, resSeq, chainId, rec === 'HETATM')
    } else if (rec === 'MODEL ') {
      modelCount++
      inFirstModel = modelCount === 1
    } else if (rec === 'ENDMDL') {
      inFirstModel = false
    } else if (rec === 'HEADER') {
      id = line.slice(62, 66).trim()
    } else if (rec === 'TITLE ') {
      titleParts.push(line.slice(10, 80).trim())
    } else if (rec === 'COMPND') {
      compnd += ' ' + line.slice(10, 80).trim()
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
  if (skippedAlt) notes.push(`${seen.size.toLocaleString('en-US')} atoms have alternate positions; the first of each is drawn.`)
  if (modelCount > 1) notes.push(`Drawing model 1 of ${modelCount}.`)
  if (badLines) warnings.push(`Skipped ${badLines} atom lines with unreadable coordinates.`)

  const { entities, entityOfChain } = parseCompnd(compnd)
  const title = titleParts.join(' ').replace(/\s+/g, ' ').trim()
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

/** "HISTONE DEACETYLASE 8" → "Histone deacetylase 8", keeping short codes such as "HDAC8" or "DNA" upper case. */
export function tidyName(name: string): string {
  const s = name.replace(/\s+/g, ' ').trim()
  // Names already in mixed case ("GroEL", "Histone deacetylase 8") were written by people: keep them.
  if (!s || /[a-z]/.test(s)) return s
  let first = true
  return s.replace(/[A-Z0-9']+/g, (word) => {
    const isFirst = first
    first = false
    // Codes: words with digits (HDAC8, E6V) and short words that aren't plain English (DNA, ATP, HBB).
    if (/\d/.test(word) || (word.length <= 3 && !STOP_WORDS.has(word))) return word
    const lower = word.toLowerCase()
    return isFirst ? lower[0].toUpperCase() + lower.slice(1) : lower
  })
}

/** Short English words that titles write in capitals but aren't codes. */
const STOP_WORDS = new Set('A AN AND AS AT BY FOR FROM IN INTO OF ON OR THE TO VIA WITH ITS IS ARE BE NOT NEW TWO ONE ALL'.split(' '))
