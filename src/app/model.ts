// What the panels show about a molecule, worked out once per file: its parts (molecules and chains), the legend,
// the text shown on hover, and its size along its own axes. Plain TypeScript, so it can be tested.
import type { Fill } from '../illustrate/recipe'
import { buildDrawList, hsvToRgb, type Appearance, type Colours, type DrawList } from '../molecule/appearance'
import type { RGB } from '../molecule/colour'
import { HIGHLIGHT_SATURATION, highlightLabel, MUTED, type Emphasis } from '../molecule/highlight'
import { knownLigand } from '../molecule/palette'
import { tidyName } from '../molecule/pdb'
import { DETERGENTS, KIND, KIND_NAMES, type Structure } from '../molecule/structure'

export interface ChainInfo {
  index: number
  id: string
  entity: number
  /** Protein or nucleic acid atoms: a chain without them is only ligands, ions or water. */
  polymer: number
  atoms: number
  /** Atoms per kind (protein, nucleic acid, ligand, ion, water, lipid). */
  kinds: number[]
  /** Hydrogen atoms per kind. */
  hydrogens: number[]
}

export interface MoleculeInfo {
  title: string
  chains: ChainInfo[]
  /**
   * Molecules (entities) with polymer chains, in file order, with their chains. Two molecules of one name are told
   * apart by their chains ("DNA, chain I"); `base` is the name without them, for rows that name the chain anyway.
   */
  entities: { index: number; name: string; chains: ChainInfo[]; base: string }[]
  ligands: string[]
  /** Lipid and detergent codes. */
  lipids: string[]
  ions: string[]
  water: number
  hydrogens: number
  /** Atoms per kind. */
  kinds: number[]
}

export function describeMolecule(s: Structure): MoleculeInfo {
  const zeros = () => KIND_NAMES.map(() => 0)
  const chains: ChainInfo[] = s.chains.map((c, index) => ({ index, id: c.id, entity: c.entity, polymer: 0, atoms: 0, kinds: zeros(), hydrogens: zeros() }))
  const kinds = zeros()
  const ligands = new Set<string>()
  const lipids = new Set<string>()
  const ions = new Set<string>()
  let hydrogens = 0
  const hIndex = new Set(s.elements.flatMap((e, i) => (e === 'H' || e === 'D' ? [i] : [])))
  for (let i = 0; i < s.atomCount; i++) {
    const c = chains[s.chain[i]]
    const k = s.kind[i]
    c.atoms++
    c.kinds[k]++
    kinds[k]++
    if (k === KIND.protein || k === KIND.nucleic) c.polymer++
    else if (k === KIND.ligand) ligands.add(s.resNames[s.resName[i]])
    else if (k === KIND.lipid) lipids.add(s.resNames[s.resName[i]])
    // Ions by element symbol (Zn, Ca), not residue code: "CA" would read as an alpha carbon.
    else if (k === KIND.ion) ions.add(s.elements[s.element[i]])
    if (hIndex.has(s.element[i])) {
      hydrogens++
      c.hydrogens[k]++
    }
  }
  const entities: MoleculeInfo['entities'] = []
  for (const c of chains) {
    if (!c.polymer) continue
    let e = entities.find((x) => x.index === c.entity)
    if (!e) {
      const name = shortName(tidyName(s.entities[c.entity]?.name || (c.kinds[KIND.nucleic] && !c.kinds[KIND.protein] ? 'Nucleic acid' : 'Protein')))
      e = { index: c.entity, name, chains: [], base: name }
      entities.push(e)
    }
    e.chains.push(c)
  }
  // Two molecules with one name (the two strands of a DNA duplex, both "DNA") are told apart by their chains.
  const uses = new Map<string, number>()
  for (const e of entities) uses.set(e.name, (uses.get(e.name) ?? 0) + 1)
  for (const e of entities) if (uses.get(e.name)! > 1) e.name = `${e.name}, chain${e.chains.length > 1 ? 's' : ''} ${chainList(e.chains.map((c) => c.id))}`
  // Without a title, the molecules' names, each once ("DNA", not "DNA, chain I, DNA, chain J").
  const title = tidyName(s.title) || [...new Set(entities.map((e) => e.base))].join(', ') || s.id
  return { title, chains, entities, ligands: [...ligands].sort(), lipids: [...lipids].sort(), ions: [...ions].sort(), water: kinds[KIND.water], hydrogens, kinds }
}

/**
 * A nucleic acid named by its sequence, "DNA (5'-D(*CP*GP*CP*G)-3')" or "DNA (5'(ATCAATATCC…)3')", is named
 * "DNA" or "RNA": a 147-base sequence can't sit in a legend. Other names are kept.
 */
export function shortName(name: string): string {
  const m = /^(DNA|RNA)\b\s*\(?\s*5'/i.exec(name)
  if (m) return m[1].toUpperCase()
  const bare = /^5'-?\s*([DR])\s*\(/i.exec(name)
  if (bare) return bare[1].toUpperCase() === 'D' ? 'DNA' : 'RNA'
  return name
}

export const hex = (rgb: RGB) => '#' + rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')

/** The colour a molecule or chain is drawn in (its non-carbon atoms), as #rrggbb. */
export function partColor(colours: Colours, chainIndex: number): string {
  return hex(colours.chain[chainIndex])
}

export function hueColor(hue: number, saturation: number): string {
  return hex(hsvToRgb(hue, saturation, 1))
}

/** The grey of every element without a colour of its own, as `appearance` draws it (0.8). */
const OTHER_ELEMENT = '#cccccc'

const ELEMENT_LEGEND: [string, string, string][] = [
  ['C', 'Carbon', '#ebebe6'],
  ['N', 'Nitrogen', '#809eff'],
  ['O', 'Oxygen', '#ff7373'],
  ['S', 'Sulfur', '#ffdb59'],
  ['P', 'Phosphorus', '#ff9e4d'],
]

/**
 * The legend: what each colour in the picture is, for what is shown. Highlighted residues follow: by number when
 * they have balloons, by name when they have no callout (a note or label already names them on the drawing).
 */
export function legendRows(s: Structure, info: MoleculeInfo, a: Appearance, emphasis?: Emphasis, fill: Fill = 'colour', colours: Colours = buildDrawList(s, a).colours): LegendRow[] {
  // A white fill shows no colour but the highlights', so only they need a key.
  const rows = fill === 'white' ? [] : baseRows(s, info, a, colours)
  if (!emphasis) return rows
  // Muted colours, as drawn: paler toward white.
  if (emphasis.mute)
    for (const r of rows)
      r.colors = r.colors.map((c) => {
        const v = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16) / 255)
        return hex([1 - (1 - v[0]) * MUTED, 1 - (1 - v[1]) * MUTED, 1 - (1 - v[2]) * MUTED])
      })
  let number = 0
  for (const h of emphasis.highlights) {
    const colors = [hueColor(h.hue, HIGHLIGHT_SATURATION)]
    if (h.callout) number++
    if (h.callout && emphasis.style === 'balloon') rows.push({ name: highlightLabel(s, h), colors, number })
    else if (!h.callout) rows.push({ name: highlightLabel(s, h), colors })
  }
  return rows
}

function baseRows(s: Structure, info: MoleculeInfo, a: Appearance, colours: Colours): LegendRow[] {
  const rows: LegendRow[] = []
  const shown = (c: ChainInfo) => !a.hiddenChains.includes(c.id)
  if (a.colorBy === 'element') {
    // The elements of the atoms drawn: the five with colours of their own, hydrogen when shown, then the rest, which
    // share one grey, named so the legend covers every colour (1T64's zinc and calcium).
    const kindShown = [true, true, a.showLigands, a.showIons, a.showWater, a.showLipids]
    const hidden = new Set(a.hiddenChains)
    const present = new Set<string>()
    for (let i = 0; i < s.atomCount; i++) if (kindShown[s.kind[i]] && !hidden.has(s.chains[s.chain[i]].id)) present.add(s.elements[s.element[i]])
    for (const [sym, name, color] of ELEMENT_LEGEND) if (present.has(sym)) rows.push({ name, colors: [color] })
    if (a.showHydrogen && (present.has('H') || present.has('D'))) rows.push({ name: 'Hydrogen', colors: ['#ffffff'] })
    const rest = [...present].filter((e) => e !== 'H' && e !== 'D' && !ELEMENT_LEGEND.some(([sym]) => sym === e)).sort()
    if (rest.length) rows.push({ name: `Other element${rest.length > 1 ? 's' : ''} ${listNames(rest)}`, colors: [OTHER_ELEMENT] })
    return rows
  }
  if (a.colorBy === 'single') {
    // Named for what is shown: the molecule if there is one, else the kinds of polymer (4HHB is two proteins).
    const visible = info.entities.filter((e) => e.chains.some(shown))
    const has = (k: number) => visible.some((e) => e.chains.some((c) => shown(c) && c.kinds[k] > 0))
    const name = visible.length === 1 ? visible[0].name : !has(KIND.nucleic) ? 'Proteins' : !has(KIND.protein) ? 'Nucleic acids' : 'Protein and nucleic acid'
    const first = visible[0]?.chains.find(shown)
    if (first) rows.push({ name, colors: [partColor(colours, first.index)] })
  } else if (a.colorBy === 'chain') {
    // One row per molecule, with a swatch for each of its chains, so a complex of 21 chains keeps a short legend.
    for (const e of info.entities) {
      const visible = e.chains.filter(shown)
      if (!visible.length) continue
      const ids = visible.map((c) => c.id)
      rows.push({
        name: `${e.base}, chain${ids.length > 1 ? 's' : ''} ${chainList(ids)}`,
        short: ids.length > 1 ? `${e.base}, ${ids.length} chains` : undefined,
        colors: visible.map((c) => partColor(colours, c.index)),
      })
    }
  } else {
    for (const e of info.entities) {
      const visible = e.chains.filter(shown)
      if (visible.length) rows.push({ name: e.name, colors: [partColor(colours, visible[0].index)] })
    }
  }
  if (a.showLigands && info.ligands.length) {
    // Ligands with a colour of their own (haem red, chlorophyll green) get a row each; the rest share the accent.
    const own = info.ligands.filter((c) => colours.known.has(c))
    const rest = info.ligands.filter((c) => !colours.known.has(c))
    const named = new Map<string, string[]>()
    for (const c of own) named.set(knownLigand(c)!.name, [...(named.get(knownLigand(c)!.name) ?? []), c])
    for (const [name, codes] of named) rows.push({ name: `${name} (${codes.join(', ')})`, colors: [hex(colours.known.get(codes[0])!.other)] })
    if (rest.length) rows.push({ name: ligandRow(s, rest), colors: [hex(colours.ligand)] })
  }
  if (a.showLipids && info.lipids.length) rows.push({ name: lipidRow(s, info.lipids), colors: [hex(colours.lipid)] })
  if (a.showIons && info.ions.length) rows.push({ name: `Ion${info.ions.length > 1 ? 's' : ''} ${listNames(info.ions)}`, colors: [hex(colours.ion)] })
  if (a.showWater && info.water) rows.push({ name: 'Water', colors: ['#b8cce6'] })
  return rows
}

export interface LegendRow {
  name: string
  /** The name for a sheet too narrow for it: the chains counted, not listed ("Histone H4, 12 chains"). */
  short?: string
  /** One swatch, or one per chain when chains have their own colours. */
  colors: string[]
  /** A callout's balloon number, drawn before the swatch. */
  number?: number
}

/** A chain's ID as shown: simulation files often leave it blank. */
export const chainName = (id: string) => id.trim() || '–'

/** "A–N" for a run of single-letter chains in order, else "A, C, F". */
export function chainList(ids: string[]): string {
  const run = ids.length > 2 && ids.every((id, i) => id.length === 1 && (i === 0 || id.charCodeAt(0) === ids[i - 1].charCodeAt(0) + 1))
  return run ? `${ids[0]}–${ids[ids.length - 1]}` : ids.map(chainName).join(', ')
}

/** A ligand or ion's name as the file gives it, tidied ("TRICHOSTATIN A" → "Trichostatin A"), or '' if it gives none. */
export function hetName(s: Structure, code: string): string {
  const name = s.hetNames[code]
  return name ? tidyName(name) : ''
}

/**
 * The ligand legend row: the names the file gives, with their codes, when they are short enough for a figure legend
 * ("Trichostatin A (TSN)"), else the codes ("Ligands SO4, U5P").
 */
function ligandRow(s: Structure, codes: string[]): string {
  const named = codes.map((c) => {
    const n = hetName(s, c)
    return n && n.length <= 32 ? `${n} (${c})` : ''
  })
  const text = named.join(', ')
  return named.every(Boolean) && text.length <= 40 ? text : `Ligand${codes.length > 1 ? 's' : ''} ${listNames(codes)}`
}

/** "Lipids CLR, OLC", "Detergent LMT", or "Lipids and detergents" for a mix, with names when they are short. */
function lipidRow(s: Structure, codes: string[]): string {
  const named = codes.map((c) => {
    const n = hetName(s, c)
    return n && n.length <= 32 ? `${n} (${c})` : ''
  })
  const text = named.join(', ')
  if (named.every(Boolean) && text.length <= 40) return text
  const detergents = codes.filter((c) => DETERGENTS.has(c)).length
  const plural = codes.length > 1 ? 's' : ''
  const word = detergents === codes.length ? `Detergent${plural}` : detergents ? 'Lipids and detergents' : `Lipid${plural}`
  return `${word} ${listNames(codes)}`
}

function listNames(names: string[]) {
  return names.length > 4 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : names.join(', ')
}

/** What the pointer is over: residue, atom, chain and molecule. */
export function describeSphere(s: Structure, info: MoleculeInfo, list: DrawList, sphere: number, copies: number): string | null {
  if (sphere < 0 || sphere >= list.count) return null
  const i = list.atom[sphere]
  const chain = s.chains[s.chain[i]]
  const res = s.resNames[s.resName[i]]
  const atom = s.atomNames[s.atomName[i]]
  const kind = s.kind[i]
  const entity = info.entities.find((e) => e.index === chain.entity)
  const het = kind === KIND.ligand || kind === KIND.ion || kind === KIND.lipid ? hetName(s, res) : ''
  const what =
    kind === KIND.ligand ? het || 'ligand' : kind === KIND.lipid ? het || (DETERGENTS.has(res) ? 'detergent' : 'lipid') : kind === KIND.ion ? '' : kind === KIND.water ? 'water' : entity?.name ?? ''
  const copy = copies > 1 ? ` · copy ${list.copy[sphere] + 1} of ${copies}` : ''
  const ins = s.insCode[i] ? String.fromCharCode(s.insCode[i]) : ''
  // An ion is one atom named like its residue ("CA 389 CA" reads like an alpha carbon): name it instead.
  const head = kind === KIND.ion ? `${het || `${res} ion`} ${s.resSeq[i]}${ins}` : `${res} ${s.resSeq[i]}${ins} ${atom}`
  return [head, `chain ${chainName(chain.id)}`, what].filter(Boolean).join(' · ') + copy
}

/** Length, width and depth of what is drawn, along its own axes (longest first), spheres included, in Å. */
export function extents(list: DrawList, axes: number[][]): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0]
  for (let k = 0; k < 3; k++) {
    const [ax, ay, az] = axes[k]
    let lo = Infinity
    let hi = -Infinity
    for (let i = 0; i < list.count; i++) {
      const d = ax * list.position[i * 3] + ay * list.position[i * 3 + 1] + az * list.position[i * 3 + 2]
      if (d - list.radius[i] < lo) lo = d - list.radius[i]
      if (d + list.radius[i] > hi) hi = d + list.radius[i]
    }
    out[k] = list.count ? hi - lo : 0
  }
  return out
}

/** How many spheres a set of choices would draw, so a huge assembly can be refused before memory runs out. */
export function countSpheres(s: Structure, info: MoleculeInfo, a: Appearance): number {
  const asm = a.assembly ? s.assemblies.find((x) => x.id === a.assembly) : undefined
  const copies = new Map<string, number>()
  if (asm) for (const g of asm.groups) for (const c of g.chains) copies.set(c, (copies.get(c) ?? 0) + g.operators.length)
  const shown = [true, true, a.showLigands, a.showIons, a.showWater, a.showLipids]
  let total = 0
  for (const c of info.chains) {
    if (a.hiddenChains.includes(c.id)) continue
    const atoms = c.kinds.reduce((sum, n, k) => sum + (shown[k] ? n - (a.showHydrogen ? 0 : c.hydrogens[k]) : 0), 0)
    total += atoms * (asm ? (copies.get(c.id) ?? 0) : 1)
  }
  return total
}

/**
 * What the view does when the molecule it shows is drawn again. A new molecule takes its first view; another assembly
 * is another shape (60 copies seen from the old camera fill the stage with one wall of atoms), so it is fitted again
 * at the same turn; anything else (a chain hidden, a colour) keeps the view, following the centre.
 */
export function redrawView(prev: { serial: number; assembly: string } | null, next: { serial: number; assembly: string }): 'first' | 'fit' | 'follow' {
  if (!prev || prev.serial !== next.serial) return 'first'
  return prev.assembly !== next.assembly ? 'fit' : 'follow'
}

/** Copies a biological assembly makes of its largest group, for the assembly menu. */
export function assemblyCopies(asm: Structure['assemblies'][number]): number {
  return asm.groups.reduce((m, g) => Math.max(m, g.operators.length), 0)
}

/**
 * An assembly in the menu: its number, what the file calls it, and the copies it makes, or for one copy the chains it
 * keeps, so two assemblies of one size are told apart ("Assembly 2 · monomeric · chain B").
 */
export function assemblyLabel(asm: Structure['assemblies'][number]): string {
  const n = assemblyCopies(asm)
  const chains = [...new Set(asm.groups.flatMap((g) => g.chains))]
  const what = n > 1 ? `${n} copies` : chains.length > 4 ? `${chains.length} chains` : `chain${chains.length > 1 ? 's' : ''} ${chainList(chains)}`
  return [`Assembly ${asm.id}`, asm.name, what].filter(Boolean).join(' · ')
}
