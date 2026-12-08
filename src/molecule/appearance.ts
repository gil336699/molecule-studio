// Turns a structure into what the renderer draws: one sphere per visible atom, with its flat colour, radius,
// subunit (for subunit outlines) and residue number (for residue outlines). Copies of a biological assembly
// are expanded here.
//
// Colours follow the rule measured on the reference picture, PDB-101's HDAC plate in Goodsell's style: each
// molecule has one hue, its non-carbon atoms at 60 % saturation and full value, its carbon atoms a little lighter
// (saturation x 0.8). The HDAC8 in the plate measures (100, 124, 252) and (130, 156, 252), which this rule gives
// within 3 levels.
import { HIGHLIGHT_SATURATION, highlightOfAtoms, MUTED, type Emphasis } from './highlight'
import type { Membrane } from './membrane'
import type { RepGeometry, RepKind } from './representation'
import { BEAD_RADIUS, KIND, type Structure } from './structure'

export type ColorBy = 'molecule' | 'chain' | 'single' | 'element'

export interface Appearance {
  colorBy: ColorBy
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
  hues: DEFAULT_HUES,
  hueOverrides: {},
  singleHue: 230,
  saturation: 0.6,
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

export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hh = (((h % 360) + 360) % 360) / 60
  const c = v * s
  const x = c * (1 - Math.abs((hh % 2) - 1))
  const m = v - c
  const [r, g, b] =
    hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x]
  return [r + m, g + m, b + m]
}

/** Element colours in the same pastel family, for "Colour by element". */
const ELEMENT_COLORS: Record<string, [number, number, number]> = {
  C: [0.92, 0.92, 0.9],
  N: [0.5, 0.62, 1],
  O: [1, 0.45, 0.45],
  S: [1, 0.86, 0.35],
  P: [1, 0.62, 0.3],
  H: [1, 1, 1],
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
}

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

  // Colours per chain, per carbon or not.
  const chainColor = s.chains.map((_, ci) => {
    const hue = groupHue(s, a, ci)
    return {
      other: hsvToRgb(hue, a.saturation, 1),
      carbon: hsvToRgb(hue, a.saturation * a.carbonSaturation, 1),
    }
  })
  const ligand = { other: hsvToRgb(a.ligandHue, a.saturation, 1), carbon: hsvToRgb(a.ligandHue, a.saturation * a.carbonSaturation, 1) }
  const lipid = { other: hsvToRgb(a.lipidHue, a.lipidSaturation, 1), carbon: hsvToRgb(a.lipidHue, a.lipidSaturation * a.lipidCarbon, 1) }
  const ion = hsvToRgb(a.ionHue, 0.85, 1)
  const water: [number, number, number] = [0.72, 0.8, 0.9]
  const carbonIndex = s.elements.indexOf('C')
  const marked = emphasis && emphasis.highlights.length ? highlightOfAtoms(s, emphasis.highlights) : null
  const marks = (emphasis?.highlights ?? []).map((h) => ({
    other: hsvToRgb(h.hue, HIGHLIGHT_SATURATION, 1),
    carbon: hsvToRgb(h.hue, HIGHLIGHT_SATURATION * a.carbonSaturation, 1),
  }))
  // Paler toward white: for colours of full value this is the same hue at a fraction of the saturation.
  const pale = (c: [number, number, number]): [number, number, number] => [1 - (1 - c[0]) * MUTED, 1 - (1 - c[1]) * MUTED, 1 - (1 - c[2]) * MUTED]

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
    const k = s.kind[i]
    const isC = s.element[i] === carbonIndex
    let rgb: [number, number, number]
    if (a.colorBy === 'element') rgb = ELEMENT_COLORS[s.elements[s.element[i]]] ?? [0.8, 0.8, 0.8]
    else if (k === KIND.ligand) rgb = isC ? ligand.carbon : ligand.other
    else if (k === KIND.lipid) rgb = isC ? lipid.carbon : lipid.other
    else if (k === KIND.ion) rgb = ion
    else if (k === KIND.water) rgb = water
    else rgb = isC ? chainColor[ci].carbon : chainColor[ci].other
    if (marked && marked[i] >= 0) rgb = isC ? marks[marked[i]].carbon : marks[marked[i]].other
    else if (emphasis?.mute) rgb = pale(rgb)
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
      color[j * 4] = Math.round(rgb[0] * 255)
      color[j * 4 + 1] = Math.round(rgb[1] * 255)
      color[j * 4 + 2] = Math.round(rgb[2] * 255)
      color[j * 4 + 3] = 255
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
  return { count, position, radius, color, spot, subunit, residue, atom, copy, center, extent, subunits, membrane, ...cutaway }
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
