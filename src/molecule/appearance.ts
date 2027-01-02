// Turns a structure into what the renderer draws: one sphere per visible atom, with its flat colour, radius,
// subunit (for subunit outlines) and residue number (for residue outlines). Copies of a biological assembly
// are expanded here.
//
// Colours come from the colour system (see palette): Goodsell's roles, families and tints, chosen so that parts
// which touch stay apart. Projects from before 0.5.0 keep the earlier colours ('classic'): one of 12 hues per
// molecule in the order of the file, at 60 % saturation, as measured on PDB-101's HDAC plate.
import { difference, hsvToRgb, type RGB } from './colour'
import { sceneOf } from './contacts'
import { HIGHLIGHT_SATURATION, highlightOfAtoms, MUTED, type Emphasis } from './highlight'
import type { Membrane } from './membrane'
import { carbonOf, FAMILIES, fromTenths, judge, parseTenths, RULES, solve, tenthsKey, tone, type Check, type Palette, type Scene, type Tenths } from './palette'
import type { RepGeometry, RepKind } from './representation'
import { BEAD_RADIUS, KIND, type Structure } from './structure'

export { hsvToRgb }

export type ColorBy = 'molecule' | 'chain' | 'single' | 'element'
/** 'roles': Goodsell's roles, checked against what touches; 'classic': the 12 hues of 0.4, in file order. */
export type PaletteKind = 'roles' | 'classic'

export interface Appearance {
  colorBy: ColorBy
  palette: PaletteKind
  /**
   * Colours chosen by hand for the roles system, as Illustrate's tenths ("5,6,10") at saturation 0.5: per molecule
   * ("entity:0") or chain ("chain:A"), and "single", "ligand", "ion". White and grey draw a part as context.
   */
  picks: Record<string, string>
  /** Hues in degrees for molecules (or chains), in order of use. */
  hues: number[]
  /** Per molecule (entity) index or chain id, a hue chosen by hand. */
  hueOverrides: Record<string, number>
  singleHue: number
  saturation: number
  /** Carbon saturation, as a share of the others'. 0.8 makes carbon a little lighter. */
  carbonSaturation: number
  ligandHue: number
  ionHue: number
  lipidHue: number
  /** Lipids are drawn paler than proteins, so a membrane stays behind the molecules it holds. */
  lipidSaturation: number
  /** Lipid carbon saturation, as a share of the lipid's: low values draw white tails under coloured heads. */
  lipidCarbon: number
  showWater: boolean
  showHydrogen: boolean
  showLigands: boolean
  showIons: boolean
  showLipids: boolean
  /**
   * For a protein in a bilayer: take away the lipids in front of the protein's middle, as a cutaway drawing does, so
   * the protein shows in its membrane. Whole lipids go, so there are no cut faces; the cut turns with the view.
   */
  cutaway: boolean
  /** Chains left out of the picture, by id. */
  hiddenChains: string[]
  /** Biological assembly to build, or '' for the atoms as written in the file. */
  assembly: string
  radiusScale: number
  /** How the protein and nucleic acid are drawn (see molecule/representation). Spacefill is Goodsell's. */
  representation: RepKind
}

/** Goodsell-style hues, ordered so neighbours in the list contrast. Green (120) is kept for ligands. */
export const DEFAULT_HUES = [230, 28, 352, 50, 190, 272, 12, 205, 75, 312, 165, 40]

export const DEFAULT_APPEARANCE: Appearance = {
  colorBy: 'molecule',
  palette: 'roles',
  picks: {},
  hues: DEFAULT_HUES,
  hueOverrides: {},
  singleHue: 230,
  saturation: 0.5,
  carbonSaturation: 0.8,
  ligandHue: 120,
  ionHue: 48,
  lipidHue: 45,
  lipidSaturation: 0.3,
  lipidCarbon: 0.8,
  showWater: false,
  showHydrogen: false,
  showLigands: true,
  showIons: true,
  showLipids: true,
  cutaway: true,
  hiddenChains: [],
  assembly: '',
  radiusScale: 1,
  representation: 'spacefill',
}

/**
 * Radii in Å. Illustrate's usual ones are carbon 1.6, sulfur 1.8 and the rest 1.5, with hydrogens left out. Here
 * phosphorus is 1.8 like sulfur, selenium 1.9, and hydrogens, when the user shows them, 1.1.
 */
export function radiusOf(element: string): number {
  switch (element) {
    case 'C':
      return 1.6
    case 'S':
    case 'P':
      return 1.8
    case 'Se':
    case 'SE':
      return 1.9
    case 'H':
    case 'D':
      return 1.1
    default:
      return 1.5
  }
}

/** Element colours in the same pastel family, for "Colour by element". */
const ELEMENT_COLORS: Record<string, [number, number, number]> = {
  C: [0.92, 0.92, 0.9],
  N: [0.5, 0.62, 1],
  O: [1, 0.45, 0.45],
  S: [1, 0.86, 0.35],
  P: [1, 0.62, 0.3],
  H: [1, 1, 1],
  D: [1, 1, 1],
}

export interface DrawList {
  count: number
  /** xyz per sphere, in Å, centred on the drawn atoms' bounding box. */
  position: Float32Array
  radius: Float32Array
  /** rgba per sphere, 0-255. */
  color: Uint8Array
  /** 1 per sphere of a highlighted residue, which keeps its colour when the look's fill is white; absent: none. */
  spot?: Uint8Array
  /** Subunit per sphere, from 1 (0 is the background). A chain in each assembly copy is its own subunit. */
  subunit: Float32Array
  residue: Float32Array
  /** Index of the source atom in the structure, for picking. */
  atom: Uint32Array
  /** Copy of the assembly operator per sphere. */
  copy: Uint16Array
  center: [number, number, number]
  /** Radius of a sphere round the centre holding every atom, in Å. */
  extent: number
  /** Per subunit: [chain index, copy]. */
  subunits: [number, number][]
  /** The membrane, moved with the spheres to centre on them; null in an assembly, whose copies are turned. */
  membrane: Membrane | null
  /** The cutaway (see `Appearance.cutaway` and `cutAway` in lib/marks): per sphere, its lipid's middle and 1, or 0s. */
  cut?: Float32Array
  /** The protein's middle, which the cutaway's plane passes through. */
  cutCenter?: [number, number, number]
  /** How the atoms are drawn, when not as spacefill: which spheres show, at what size, and a mesh. */
  rep?: RepGeometry
  /** The colours given, with the checks on them, for the legend, the parts table and the export warning. */
  colours: Colours
}

/** The colours a drawing gets, and how well touching parts are told apart. */
export interface Colours {
  palette: PaletteKind
  /** Per chain (by index): the colour of its non-carbon atoms; carbon is `carbonOf` it. */
  chain: RGB[]
  ligand: RGB
  known: Palette['known']
  ion: RGB
  lipid: RGB
  lipidCarbon: RGB
  /** The parts and which of them touch; `partOfChain` maps chain index to part, -1 for none drawn. */
  scene: Scene
  partOfChain: number[]
  /** Per part: its tint's name ("Blue 2", "White", "Chosen") in the roles system, empty in classic. */
  names: string[]
  checks: Check[]
}

/**
 * The roles system's range of strength: Goodsell's Molecule of the Month pictures, measured on 61 of them, sit
 * between 0.31 and 0.61 (10th to 90th percentile), 0.51 in the middle. Its tints are made for that range.
 */
export const ROLES_STRENGTH = { min: 0.3, max: 0.6 }
/** The strength the roles system draws at: the appearance's, held to its range. */
export const strengthOf = (a: Appearance) => Math.min(ROLES_STRENGTH.max, Math.max(ROLES_STRENGTH.min, a.saturation))

/** Accent strength (ligands, ions): stronger than the parts, as small marks need a bigger difference. */
export const accentStrength = (a: Appearance) => Math.min(0.85, strengthOf(a) + 0.25)

/** The hand pick for a key, read as tenths, or null. */
export const pickOf = (a: Appearance, key: string): Tenths | null => (a.picks[key] ? parseTenths(a.picks[key]) : null)

/** The colours for a drawing, from its geometry (positions with assembly copies) and its appearance. */
export function coloursOf(s: Structure, a: Appearance, g: { count: number; position: Float32Array; atom: Uint32Array }): Colours {
  const { scene, partOfChain } = sceneOf(s, a, g)
  const chain: RGB[] = s.chains.map(() => [1, 1, 1])
  const lipidPick = hsvToRgb(a.lipidHue, a.lipidSaturation, 1)
  // Lipid carbon at its own share of the saturation: low values draw white tails under coloured heads.
  const lipidCarbonOf = (c: RGB) => carbonOf(c, a.lipidCarbon)
  if (a.palette === 'classic' || a.colorBy === 'element') {
    s.chains.forEach((_, ci) => (chain[ci] = hsvToRgb(groupHue(s, a, ci), a.saturation, 1)))
    const colours = scene.parts.map((_, pi) => chain[partOfChain.indexOf(pi)])
    const checks: Check[] = []
    if (a.colorBy !== 'element' && a.colorBy !== 'single')
      for (const k of scene.touches.keys()) {
        const [x, y] = k.split('-').map(Number)
        const d = difference(colours[x], colours[y])
        checks.push({ a: x, b: y, what: 'parts', name: '', d, fails: judge(d, scene.parts[x].group === scene.parts[y].group ? RULES.tint : RULES.touch) })
      }
    return { palette: 'classic', chain, ligand: hsvToRgb(a.ligandHue, a.saturation, 1), known: new Map(), ion: hsvToRgb(a.ionHue, 0.85, 1), lipid: lipidPick, lipidCarbon: lipidCarbonOf(lipidPick), scene, partOfChain, names: scene.parts.map(() => ''), checks }
  }
  const p = solveFor(a, scene)
  partOfChain.forEach((pi, ci) => {
    if (pi >= 0) chain[ci] = p.colours[pi]
  })
  const ionPick = pickOf(a, 'ion')
  const ion = ionPick ? tone(ionPick, accentStrength(a)) : p.ion
  // The default pale yellow gives way to pale grey when a part is yellow; a lipid colour chosen by hand stays.
  const lipid = a.lipidHue === DEFAULT_APPEARANCE.lipidHue && a.lipidSaturation === DEFAULT_APPEARANCE.lipidSaturation ? p.lipid : lipidPick
  const checks = a.colorBy === 'single' ? p.checks.filter((c) => c.what !== 'parts') : p.checks
  return { palette: 'roles', chain, ligand: p.ligand, known: p.known, ion, lipid, lipidCarbon: lipidCarbonOf(lipid), scene, partOfChain, names: p.names, checks }
}

/** The roles system's answer for a scene, with the hand picks of `a` held fixed. */
function solveFor(a: Appearance, scene: Scene): Palette {
  const picks = new Map<number, Tenths>()
  scene.parts.forEach((p, i) => {
    const t = pickOf(a, p.key)
    if (t) picks.set(i, t)
  })
  if (a.colorBy === 'single') {
    const one = pickOf(a, 'single') ?? FAMILIES[0].main
    scene.parts.forEach((_, i) => picks.set(i, one))
  }
  const ligandPick = pickOf(a, 'ligand')
  return solve(scene, { strength: strengthOf(a), picks, ligand: ligandPick ?? undefined })
}

/**
 * What choosing tint `t` for `key` (a part's key, or "ligand") would leave too close, once the parts not chosen by
 * hand have moved round it: the failing checks that involve it, in normal vision or for colour-blind readers.
 */
export function trialPick(a: Appearance, c: Colours, key: string, t: Tenths): Check[] {
  if (c.palette !== 'roles') return []
  const p = solveFor({ ...a, picks: { ...a.picks, [key]: tenthsKey(t) } }, c.scene)
  const pi = c.scene.parts.findIndex((x) => x.key === key)
  const bad = (k: Check) => k.fails.some((f) => f !== 'gray')
  if (key === 'ligand') return p.checks.filter((k) => k.what === 'ligand' && bad(k))
  return pi < 0 || a.colorBy === 'single' ? [] : p.checks.filter((k) => k.what === 'parts' && (k.a === pi || k.b === pi) && bad(k))
}

/** The colours chosen by hand that are drawn now: each palette has its own, and the lipids' hue is in both. */
export function handColours(a: Appearance): number {
  const d = DEFAULT_APPEARANCE
  const lipid = +(a.lipidHue !== d.lipidHue)
  if (a.palette === 'roles') return Object.keys(a.picks).length + lipid
  return Object.keys(a.hueOverrides).length + lipid + +(a.ligandHue !== d.ligandHue) + +(a.ionHue !== d.ionHue) + +(a.colorBy === 'single' && a.singleHue !== d.singleHue)
}

/** Every part's colour as the app gives it, nothing chosen by hand. */
export function resetColours(a: Appearance): Appearance {
  const { singleHue, ligandHue, ionHue, lipidHue } = DEFAULT_APPEARANCE
  return { ...a, hueOverrides: {}, picks: {}, singleHue, ligandHue, ionHue, lipidHue }
}

/**
 * Fix colours: the hand picks to keep, dropping as few as it takes for no failing pair (normal vision or colour-blind)
 * to hold one. Each round drops the pick whose loss leaves the fewest failures, the latest chosen on a tie.
 */
export function fixPicks(a: Appearance, c: Colours): Record<string, string> {
  const picks = { ...a.picks }
  if (c.palette !== 'roles') return picks
  const failing = (p: Record<string, string>) => solveFor({ ...a, picks: p }, c.scene).checks.filter((k) => k.fails.some((f) => f !== 'gray') && (a.colorBy !== 'single' || k.what !== 'parts'))
  const keysIn = (checks: Check[]) => {
    const keys = new Set<string>()
    for (const k of checks) {
      if (k.what === 'ligand') keys.add('ligand')
      for (const pi of [k.a, k.b]) if (pi >= 0) keys.add(c.scene.parts[pi].key)
    }
    return Object.keys(picks).filter((k) => keys.has(k) || (k === 'single' && checks.length > 0))
  }
  for (let round = 0; round < 64; round++) {
    const keys = keysIn(failing(picks)).reverse()
    if (!keys.length) break
    let drop = keys[0]
    let fewest = Infinity
    for (const k of keys) {
      const rest = { ...picks }
      delete rest[k]
      const n = failing(rest).length
      if (n < fewest) {
        fewest = n
        drop = k
      }
    }
    delete picks[drop]
  }
  return picks
}

/** The checks that fail in normal vision or for colour-blind readers; grayscale ones are told apart. */
export function colourProblems(c: Colours): { clashes: Check[]; gray: Check[] } {
  return { clashes: c.checks.filter((k) => k.fails.includes('normal') || k.fails.includes('colour-blind')), gray: c.checks.filter((k) => k.fails.length === 1 && k.fails[0] === 'gray') }
}

export { fromTenths }

/** Hue for each molecule or chain, so the UI can show swatches that match the picture. */
export function groupHue(s: Structure, a: Appearance, chainIndex: number): number {
  const chain = s.chains[chainIndex]
  if (a.colorBy === 'single') return a.singleHue
  if (a.colorBy === 'chain') {
    const o = a.hueOverrides[`chain:${chain.id}`]
    return o ?? a.hues[chainIndex % a.hues.length]
  }
  const o = a.hueOverrides[`entity:${chain.entity}`]
  return o ?? a.hues[chain.entity % a.hues.length]
}

/**
 * `only`, if given, marks the atoms that may show at all (1) before the other rules apply. `emphasis` colours the
 * highlighted residues in their own hues and, if asked, pales the rest.
 */
export function buildDrawList(s: Structure, a: Appearance, only?: Uint8Array, emphasis?: Emphasis): DrawList {
  const n = s.atomCount
  // Which atoms show.
  const keep = new Uint8Array(n)
  const hIndex = new Set<number>()
  s.elements.forEach((e, i) => {
    if (e === 'H' || e === 'D') hIndex.add(i)
  })
  const hiddenChain = s.chains.map((c) => a.hiddenChains.includes(c.id))
  for (let i = 0; i < n; i++) {
    if (only && !only[i]) continue
    if (hiddenChain[s.chain[i]]) continue
    const k = s.kind[i]
    if (k === KIND.water && !a.showWater) continue
    if (k === KIND.ligand && !a.showLigands) continue
    if (k === KIND.ion && !a.showIons) continue
    if (k === KIND.lipid && !a.showLipids) continue
    if (hIndex.has(s.element[i]) && !a.showHydrogen) continue
    keep[i] = 1
  }

  // Assembly copies: for each kept atom, the operators that apply to its chain.
  const asm = a.assembly ? s.assemblies.find((x) => x.id === a.assembly) : undefined
  const chainOps: number[][][] = s.chains.map(() => [])
  if (asm) {
    for (const g of asm.groups) {
      for (const cid of g.chains) {
        const ci = s.chains.findIndex((c) => c.id === cid)
        if (ci >= 0) chainOps[ci].push(...g.operators)
      }
    }
  }
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
  const opsOf = (ci: number) => (asm ? chainOps[ci] : [identity])

  let count = 0
  for (let i = 0; i < n; i++) if (keep[i]) count += opsOf(s.chain[i]).length

  const position = new Float32Array(count * 3)
  const radius = new Float32Array(count)
  const color = new Uint8Array(count * 4)
  const subunit = new Float32Array(count)
  const residue = new Float32Array(count)
  const atom = new Uint32Array(count)
  const copy = new Uint16Array(count)
  const spot = new Uint8Array(count)

  const carbonIndex = s.elements.indexOf('C')
  const marked = emphasis && emphasis.highlights.length ? highlightOfAtoms(s, emphasis.highlights) : null

  const subunitIds = new Map<number, number>()
  const subunits: [number, number][] = []
  const nChains = s.chains.length
  let min = [Infinity, Infinity, Infinity]
  let max = [-Infinity, -Infinity, -Infinity]
  let j = 0
  for (let i = 0; i < n; i++) {
    if (!keep[i]) continue
    const ci = s.chain[i]
    const ops = opsOf(ci)
    const r = (s.coarse ? BEAD_RADIUS : radiusOf(s.elements[s.element[i]])) * a.radiusScale
    for (let c = 0; c < ops.length; c++) {
      const m = ops[c]
      const x0 = s.x[i]
      const y0 = s.y[i]
      const z0 = s.z[i]
      const x = m[0] * x0 + m[1] * y0 + m[2] * z0 + m[3]
      const y = m[4] * x0 + m[5] * y0 + m[6] * z0 + m[7]
      const z = m[8] * x0 + m[9] * y0 + m[10] * z0 + m[11]
      position[j * 3] = x
      position[j * 3 + 1] = y
      position[j * 3 + 2] = z
      if (x < min[0]) min[0] = x
      if (y < min[1]) min[1] = y
      if (z < min[2]) min[2] = z
      if (x > max[0]) max[0] = x
      if (y > max[1]) max[1] = y
      if (z > max[2]) max[2] = z
      radius[j] = r
      if (marked && marked[i] >= 0) spot[j] = 1
      const key = c * nChains + ci
      let sid = subunitIds.get(key)
      if (sid === undefined) {
        sid = subunits.length + 1
        subunitIds.set(key, sid)
        subunits.push([ci, c])
      }
      subunit[j] = sid
      residue[j] = s.residue[i]
      atom[j] = i
      copy[j] = c
      j++
    }
  }
  if (!count) {
    min = [0, 0, 0]
    max = [0, 0, 0]
  }
  // Colours, now that the geometry is known: the colour system needs to know which parts touch.
  const colours = coloursOf(s, a, { count, position, atom })
  paint(s, a, colours, atom, count, color, carbonIndex, marked, emphasis)

  const center: [number, number, number] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
  let extent = 0
  for (let i = 0; i < count; i++) {
    position[i * 3] -= center[0]
    position[i * 3 + 1] -= center[1]
    position[i * 3 + 2] -= center[2]
    const d = Math.hypot(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]) + radius[i]
    if (d > extent) extent = d
  }
  const membrane = s.membrane && !asm ? { ...s.membrane, center: [0, 1, 2].map((k) => s.membrane!.center[k] - center[k]) as [number, number, number] } : null
  const cutaway = a.cutaway && s.membrane?.planes === 'phosphate' ? cutawayOf(s, position, atom, copy, count) : null
  return { count, position, radius, color, spot, subunit, residue, atom, copy, center, extent, subunits, membrane, ...cutaway, colours }
}

/** Writes each sphere's colour: its part's, a known ligand's own, an accent, a highlight's; paler when muted. */
function paint(s: Structure, a: Appearance, c: Colours, atom: Uint32Array, count: number, color: Uint8Array, carbonIndex: number, marked: Int16Array | null, emphasis?: Emphasis) {
  const water: RGB = [0.72, 0.8, 0.9]
  const carbonSat = a.carbonSaturation
  const chainCarbon = c.chain.map((x) => carbonOf(x, carbonSat))
  const ligandCarbon = carbonOf(c.ligand, carbonSat)
  const marks = (emphasis?.highlights ?? []).map((h) => ({ other: hsvToRgb(h.hue, HIGHLIGHT_SATURATION, 1), carbon: hsvToRgb(h.hue, HIGHLIGHT_SATURATION * carbonSat, 1) }))
  // Paler toward white: for colours of full value this is the same hue at a fraction of the saturation.
  const pale = (x: RGB): RGB => [1 - (1 - x[0]) * MUTED, 1 - (1 - x[1]) * MUTED, 1 - (1 - x[2]) * MUTED]
  for (let j = 0; j < count; j++) {
    const i = atom[j]
    const k = s.kind[i]
    const isC = s.element[i] === carbonIndex
    let rgb: RGB
    if (a.colorBy === 'element') rgb = ELEMENT_COLORS[s.elements[s.element[i]]] ?? [0.8, 0.8, 0.8]
    else if (k === KIND.ligand) {
      const own = c.known.get(s.resNames[s.resName[i]])
      if (own) rgb = own.metal && s.elements[s.element[i]].toUpperCase() === own.metal.element ? own.metal.colour : isC ? own.carbon : own.other
      else rgb = isC ? ligandCarbon : c.ligand
    } else if (k === KIND.lipid) rgb = isC ? c.lipidCarbon : c.lipid
    else if (k === KIND.ion) rgb = c.ion
    else if (k === KIND.water) rgb = water
    else rgb = isC ? chainCarbon[s.chain[i]] : c.chain[s.chain[i]]
    if (marked && marked[i] >= 0) rgb = isC ? marks[marked[i]].carbon : marks[marked[i]].other
    else if (emphasis?.mute) rgb = pale(rgb)
    color[j * 4] = Math.round(rgb[0] * 255)
    color[j * 4 + 1] = Math.round(rgb[1] * 255)
    color[j * 4 + 2] = Math.round(rgb[2] * 255)
    color[j * 4 + 3] = 255
  }
}

/**
 * The cutaway for a protein in a bilayer: each lipid sphere gets its lipid's middle (one lipid in one assembly copy),
 * and the plane passes through the protein's middle. Null without both lipids and a polymer.
 */
function cutawayOf(s: Structure, position: Float32Array, atom: Uint32Array, copy: Uint16Array, count: number): { cut: Float32Array; cutCenter: [number, number, number] } | null {
  const sums = new Map<number, number[]>()
  const middle = [0, 0, 0, 0]
  for (let i = 0; i < count; i++) {
    const k = s.kind[atom[i]]
    if (k <= KIND.nucleic) {
      for (let c = 0; c < 3; c++) middle[c] += position[i * 3 + c]
      middle[3]++
    } else if (k === KIND.lipid) {
      const key = s.residue[atom[i]] * 65536 + copy[i]
      const t = sums.get(key) ?? [0, 0, 0, 0]
      for (let c = 0; c < 3; c++) t[c] += position[i * 3 + c]
      t[3]++
      sums.set(key, t)
    }
  }
  if (!middle[3] || !sums.size) return null
  const cut = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    if (s.kind[atom[i]] !== KIND.lipid) continue
    const t = sums.get(s.residue[atom[i]] * 65536 + copy[i])!
    cut[i * 4] = t[0] / t[3]
    cut[i * 4 + 1] = t[1] / t[3]
    cut[i * 4 + 2] = t[2] / t[3]
    cut[i * 4 + 3] = 1
  }
  return { cut, cutCenter: [middle[0] / middle[3], middle[1] / middle[3], middle[2] / middle[3]] }
}
