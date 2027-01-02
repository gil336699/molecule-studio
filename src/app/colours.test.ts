// The colour system as the panels show it: the legend, the picker's marks, the strength's range, highlights that
// stand apart from what they sit on, and the on-screen preview.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { buildDrawList, colourProblems, DEFAULT_APPEARANCE, fixPicks, handColours, resetColours, trialPick, type Appearance } from '../molecule/appearance'
import { difference, hsvToRgb, seeAsMatrix, type RGB } from '../molecule/colour'
import { apartFrom, highlightFor, nextHighlightHue } from '../molecule/highlight'
import { parseStructure } from '../molecule/mmcif'
import { RULES } from '../molecule/palette'
import { chainList, describeMolecule, legendRows } from './model'

const load = (f: string) => parseStructure(gunzipSync(readFileSync(`test-fixtures/${f}.cif.gz`)).toString(), `${f}.cif`)
const hb = load('4HHB')
const nucleosome = load('1KX5')
const byChain: Appearance = { ...DEFAULT_APPEARANCE, colorBy: 'chain' }

describe('the legend', () => {
  it('gives haem its own red row, and the other ligands the accent', () => {
    const rows = legendRows(hb, describeMolecule(hb), DEFAULT_APPEARANCE)
    const haem = rows.find((r) => r.name.startsWith('Haem'))
    expect(haem).toEqual({ name: 'Haem (HEM)', colors: ['#ff1a1a'] })
    const rest = rows.find((r) => /PO4/.test(r.name))!
    expect(rest.name).not.toMatch(/HEM/)
    expect(rest.colors[0]).not.toBe('#ff1a1a')
    // The colours of earlier versions keep one row for every ligand.
    const classic = legendRows(hb, describeMolecule(hb), { ...DEFAULT_APPEARANCE, palette: 'classic' })
    expect(classic.filter((r) => /\bHEM\b|PO4/.test(r.name))).toHaveLength(1)
  })

  it('keeps the other ligands’ accent off haem’s red and off every part’s colour', () => {
    const c = buildDrawList(hb, DEFAULT_APPEARANCE).colours
    const margin = (x: RGB, y: RGB) => {
      const d = difference(x, y)
      return Math.min(d.normal, d.colourBlind + 0.03)
    }
    for (const pi of c.scene.parts.keys()) expect(margin(c.ligand, c.chain[c.partOfChain.indexOf(pi)])).toBeGreaterThanOrEqual(RULES.accent)
    expect(margin(c.ligand, c.known.get('HEM')!.other)).toBeGreaterThanOrEqual(RULES.accent)
  })

  it('names each strand of a duplex by its chain once', () => {
    const rows = legendRows(nucleosome, describeMolecule(nucleosome), byChain).map((r) => r.name)
    expect(rows.filter((n) => /^DNA/.test(n))).toEqual(['DNA, chain I', 'DNA, chain J'])
  })

  it('gives each row of several chains a short name that counts them, for a narrow sheet', () => {
    const rows = legendRows(nucleosome, describeMolecule(nucleosome), byChain)
    const h3 = rows.find((r) => r.name.startsWith('histone H3'))!
    expect(h3.name).toBe('histone H3, chains A, E')
    expect(h3.short).toBe('histone H3, 2 chains')
    // A row of one chain has nothing shorter to say.
    expect(rows.find((r) => r.name === 'DNA, chain I')!.short).toBeUndefined()
  })
})

describe('the picker', () => {
  it('marks a tint only when it stays too close after the parts not chosen by hand have moved round it', () => {
    const blue1 = [5, 6, 10] as [number, number, number]
    const free = buildDrawList(hb, byChain).colours
    // With nothing else chosen, any tint for chain A works: B and D move away from it.
    expect(trialPick(byChain, free, 'chain:A', blue1)).toEqual([])
    // With A held at Blue 1, the same tint for B, which touches A, can't work.
    const held: Appearance = { ...byChain, picks: { 'chain:A': '5,6,10' } }
    const c = buildDrawList(hb, held).colours
    const marks = trialPick(held, c, 'chain:B', blue1)
    expect(marks.length).toBeGreaterThan(0)
    const a = c.scene.parts.findIndex((p) => p.key === 'chain:A')
    expect(marks.some((k) => k.a === a || k.b === a)).toBe(true)
    expect(trialPick(held, c, 'chain:B', [5, 10, 5])).toEqual([])
  })

  it('fixes a clash by dropping the fewest colours chosen by hand, the latest first', () => {
    const both: Appearance = { ...byChain, picks: { 'chain:A': '5,6,10', 'chain:C': '7,9,10', 'chain:B': '5,6,10' } }
    const c = buildDrawList(hb, both).colours
    expect(colourProblems(c).clashes.length).toBeGreaterThan(0)
    const kept = fixPicks(both, c)
    expect(kept).toEqual({ 'chain:A': '5,6,10', 'chain:C': '7,9,10' })
    expect(colourProblems(buildDrawList(hb, { ...both, picks: kept }).colours).clashes).toEqual([])
  })

  it('names a chosen tint as the picker does', () => {
    const c = buildDrawList(hb, { ...byChain, picks: { 'chain:A': '7,9,10' } }).colours
    expect(c.names[c.scene.parts.findIndex((p) => p.key === 'chain:A')]).toBe('Blue 2')
  })

  it('keeps the strength in Goodsell’s range: 0.9 draws as 0.6', () => {
    expect(buildDrawList(hb, { ...DEFAULT_APPEARANCE, saturation: 0.9 }).colours.chain).toEqual(buildDrawList(hb, { ...DEFAULT_APPEARANCE, saturation: 0.6 }).colours.chain)
    expect(buildDrawList(hb, { ...DEFAULT_APPEARANCE, saturation: 0.6 }).colours.chain).not.toEqual(buildDrawList(hb, DEFAULT_APPEARANCE).colours.chain)
  })
})

describe('highlights', () => {
  const i = hb.chain.findIndex((c) => hb.chains[c].id === 'A')
  it('take a hue that stands apart from the colour under them', () => {
    expect(highlightFor(hb, i, []).hue).toBe(2)
    const under = [hsvToRgb(2, 0.85, 1)]
    const h = highlightFor(hb, i, [], under)
    expect(h.hue).not.toBe(2)
    expect(apartFrom(h.hue, under)).toBeGreaterThanOrEqual(RULES.accent)
    expect(nextHighlightHue(2, [hsvToRgb(300, 0.85, 1)])).not.toBe(300)
    expect(nextHighlightHue(2, [])).toBe(300)
  })
})

describe('the preview', () => {
  it('shows grayscale as luminance and keeps white white for colour-blind readers', () => {
    const rows = (v: 'gray' | 'deutan') => seeAsMatrix(v).split('  ').map((r) => r.split(' ').map(Number))
    const gray = rows('gray')
    for (const r of gray.slice(0, 3)) expect(r).toEqual([0.2126, 0.7152, 0.0722, 0, 0])
    expect(gray[3]).toEqual([0, 0, 0, 1, 0])
    for (const r of rows('deutan').slice(0, 3)) expect(r[0] + r[1] + r[2]).toBeCloseTo(1, 4)
  })
})

describe('colours chosen by hand', () => {
  it('counts and resets the ligands’, ions’ and lipids’ colours too', () => {
    expect(handColours(DEFAULT_APPEARANCE)).toBe(0)
    const classic: Appearance = { ...DEFAULT_APPEARANCE, palette: 'classic', ligandHue: 300, ionHue: 200, hueOverrides: { 'entity:0': 10 } }
    expect(handColours(classic)).toBe(3)
    expect(handColours({ ...DEFAULT_APPEARANCE, lipidHue: 200 })).toBe(1)
    // The file-order hues aren't drawn by Roles, so Roles doesn't count them.
    expect(handColours({ ...classic, palette: 'roles' })).toBe(0)
    expect(resetColours({ ...classic, lipidHue: 200 })).toEqual({ ...DEFAULT_APPEARANCE, palette: 'classic' })
  })
})

describe('a chain without an ID', () => {
  it('is shown as a dash, as the hover text does', () => {
    expect(chainList([' '])).toBe('–')
    expect(chainList(['A', ''])).toBe('A, –')
  })
})
