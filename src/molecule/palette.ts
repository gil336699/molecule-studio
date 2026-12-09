// The colour system, after Goodsell's Molecule of the Month pictures (61 measured, issues 5 to 310):
//
// - Colours are Illustrate's: red, green and blue in tenths with the strongest channel at 1 (78 % of the measured
//   colours sit on that grid; Illustrate's own 2hhb.inp writes alpha as 1.0,0.5,0.5). The main saturation is 0.5
//   (the median measured, 0.51) and carbon takes 0.8 of it (median 0.80; 2hhb.inp's 1.0,0.6,0.6).
// - Colour follows the part's role: the main protein a blue, DNA orange, RNA red, the partners green, red, yellow,
//   violet. Copies of one molecule take tints of its family ("similar shades … to distinguish subunits within an
//   assembly", Goodsell, Autin and Olson 2019), stepping in lightness, which survives colour blindness and grayscale.
// - Parts that touch in the drawing must be told apart: in normal vision, for readers with red-green colour
//   blindness and, where it can be had, in grayscale. Parts that never touch may share a family, as on a map.
import { difference, hueOf, hsvToRgb, oklab, type Difference, type RGB } from './colour'

// ---- Families and tints ----------------------------------------------------------------------------------------

/** A colour as typed into Illustrate: red, green and blue in tenths. */
export type Tenths = [number, number, number]
export const fromTenths = (t: Tenths): RGB => t.map((v) => v / 10) as RGB
export const tenthsKey = (t: Tenths) => t.join(',')
export function parseTenths(text: string): Tenths | null {
  const m = /^(\d{1,2}),(\d{1,2}),(\d{1,2})$/.exec(text)
  if (!m) return null
  const t = [Number(m[1]), Number(m[2]), Number(m[3])] as Tenths
  return t.every((v) => v <= 10) ? t : null
}

export type FamilyId = 'blue' | 'green' | 'red' | 'orange' | 'yellow' | 'violet' | 'magenta' | 'teal'
export interface Family {
  id: FamilyId
  name: string
  /** The hues it spans in Goodsell's pictures, in HSV degrees (`from` above `to` runs across red). */
  from: number
  to: number
  /** Its main colour, at Goodsell's saturation 0.5. */
  main: Tenths
}

/** The families, from the measured pictures, in the order Goodsell uses them most. */
export const FAMILIES: Family[] = [
  { id: 'blue', name: 'Blue', from: 195, to: 245, main: [5, 6, 10] },
  { id: 'green', name: 'Green', from: 100, to: 160, main: [5, 10, 5] },
  { id: 'red', name: 'Red', from: 345, to: 12, main: [10, 5, 5] },
  { id: 'orange', name: 'Orange', from: 15, to: 36, main: [10, 7, 5] },
  { id: 'yellow', name: 'Yellow', from: 40, to: 64, main: [10, 9, 5] },
  { id: 'violet', name: 'Violet', from: 250, to: 290, main: [7, 5, 10] },
  { id: 'magenta', name: 'Magenta', from: 295, to: 340, main: [10, 5, 9] },
  { id: 'teal', name: 'Teal', from: 162, to: 192, main: [5, 10, 9] },
]
export const WHITE: Tenths = [10, 10, 10]
export const GREY: Tenths = [8, 8, 8]

/**
 * Smallest differences, in OKLab. In the measured pictures the two closest colours are 0.073 apart at the median, and
 * 0.03 to 0.05 at the 10th percentile (by how small a colour still counts). Molecules that touch get a little more
 * than the median, as his closest pair need not touch; copies of one molecule about the 10th percentile.
 * Small marks (ligands, highlighted residues) need a bigger difference than large areas, more the smaller they are
 * (Stone, Szafir and Setlur 2014), hence 0.12. Grayscale is a preference: lightness alone keeps only about three
 * colours clearly apart (Paul Tol's greyscale-safe scheme has three, plus white and black).
 */
export const RULES = { touch: 0.08, tint: 0.045, colourBlind: 0.05, gray: 0.03, accent: 0.12 }

const inRange = (h: number, f: Family) => (f.from <= f.to ? h >= f.from && h <= f.to : h >= f.from || h <= f.to)

const tintCache = new Map<string, Tenths[]>()
/**
 * A family's tints, main first, at Goodsell's 0.5: colours of its hues on the grid of tenths that step furthest from
 * those already chosen, in lightness above all, as his light and dark copies of one protein do. Light hues (yellow,
 * green) can only darken below full value, so a tint may take its strongest channel to 0.9 or 0.8 (Goodsell's earth
 * tones). Tints keep within his lightness (OKLab 0.62 to 0.95) and saturation (at most 0.65).
 */
export function tintsOf(f: Family, count = 4): Tenths[] {
  const key = `${f.id}:${count}`
  const hit = tintCache.get(key)
  if (hit) return hit
  const pool: { t: Tenths; v: number }[] = []
  for (const v of [10, 9, 8])
    for (let a = 0; a < v; a++)
      for (let b = 0; b < v; b++)
        for (const top of [0, 1, 2]) {
          const t = [0, 0, 0] as Tenths
          const rest = [0, 1, 2].filter((x) => x !== top)
          t[top] = v
          t[rest[0]] = a
          t[rest[1]] = b
          const s = 1 - Math.min(...t) / v
          if (s < 0.2 || s > 0.65) continue
          const rgb = fromTenths(t)
          if (!inRange(hueOf(rgb), f)) continue
          const L = oklab(rgb)[0]
          if (L < 0.62 || L > 0.95) continue
          pool.push({ t, v })
        }
  const chosen: Tenths[] = [f.main]
  const mainHue = hueOf(fromTenths(f.main))
  while (chosen.length < count) {
    let best = -1
    let bestScore = -Infinity
    pool.forEach(({ t, v }, k) => {
      let m = Infinity
      for (const q of chosen) {
        const d = difference(fromTenths(t), fromTenths(q))
        if (d.normal < RULES.tint || d.colourBlind < RULES.tint * 0.8) return
        m = Math.min(m, d.gray * 1.6, d.normal, d.colourBlind + 0.02)
      }
      // Near the main hue keeps the family recognisable; full value is Goodsell's usual.
      const off = Math.abs(((hueOf(fromTenths(t)) - mainHue + 540) % 360) - 180)
      const score = m - off * 0.0008 - (10 - v) * 0.01
      if (score > bestScore) {
        bestScore = score
        best = k
      }
    })
    if (best < 0) break
    chosen.push(pool.splice(best, 1)[0].t)
  }
  tintCache.set(key, chosen)
  return chosen
}

/**
 * A colour at a strength: its saturation scaled about Goodsell's 0.5, keeping hue and its strongest channel, then
 * back on the grid of tenths. White and grey stay as they are.
 */
export function tone(t: Tenths, strength: number): RGB {
  const top = Math.max(...t)
  if (t.every((v) => v === top)) return fromTenths(t)
  const k = strength / 0.5
  return t.map((v) => Math.round(Math.max(0, top - (top - v) * k)) / 10) as RGB
}

/** The carbon atoms' tone: the same hue at 0.8 of the saturation (Goodsell's median ratio; 2hhb.inp's +0.1). */
export const carbonOf = (rgb: RGB, ratio = 0.8): RGB => {
  const top = Math.max(...rgb)
  return rgb.map((c) => top - (top - c) * ratio) as RGB
}

// ---- Known ligands ----------------------------------------------------------------------------------------------

export interface KnownLigand {
  name: string
  codes: string[]
  /** At full strength, as written: non-carbon atoms, carbon atoms, and a metal at the centre if it has one. */
  other: Tenths
  carbon: Tenths
  metal?: { element: string; colour: Tenths }
  why: string
}

/**
 * Cofactors drawn in their own colours rather than the contrast rule's. Haem is Illustrate's own (2hhb.inp: red with
 * a yellow iron); the others are the colours the molecules have, after which they are named.
 */
export const KNOWN_LIGANDS: KnownLigand[] = [
  { name: 'Haem', codes: ['HEM', 'HEC', 'HEA', 'HEB'], other: [10, 1, 1], carbon: [10, 3, 3], metal: { element: 'FE', colour: [10, 8, 0] }, why: 'red with a yellow iron, as in Illustrate’s haemoglobin example' },
  { name: 'Chlorophyll', codes: ['CLA', 'CHL', 'BCL', 'BCB'], other: [2, 9, 2], carbon: [4, 10, 4], why: 'green, its own colour' },
  { name: 'Flavin', codes: ['FAD', 'FMN', 'RBF'], other: [10, 8, 1], carbon: [10, 9, 3], why: 'yellow, its own colour (Latin flavus)' },
  { name: 'Carotenoid', codes: ['BCR', 'CRT', 'LUT', 'NEX', 'XAT', 'SPN'], other: [10, 5, 1], carbon: [10, 6, 3], why: 'orange, its own colour' },
]
export const knownLigand = (code: string) => KNOWN_LIGANDS.find((k) => k.codes.includes(code))

// ---- Parts and how they touch -------------------------------------------------------------------------------------

export type PartKind = 'protein' | 'dna' | 'rna'
export interface Part {
  key: string
  name: string
  kind: PartKind
  /** Spheres drawn: the largest protein is the main one. */
  size: number
  /** The molecule (entity) it is, or is a copy of: copies share a family. */
  group: number
}
export interface Scene {
  parts: Part[]
  /** Pairs of parts that touch in the drawing ("i-j", i < j), with how many atom pairs meet. */
  touches: Map<string, number>
  /** For each ligand code drawn, the parts it touches. */
  ligandOn: Map<string, Set<number>>
  /** The parts ions touch. */
  ionOn: Set<number>
  lipids: boolean
}
export const pairKey = (i: number, j: number) => (i < j ? `${i}-${j}` : `${j}-${i}`)
export function neighboursOf(scene: Scene): number[][] {
  const out: number[][] = scene.parts.map(() => [])
  for (const k of scene.touches.keys()) {
    const [a, b] = k.split('-').map(Number)
    out[a].push(b)
    out[b].push(a)
  }
  return out
}

// ---- Checks -----------------------------------------------------------------------------------------------------

export type Failure = 'normal' | 'colour-blind' | 'gray'
export function judge(d: Difference, minimum: number): Failure[] {
  const f: Failure[] = []
  if (d.normal < minimum) f.push('normal')
  if (d.colourBlind < Math.min(minimum, RULES.colourBlind)) f.push('colour-blind')
  if (d.gray < RULES.gray) f.push('gray')
  return f
}

export interface Check {
  /** Parts by index, or -1 for the ligand or a highlight named in `what`. */
  a: number
  b: number
  what: 'parts' | 'ligand'
  name: string
  d: Difference
  fails: Failure[]
}

// ---- Solving ----------------------------------------------------------------------------------------------------

export interface Options {
  /** Saturation of the main colours: 0.3 to 0.6 as measured in his pictures, 0.5 in the middle. */
  strength: number
  /** Colours chosen by hand, per part (white or grey draw a part as context). */
  picks?: Map<number, Tenths>
  /** The ligands' colour chosen by hand. */
  ligand?: Tenths
}

export interface Palette {
  colours: RGB[]
  /** Each part's colour as typed into Illustrate at 0.5, and its name ("Blue 2", "White", "Chosen"). */
  tenths: Tenths[]
  names: string[]
  /** The ligands' colour, for every ligand without a known colour of its own. */
  ligand: RGB
  /** Known ligands drawn in their own colours, by code. */
  known: Map<string, { other: RGB; carbon: RGB; metal?: { element: string; colour: RGB } }>
  ion: RGB
  lipid: RGB
  checks: Check[]
}

interface Candidate {
  t: Tenths
  rgb: RGB
  family: FamilyId
  tint: number
  rank: number
}

/** Partners after the main protein's blue, in the order Goodsell uses the families most. */
const PARTNERS: FamilyId[] = ['green', 'red', 'yellow', 'violet', 'orange', 'magenta', 'teal', 'blue']

function familyOrder(kind: PartKind, main: boolean, nucleic: Set<FamilyId>): FamilyId[] {
  let order: FamilyId[]
  // Goodsell: nucleic acids in yellow, orange and red.
  if (kind === 'dna') order = ['orange', 'yellow', 'red', ...PARTNERS]
  else if (kind === 'rna') order = ['red', 'orange', 'magenta', ...PARTNERS]
  else if (main) order = ['blue', ...PARTNERS]
  else order = [...PARTNERS.filter((f) => !nucleic.has(f)), ...PARTNERS.filter((f) => nucleic.has(f))]
  return [...new Set(order)]
}

export const familyOf = (id: FamilyId) => FAMILIES.find((f) => f.id === id)!
export const tintName = (family: FamilyId, tint: number) => `${familyOf(family).name} ${tint + 1}`

/** Accent hues for ligands and ions, most Goodsell-like first: green on blue, as on the HDAC plate. */
const ACCENTS = [120, 320, 0, 55, 190, 28, 270]

/** The worst of the two visions, the colour-blind one given a little slack as its own rule is lower. */
const margin = (d: Difference) => Math.min(d.normal, d.colourBlind + 0.03)

export function solve(scene: Scene, o: Options): Palette {
  const n = scene.parts.length
  const tenths: (Tenths | null)[] = new Array(n).fill(null)
  const colours: (RGB | null)[] = new Array(n).fill(null)
  const names: string[] = new Array(n).fill('')
  const family: (FamilyId | null)[] = new Array(n).fill(null)
  const nb = neighboursOf(scene)
  const main = scene.parts.reduce((best, p, i) => (p.kind === 'protein' && (best < 0 || p.size > scene.parts[best].size) ? i : best), -1)
  const nucleic = new Set<FamilyId>()
  const groupFamily = new Map<number, FamilyId>()
  const copies = new Map<number, number>()
  for (const p of scene.parts) copies.set(p.group, (copies.get(p.group) ?? 0) + 1)

  for (const [i, t] of o.picks ?? []) {
    if (i < 0 || i >= n) continue
    tenths[i] = t
    colours[i] = tone(t, o.strength)
    // A chosen colour in a family keeps the molecule's other copies in it, and is named as the picker names it.
    const f = FAMILIES.find((x) => tintsOf(x, 6).some((q) => tenthsKey(q) === tenthsKey(t)))
    names[i] = t.every((v) => v === 10) ? 'White' : t.every((v) => v === t[0]) ? 'Grey' : f ? tintName(f.id, tintsOf(f, 6).findIndex((q) => tenthsKey(q) === tenthsKey(t))) : 'Chosen'
    if (f) {
      family[i] = f.id
      if (!groupFamily.has(scene.parts[i].group)) groupFamily.set(scene.parts[i].group, f.id)
    }
  }

  // Most constrained first: the main protein, then nucleic acids, then by neighbours coloured, then by size.
  const keyOf = (i: number) => [i === main ? 1 : 0, scene.parts[i].kind !== 'protein' ? 1 : 0, nb[i].filter((j) => colours[j]).length, scene.parts[i].size]
  const before = (p: number[], q: number[]) => {
    for (let x = 0; x < p.length; x++) if (p[x] !== q[x]) return p[x] > q[x]
    return false
  }
  for (;;) {
    let i = -1
    let key: number[] = []
    for (let k = 0; k < n; k++) {
      if (colours[k]) continue
      const kk = keyOf(k)
      if (i < 0 || before(kk, key)) {
        i = k
        key = kk
      }
    }
    if (i < 0) break
    const part = scene.parts[i]
    const inGroup = groupFamily.get(part.group)
    const count = Math.min(6, Math.max(4, copies.get(part.group) ?? 1))
    const list: Candidate[] = []
    familyOrder(part.kind, i === main, nucleic).forEach((id, fi) => {
      if (inGroup && id !== inGroup) return
      tintsOf(familyOf(id), count).forEach((t, ti) => list.push({ t, rgb: tone(t, o.strength), family: id, tint: ti, rank: fi * 10 + ti }))
    })
    let best: Candidate = list[0]
    let bestScore = -Infinity
    for (const c of list) {
      let touch = Infinity
      let gray = Infinity
      for (const j of nb[i]) {
        if (!colours[j]) continue
        const d = difference(c.rgb, colours[j]!)
        touch = Math.min(touch, margin(d))
        gray = Math.min(gray, d.gray)
      }
      // Other molecules already coloured, touching or not, should not look the same in the legend.
      let any = Infinity
      for (let j = 0; j < n; j++) if (colours[j] && scene.parts[j].group !== part.group) any = Math.min(any, difference(c.rgb, colours[j]!).normal)
      const need = inGroup ? RULES.tint : RULES.touch
      const familyTaken = !inGroup && family.some((f, j) => f === c.family && colours[j])
      const sameTint = colours.some((col, j) => col && family[j] === c.family && tenths[j] && tenthsKey(tenths[j]!) === tenthsKey(c.t))
      let score = touch === Infinity ? 1 : Math.min(touch, 0.2) / 0.2 + (touch >= need ? 2 : 0)
      score += gray === Infinity || gray >= RULES.gray ? 0.3 : 0
      score += any === Infinity ? 0.5 : Math.min(any, 0.08) / 0.16
      score -= (familyTaken ? 0.6 : 0) + (sameTint ? 1.5 : 0) + c.rank * 0.012
      if (score > bestScore) {
        bestScore = score
        best = c
      }
    }
    tenths[i] = best.t
    colours[i] = best.rgb
    names[i] = tintName(best.family, best.tint)
    family[i] = best.family
    if (!groupFamily.has(part.group)) groupFamily.set(part.group, best.family)
    if (part.kind !== 'protein') nucleic.add(best.family)
  }
  const done = colours.map((c) => c ?? fromTenths(WHITE))

  // Known ligands keep their own colours unless one would blend into a part it touches.
  const known: Palette['known'] = new Map()
  const others = new Set<number>()
  for (const [code, on] of scene.ligandOn) {
    const k = knownLigand(code)
    const own = k && { other: fromTenths(k.other), carbon: fromTenths(k.carbon), metal: k.metal && { element: k.metal.element, colour: fromTenths(k.metal.colour) } }
    if (own && [...on].every((p) => margin(difference(own.other, done[p])) >= RULES.accent)) known.set(code, own)
    else for (const p of on) others.add(p)
  }
  // Accents: the ligands' colour stands apart from every part they touch (Goodsell's green on blue), the ions'
  // from those and from the ligands'. Both keep off the known ligands' own colours, and, a little, off every
  // part's, so the legend doesn't pair a ligand with a part it doesn't touch.
  const accentS = Math.min(0.85, o.strength + 0.25)
  const accent = (on: Set<number>, avoid: RGB[]): RGB => {
    const against = on.size ? [...on].map((p) => done[p]) : done
    let best = hsvToRgb(ACCENTS[0], accentS, 1)
    let bestScore = -Infinity
    ACCENTS.forEach((h, r) => {
      const c = hsvToRgb(h, accentS, 1)
      let m = Infinity
      for (const q of [...against, ...avoid]) m = Math.min(m, margin(difference(c, q)))
      let all = Infinity
      for (const q of done) all = Math.min(all, margin(difference(c, q)))
      // Closer than the accent rule to any part's colour, a small mark reads as that part: avoided unless every
      // accent is.
      const score = Math.min(m, 0.25) + 0.5 * Math.min(all, RULES.accent) - (all < RULES.accent ? 0.1 : 0) - r * 0.004
      if (score > bestScore) {
        bestScore = score
        best = c
      }
    })
    return best
  }
  const knownColours = [...known.values()].map((k) => k.other)
  const ligand = o.ligand ? tone(o.ligand, Math.min(0.85, o.strength + 0.25)) : accent(others, knownColours)
  const ion = accent(scene.ionOn, [ligand, ...knownColours])
  // Lipids pale, behind the molecules they hold: pale yellow, or pale grey when a part is already yellow.
  const lipid = names.some((x) => x.startsWith('Yellow')) ? ([0.9, 0.9, 0.9] as RGB) : hsvToRgb(45, 0.3, 1)

  const checks: Check[] = []
  for (const k of scene.touches.keys()) {
    const [a, b] = k.split('-').map(Number)
    const same = scene.parts[a].group === scene.parts[b].group
    // Two parts drawn white or grey on purpose are context, not a clash.
    if (names[a] === names[b] && (names[a] === 'White' || names[a] === 'Grey')) continue
    const d = difference(done[a], done[b])
    checks.push({ a, b, what: 'parts', name: '', d, fails: judge(d, same ? RULES.tint : RULES.touch) })
  }
  for (const p of others) {
    const d = difference(ligand, done[p])
    checks.push({ a: p, b: -1, what: 'ligand', name: 'ligands', d, fails: judge(d, RULES.accent).filter((f) => f !== 'gray') })
  }
  return { colours: done, tenths: tenths.map((t) => t ?? WHITE), names, ligand, known, ion, lipid, checks }
}

/** Colours the picker offers: every family's tints at the strength, then white and grey for context. */
export function pickerTints(strength: number): { family: FamilyId | 'context'; name: string; t: Tenths; rgb: RGB }[] {
  const out: { family: FamilyId | 'context'; name: string; t: Tenths; rgb: RGB }[] = []
  for (const f of FAMILIES) tintsOf(f).forEach((t, k) => out.push({ family: f.id, name: tintName(f.id, k), t, rgb: tone(t, strength) }))
  out.push({ family: 'context', name: 'White', t: WHITE, rgb: fromTenths(WHITE) }, { family: 'context', name: 'Grey', t: GREY, rgb: fromTenths(GREY) })
  return out
}
