// Reads mmCIF (PDBx), the format every PDB entry has, including the large ones with no .pdb file.
// Uses _atom_site for atoms, _entity and _struct_asym for molecule names, and _pdbx_struct_assembly_gen with
// _pdbx_struct_oper_list for biological assemblies. Chains are named by their author ids, as in PDB files.
import { ParseError, parsePdb, tidyName } from './pdb'
import { isCrystal, readKelvin, AltFilter, StructureBuilder, type Assembly, type Entity, type SecondaryRange, type Structure } from './structure'
import { addTls, type TlsGroup } from './tls'

/** A table; `cut` when its values stop partway through a row, as in a file cut short. */
type Loop = { fields: string[]; rows: string[][]; cut?: boolean }

/** Splits a CIF file into data items and loops, by category. Values '.' and '?' are kept as written. */
export function readCif(text: string): { items: Map<string, string>; loops: Map<string, Loop> } {
  const items = new Map<string, string>()
  const loops = new Map<string, Loop>()
  const tokens = tokenize(text)
  let i = 0
  while (i < tokens.length) {
    const t = tokens[i]
    if (t === 'loop_') {
      i++
      const fields: string[] = []
      while (i < tokens.length && tokens[i].startsWith('_')) fields.push(tokens[i++])
      const values: string[] = []
      while (i < tokens.length && !isKeyword(tokens[i])) values.push(tokens[i++])
      if (!fields.length) continue
      const category = fields[0].split('.')[0]
      const rows: string[][] = []
      for (let r = 0; r + fields.length <= values.length; r += fields.length) rows.push(values.slice(r, r + fields.length))
      loops.set(category, { fields: fields.map((f) => f.split('.')[1] ?? f), rows, cut: values.length % fields.length !== 0 })
    } else if (t.startsWith('_')) {
      const value = tokens[i + 1]
      if (value !== undefined && !isKeyword(value)) {
        items.set(t, value)
        i += 2
      } else i++
    } else i++
  }
  // Single-row categories written as items work like a loop of one row.
  const byCategory = new Map<string, { fields: string[]; values: string[] }>()
  for (const [key, value] of items) {
    const [category, field] = key.split('.')
    if (!field) continue
    let c = byCategory.get(category)
    if (!c) byCategory.set(category, (c = { fields: [], values: [] }))
    c.fields.push(field)
    c.values.push(value)
  }
  for (const [category, c] of byCategory) if (!loops.has(category)) loops.set(category, { fields: c.fields, rows: [c.values] })
  return { items, loops }
}

function isKeyword(t: string) {
  return t === 'loop_' || t.startsWith('_') || t.startsWith('data_') || t.startsWith('save_')
}

function tokenize(text: string): string[] {
  const out: string[] = []
  const n = text.length
  let i = 0
  let lineStart = true
  while (i < n) {
    const c = text.charCodeAt(i)
    if (c === 10 || c === 13) {
      i++
      lineStart = true
      continue
    }
    if (c === 32 || c === 9) {
      i++
      lineStart = false
      continue
    }
    if (c === 35) {
      // # comment to the end of the line
      while (i < n && text.charCodeAt(i) !== 10) i++
      continue
    }
    if (c === 59 && lineStart) {
      // ; text field ; at the start of a line
      const end = text.indexOf('\n;', i + 1)
      const stop = end < 0 ? n : end
      out.push(text.slice(i + 1, stop).trim())
      i = stop + 2
      lineStart = false
      continue
    }
    if (c === 39 || c === 34) {
      // quoted value: ends at the same quote followed by a space or line end
      let j = i + 1
      while (j < n) {
        if (text.charCodeAt(j) === c) {
          const next = text.charCodeAt(j + 1)
          if (j + 1 >= n || next === 32 || next === 9 || next === 10 || next === 13) break
        }
        j++
      }
      out.push(text.slice(i + 1, j))
      i = j + 1
      lineStart = false
      continue
    }
    let j = i
    while (j < n) {
      const d = text.charCodeAt(j)
      if (d === 32 || d === 9 || d === 10 || d === 13) break
      j++
    }
    out.push(text.slice(i, j))
    i = j
    lineStart = false
  }
  return out
}

function column(loop: Loop | undefined, name: string) {
  return loop ? loop.fields.indexOf(name) : -1
}

const blank = (v: string | undefined) => v === undefined || v === '.' || v === '?'

export function parseMmcif(text: string, fallbackId = ''): Structure {
  const { loops } = readCif(text)
  const atoms = loops.get('_atom_site')
  if (!atoms || !atoms.rows.length) {
    throw new ParseError('This file has no atoms. An mmCIF file lists them in its _atom_site table.')
  }
  const col = (name: string) => column(atoms, name)
  const cGroup = col('group_PDB')
  const cX = col('Cartn_x')
  const cY = col('Cartn_y')
  const cZ = col('Cartn_z')
  const cEl = col('type_symbol')
  const cAtom = col('auth_atom_id') >= 0 ? col('auth_atom_id') : col('label_atom_id')
  const cAlt = col('label_alt_id')
  const cRes = col('auth_comp_id') >= 0 ? col('auth_comp_id') : col('label_comp_id')
  const cSeq = col('auth_seq_id') >= 0 ? col('auth_seq_id') : col('label_seq_id')
  const cIns = col('pdbx_PDB_ins_code')
  const cChain = col('auth_asym_id') >= 0 ? col('auth_asym_id') : col('label_asym_id')
  const cLabelAsym = col('label_asym_id')
  const cEntity = col('label_entity_id')
  const cModel = col('pdbx_PDB_model_num')
  const cBlur = col('B_iso_or_equiv')
  if (cX < 0 || cY < 0 || cZ < 0) throw new ParseError('This mmCIF file has no atom coordinates (Cartn_x, Cartn_y, Cartn_z).')

  const b = new StructureBuilder()
  const warnings: string[] = []
  // A download or copy cut short ends partway through an atom; what came after it is missing, chains and all.
  if (atoms.cut) warnings.push('The file ends partway through an atom, so it may be cut short and missing the rest. Check that it downloaded whole.')
  const notes: string[] = []
  const alts = new AltFilter()
  // Polymer entities: a HETATM in one is a modified residue of the chain (SEP, TPO, MLY), not a ligand.
  const polymerEntities = new Set<string>()
  const entityTypes = new Map<string, string>()
  const entityRows = loops.get('_entity')
  if (entityRows) {
    const cId = column(entityRows, 'id')
    const cType = column(entityRows, 'type')
    for (const r of entityRows.rows) {
      if (cType < 0) continue
      entityTypes.set(r[cId], r[cType])
      if (r[cType] === 'polymer') polymerEntities.add(r[cId])
    }
  }
  const typed = entityTypes.size > 0
  let firstModel: string | null = null
  const models = new Set<string>()
  const labelToAuth = new Map<string, string>()
  const entityOfChain = new Map<string, string>()
  for (const r of atoms.rows) {
    const model = cModel >= 0 ? r[cModel] : '1'
    models.add(model)
    if (firstModel === null) firstModel = model
    if (model !== firstModel) continue
    const x = parseFloat(r[cX])
    const y = parseFloat(r[cY])
    const z = parseFloat(r[cZ])
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue
    const chain = cChain >= 0 ? r[cChain] : 'A'
    const atomName = cAtom >= 0 ? r[cAtom] : 'X'
    const resSeq = cSeq >= 0 ? parseInt(r[cSeq], 10) || 0 : 0
    const ins = cIns >= 0 && !blank(r[cIns]) ? r[cIns] : ''
    const alt = cAlt >= 0 && !blank(r[cAlt]) ? r[cAlt] : ''
    if (!alts.keep(`${chain}|${resSeq}|${ins}`, alt)) continue
    if (cLabelAsym >= 0) labelToAuth.set(r[cLabelAsym], chain)
    if (cEntity >= 0 && !entityOfChain.has(chain) && r[cGroup] === 'ATOM') entityOfChain.set(chain, r[cEntity])
    const el = cEl >= 0 ? r[cEl] : atomName[0]
    const element = el.length === 2 ? el[0].toUpperCase() + el[1].toLowerCase() : el.toUpperCase()
    const het = cGroup >= 0 && r[cGroup] === 'HETATM' && !(cEntity >= 0 && polymerEntities.has(r[cEntity]))
    // The file names the molecule's type: a non-polymer entity is a ligand or ion whatever its residue is called.
    const nonPolymer = het && typed && cEntity >= 0 && entityTypes.get(r[cEntity]) !== undefined
    b.add(x, y, z, element, atomName, cRes >= 0 ? r[cRes] : 'UNK', resSeq, chain, het, ins, nonPolymer, cBlur >= 0 ? parseFloat(r[cBlur]) : 0)
  }
  if (b.count === 0) throw new ParseError('This file has no readable atoms.')
  const altNote = alts.note()
  if (altNote) notes.push(altNote)
  if (models.size > 1) notes.push(`Drawing model 1 of ${models.size}.`)

  // Molecule names: _entity.pdbx_description, one per entity id.
  const entityLoop = loops.get('_entity')
  const entities: Entity[] = []
  const entityIndex = new Map<string, number>()
  if (entityLoop) {
    const cId = column(entityLoop, 'id')
    const cDesc = column(entityLoop, 'pdbx_description')
    const cType = column(entityLoop, 'type')
    for (const r of entityLoop.rows) {
      if (cType >= 0 && r[cType] !== 'polymer') continue
      entityIndex.set(r[cId], entities.length)
      entities.push({ name: tidyName(blank(r[cDesc]) ? `Molecule ${r[cId]}` : r[cDesc]), kind: 'polymer' })
    }
  }
  const chainEntity = new Map<string, number>()
  for (const [chain, e] of entityOfChain) {
    const index = entityIndex.get(e)
    if (index !== undefined) chainEntity.set(chain, index)
  }

  const structLoop = loops.get('_struct')
  const title = structLoop ? (structLoop.rows[0]?.[column(structLoop, 'title')] ?? '') : ''
  const entryLoop = loops.get('_entry')
  const id = entryLoop ? (entryLoop.rows[0]?.[column(entryLoop, 'id')] ?? '') : ''

  const exptl = loops.get('_exptl')
  const cMethod = column(exptl, 'method')
  const diffrn = loops.get('_diffrn')
  const kelvin = readKelvin(diffrn?.rows[0]?.[column(diffrn, 'ambient_temp')])
  const crystal = cMethod >= 0 && exptl!.rows.some((r) => isCrystal(r[cMethod]))
  // B-factors that leave out the movement of whole molecules get it back, where the file gives it.
  const refine = loops.get('_refine')
  const residual = crystal && /residual/i.test(refine?.rows[0]?.[column(refine, 'pdbx_TLS_residual_ADP_flag')] ?? '')
  const partial = residual && addTls(b, b.chainIds.values, readTls(loops), (i) => !b.isHet[i]) < 0.95

  return b.finish({
    id: blank(id) ? fallbackId : id,
    title: blank(title) ? '' : title.replace(/\s+/g, ' ').trim(),
    format: 'mmcif',
    entities,
    entityOfChain: chainEntity,
    polymerHet: new Set(['MSE']),
    assemblies: readAssemblies(loops, labelToAuth),
    modelCount: Math.max(1, models.size),
    warnings,
    notes,
    hetNames: readHetNames(loops),
    secondary: readSecondary(loops, labelToAuth),
    crystal: crystal ? { kelvin, partial } : null,
  })
}

/**
 * Helices (struct_conf rows whose type starts HELX) and strands (struct_sheet_range, or STRN rows), by the author chain and
 * residue numbers the atoms use, else by the label ones.
 */
function readSecondary(loops: Map<string, Loop>, labelToAuth: Map<string, string>): SecondaryRange[] {
  const out: SecondaryRange[] = []
  const read = (loop: Loop | undefined, kind: 1 | 2, keep: (row: string[]) => boolean) => {
    if (!loop) return
    const at = (auth: string, label: string) => (column(loop, auth) >= 0 ? { c: column(loop, auth), label: false } : { c: column(loop, label), label: true })
    const chain0 = at('beg_auth_asym_id', 'beg_label_asym_id')
    const chain1 = at('end_auth_asym_id', 'end_label_asym_id')
    const seq0 = at('beg_auth_seq_id', 'beg_label_seq_id')
    const seq1 = at('end_auth_seq_id', 'end_label_seq_id')
    const ins0 = column(loop, 'pdbx_beg_PDB_ins_code')
    const ins1 = column(loop, 'pdbx_end_PDB_ins_code')
    if (chain0.c < 0 || seq0.c < 0 || seq1.c < 0) return
    for (const r of loop.rows) {
      if (!keep(r)) continue
      const chainOf = (c: { c: number; label: boolean }) => (c.label ? (labelToAuth.get(r[c.c]) ?? r[c.c]) : r[c.c])
      const chain = chainOf(chain0)
      if (chain1.c >= 0 && chainOf(chain1) !== chain) continue
      const start = parseInt(r[seq0.c], 10)
      const end = parseInt(r[seq1.c], 10)
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue
      const ins = (c: number) => (c >= 0 && !blank(r[c]) ? r[c] : '')
      out.push({ kind, chain, start, startIns: ins(ins0), end, endIns: ins(ins1) })
    }
  }
  const conf = loops.get('_struct_conf')
  const cType = column(conf, 'conf_type_id')
  read(conf, 1, (r) => cType >= 0 && r[cType].startsWith('HELX'))
  // A few programs write strands into struct_conf too.
  read(conf, 2, (r) => cType >= 0 && r[cType].startsWith('STRN'))
  read(loops.get('_struct_sheet_range'), 2, () => true)
  return out
}

/** The groups of atoms refined as moving together, whose residues are given by the author's chains and numbers. */
function readTls(loops: Map<string, Loop>): TlsGroup[] {
  const tls = loops.get('_pdbx_refine_tls')
  const parts = loops.get('_pdbx_refine_tls_group')
  if (!tls || !parts) return []
  const c = (n: string) => column(parts, n)
  const [of, chain0, seq0, chain1, seq1] = ['refine_tls_id', 'beg_auth_asym_id', 'beg_auth_seq_id', 'end_auth_asym_id', 'end_auth_seq_id'].map(c)
  const cId = column(tls, 'id')
  const out: TlsGroup[] = []
  for (const r of tls.rows) {
    const at = (name: string) => parseFloat(r[column(tls, name)])
    // T and L are symmetric, and the file gives their upper halves.
    const tensor = (k: string, half: boolean) => [1, 2, 3].flatMap((i) => [1, 2, 3].map((j) => at(half && i > j ? `${k}[${j}][${i}]` : `${k}[${i}][${j}]`)))
    const ranges = parts.rows
      .filter((p) => p[of] === r[cId] && p[chain0] !== undefined && p[chain0] === p[chain1])
      .map((p) => ({ chain: p[chain0], start: parseInt(p[seq0], 10), end: parseInt(p[seq1], 10) }))
      .filter((q) => q.start <= q.end)
    const g = { origin: ['origin_x', 'origin_y', 'origin_z'].map(at), t: tensor('T', true), l: tensor('L', true), s: tensor('S', false), ranges }
    if ([...g.origin, ...g.t, ...g.l, ...g.s].every(Number.isFinite)) out.push(g)
  }
  return out
}

/** Ligand and ion names by residue code: the entity list's names, else the component list's. */
function readHetNames(loops: Map<string, Loop>): Record<string, string> {
  const out: Record<string, string> = {}
  const sources: [string, string][] = [
    ['_chem_comp', 'id'],
    ['_pdbx_entity_nonpoly', 'comp_id'],
  ]
  for (const [category, idField] of sources) {
    const loop = loops.get(category)
    const cId = column(loop, idField)
    const cName = column(loop, 'name')
    if (!loop || cId < 0 || cName < 0) continue
    for (const r of loop.rows) if (r[cName] && r[cName] !== '.' && r[cName] !== '?') out[r[cId]] = r[cName]
  }
  return out
}

function readAssemblies(loops: Map<string, Loop>, labelToAuth: Map<string, string>): Assembly[] {
  const gen = loops.get('_pdbx_struct_assembly_gen')
  const opers = loops.get('_pdbx_struct_oper_list')
  if (!gen || !opers) return []
  const ops = new Map<string, number[]>()
  const oc = (n: string) => column(opers, n)
  const cId = oc('id')
  const names = ['matrix[1][1]', 'matrix[1][2]', 'matrix[1][3]', 'vector[1]', 'matrix[2][1]', 'matrix[2][2]', 'matrix[2][3]', 'vector[2]', 'matrix[3][1]', 'matrix[3][2]', 'matrix[3][3]', 'vector[3]'].map(oc)
  if (names.some((c) => c < 0)) return []
  for (const r of opers.rows) ops.set(r[cId], names.map((c) => parseFloat(r[c])))
  const cAsm = column(gen, 'assembly_id')
  const cExpr = column(gen, 'oper_expression')
  const cList = column(gen, 'asym_id_list')
  const byId = new Map<string, Assembly>()
  // Chains are drawn by author id, which can hold several label chains (a protein and its ligands). Rows that list
  // label chains of one author chain with the same operators would copy it twice; each author chain is taken once
  // per operator expression.
  const taken = new Set<string>()
  for (const r of gen.rows) {
    const asmId = r[cAsm]
    let asm = byId.get(asmId)
    if (!asm) byId.set(asmId, (asm = { id: asmId, groups: [] }))
    const expr = r[cExpr].replace(/\s+/g, '')
    const chains = [...new Set(r[cList].split(',').map((s) => labelToAuth.get(s.trim()) ?? s.trim()))].filter((c) => {
      const key = `${asmId}|${c}|${expr}`
      if (taken.has(key)) return false
      taken.add(key)
      return true
    })
    if (!chains.length) continue
    const matrices = expandOperators(r[cExpr], ops)
    if (matrices.length) asm.groups.push({ chains, operators: matrices })
  }
  // Each assembly's description: a virus's "icosahedral pentamer", or for most entries only who defined it, when its
  // size ("dimeric") says more.
  const about = loops.get('_pdbx_struct_assembly')
  const aId = column(about, 'id')
  const aDetails = column(about, 'details')
  const aSize = column(about, 'oligomeric_details')
  if (about && aId >= 0)
    for (const r of about.rows) {
      const asm = byId.get(r[aId])
      if (!asm) continue
      const details = aDetails >= 0 && !blank(r[aDetails]) && !/^(author|software|author_and_software)_defined_assembly$/i.test(r[aDetails]) ? r[aDetails] : ''
      const size = aSize >= 0 && !blank(r[aSize]) ? r[aSize].toLowerCase() : ''
      if (details || size) asm.name = details || size
    }
  return [...byId.values()].filter((a) => a.groups.length)
}

/** "1", "1,2,5", "(1-60)", "(1-60)(61)" (a product, applied right to left) into 3 x 4 matrices. */
export function expandOperators(expr: string, ops: Map<string, number[]>): number[][] {
  const groups = expr.includes('(') ? [...expr.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]) : [expr]
  const lists = groups.map((g) =>
    g.split(',').flatMap((part) => {
      const [a, b] = part.split('-').map((s) => s.trim())
      if (b !== undefined && /^\d+$/.test(a) && /^\d+$/.test(b)) {
        const out: string[] = []
        for (let k = Number(a); k <= Number(b); k++) out.push(String(k))
        return out
      }
      return [part.trim()]
    }),
  )
  let result: number[][] = [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]]
  for (let gi = lists.length - 1; gi >= 0; gi--) {
    const next: number[][] = []
    for (const id of lists[gi]) {
      const m = ops.get(id)
      if (!m) continue
      for (const r of result) next.push(compose(m, r))
    }
    result = next
  }
  return result
}

/** a after b, both 3 x 4 row-major affine matrices. */
function compose(a: number[], b: number[]): number[] {
  const out = new Array<number>(12)
  for (let row = 0; row < 3; row++) {
    for (let c = 0; c < 4; c++) {
      let v = c === 3 ? a[row * 4 + 3] : 0
      for (let k = 0; k < 3; k++) v += a[row * 4 + k] * b[k * 4 + c]
      out[row * 4 + c] = v
    }
  }
  return out
}

/**
 * The id a file's name gives, for a file that names none itself (OPM writes XXXX): the PDB ID it starts with
 * ("1c3w-opm.pdb" is 1C3W), else the name as written ("bR trimer.pdb" stays "bR trimer", not "BR TRIMER").
 */
export function idFromFileName(name: string): string {
  const stem = name.replace(/\.(gz|bz2|zip)$/i, '').replace(/\.[^.]+$/, '').trim()
  // A letter among the four, so a name such as "2024 run" isn't read as an id.
  const m = /^([1-9][a-z0-9]{3})(?![a-z0-9])/i.exec(stem)
  return m && /[a-z]/i.test(m[1]) ? m[1].toUpperCase() : stem
}

/** Reads a PDB or mmCIF file, deciding by its contents (an mmCIF file starts with data_). */
export function parseStructure(text: string, name = ''): Structure {
  const head = text.slice(0, 2000)
  const id = idFromFileName(name)
  if (/^\s*data_/m.test(head) || /\.cif$/i.test(name)) return parseMmcif(text, id)
  return parsePdb(text, id)
}
