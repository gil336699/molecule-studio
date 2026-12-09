import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { buildDrawList, colourProblems, DEFAULT_APPEARANCE, type Appearance } from './appearance'
import { difference, hueOf, oklab, simulate, toHex } from './colour'
import { parseStructure } from './mmcif'
import { carbonOf, FAMILIES, fromTenths, pairKey, RULES, solve, tintsOf, tone, type Scene } from './palette'

const load = (f: string) => parseStructure(gunzipSync(readFileSync(`test-fixtures/${f}.cif.gz`)).toString(), `${f}.cif`)
const hb = load('4HHB')
const nucleosome = load('1KX5')
const hex = (c: Uint8Array, j: number) => '#' + [0, 1, 2].map((k) => c[j * 4 + k].toString(16).padStart(2, '0')).join('')

describe('colour science', () => {
  it('measures differences in OKLab, and red against green shrinks for colour-blind readers', () => {
    expect(oklab([1, 1, 1])[0]).toBeCloseTo(1, 3)
    const red: [number, number, number] = [1, 0.5, 0.5]
    const green: [number, number, number] = [0.5, 1, 0.5]
    const d = difference(red, green)
    expect(d.normal).toBeGreaterThan(0.2)
    // Machado 2009: deuteranopia folds red and green together.
    expect(d.colourBlind).toBeLessThan(d.normal / 2)
    expect(simulate([0.5, 0.6, 1], 'normal')).toEqual([0.5, 0.6, 1])
  })
})

describe('Goodsell’s families', () => {
  it('builds every family’s tints on Illustrate’s grid of tenths, within Goodsell’s range, each told apart', () => {
    for (const f of FAMILIES) {
      const tints = tintsOf(f, 6)
      expect(tints.length).toBeGreaterThanOrEqual(4)
      expect(tints[0]).toEqual(f.main)
      for (const t of tints) {
        expect(t.every((v) => Number.isInteger(v) && v >= 0 && v <= 10)).toBe(true)
        const rgb = fromTenths(t)
        expect(oklab(rgb)[0]).toBeGreaterThanOrEqual(0.62 - 1e-9)
        expect(1 - Math.min(...t) / Math.max(...t)).toBeLessThanOrEqual(0.65 + 1e-9)
      }
      for (let i = 0; i < tints.length; i++)
        for (let j = i + 1; j < tints.length; j++) {
          const d = difference(fromTenths(tints[i]), fromTenths(tints[j]))
          expect(d.normal).toBeGreaterThanOrEqual(RULES.tint)
          expect(d.colourBlind).toBeGreaterThanOrEqual(RULES.tint * 0.8)
        }
    }
  })

  it('scales strength about Goodsell’s 0.5, keeping hue and the strongest channel, on the grid', () => {
    expect(tone([5, 6, 10], 0.5)).toEqual([0.5, 0.6, 1])
    expect(tone([5, 6, 10], 0.6)).toEqual([0.4, 0.5, 1])
    // An earth tone keeps its strongest channel below 1.
    expect(tone([8, 5, 3], 0.6)).toEqual([0.8, 0.4, 0.2])
    expect(tone([10, 10, 10], 0.6)).toEqual([1, 1, 1])
    // At low strength the grid moves the hue a little, within its family.
    expect(Math.abs(hueOf(tone([5, 6, 10], 0.3)) - hueOf([0.5, 0.6, 1]))).toBeLessThan(12)
  })

  it('gives carbon Illustrate’s lighter tone: 1.0,0.5,0.5 becomes 1.0,0.6,0.6 as in its haemoglobin example', () => {
    carbonOf([1, 0.5, 0.5]).forEach((v, k) => expect(v).toBeCloseTo([1, 0.6, 0.6][k], 6))
  })
})

/** A scene of parts in a row, each touching the next, and the ring closed if asked. */
function chainScene(n: number, opts: { ring?: boolean; group?: (i: number) => number } = {}): Scene {
  const parts = Array.from({ length: n }, (_, i) => ({ key: `chain:${i}`, name: `Part ${i}`, kind: 'protein' as const, size: 1000 - i, group: opts.group ? opts.group(i) : i }))
  const touches = new Map<string, number>()
  for (let i = 0; i + 1 < n; i++) touches.set(pairKey(i, i + 1), 100)
  if (opts.ring) touches.set(pairKey(0, n - 1), 100)
  return { parts, touches, ligandOn: new Map(), ionOn: new Set(), lipids: false }
}

describe('solving the colours', () => {
  it('draws the main protein blue and the next in a second family', () => {
    const p = solve(chainScene(2), { strength: 0.5 })
    expect(p.names[0]).toBe('Blue 1')
    expect(p.names[1].startsWith('Blue')).toBe(false)
  })

  it('never draws two different molecules alike, even past twelve (the earlier hues repeated)', () => {
    const p = solve(chainScene(16), { strength: 0.5 })
    for (let i = 0; i < 16; i++) for (let j = i + 1; j < 16; j++) expect(toHex(p.colours[i])).not.toBe(toHex(p.colours[j]))
    expect(p.checks.filter((c) => c.fails.includes('normal') || c.fails.includes('colour-blind'))).toEqual([])
  })

  it('colours a ring of seven copies of one molecule in tints of one family, neighbours apart', () => {
    const p = solve(chainScene(7, { ring: true, group: () => 0 }), { strength: 0.5 })
    expect(new Set(p.names.map((x) => x.split(' ')[0])).size).toBe(1)
    for (const c of p.checks) expect(c.d.normal).toBeGreaterThanOrEqual(RULES.tint)
  })

  it('keeps colours chosen by hand and reports one that blends into a part it touches', () => {
    const p = solve(chainScene(2), { strength: 0.5, picks: new Map([[1, [5, 6, 10]]]) })
    expect(p.colours[1]).toEqual([0.5, 0.6, 1])
    expect(p.colours[0]).not.toEqual([0.5, 0.6, 1])
    const q = solve(chainScene(2), { strength: 0.5, picks: new Map([[0, [5, 6, 10]], [1, [5, 6, 10]]]) })
    expect(q.checks[0].fails).toContain('normal')
  })

  it('picks a ligand colour that stands apart from the protein it sits on', () => {
    const scene = chainScene(1)
    scene.ligandOn.set('XYZ', new Set([0]))
    // A green protein: the earlier fixed green (hue 120) would vanish into it.
    const p = solve(scene, { strength: 0.5, picks: new Map([[0, [5, 10, 5]]]) })
    const d = difference(p.ligand, p.colours[0])
    expect(Math.min(d.normal, d.colourBlind + 0.03)).toBeGreaterThanOrEqual(RULES.accent)
  })
})

describe('colours of real molecules', () => {
  const look: Appearance = { ...DEFAULT_APPEARANCE }

  it('finds haemoglobin’s interfaces: α1 touches β1 and β2', () => {
    const l = buildDrawList(hb, { ...look, colorBy: 'chain' })
    const { scene } = l.colours
    const index = (id: string) => scene.parts.findIndex((p) => p.key === `chain:${id}`)
    expect(scene.touches.has(pairKey(index('A'), index('B')))).toBe(true)
    expect(scene.touches.has(pairKey(index('A'), index('D')))).toBe(true)
  })

  it('draws haem red with a yellow iron, as Illustrate’s haemoglobin example does', () => {
    const l = buildDrawList(hb, look)
    const fe = hb.elements.findIndex((e) => e.toUpperCase() === 'FE')
    const hem = hb.resNames.indexOf('HEM')
    const iron = [...Array(l.count).keys()].find((j) => hb.element[l.atom[j]] === fe)!
    const ring = [...Array(l.count).keys()].find((j) => hb.resName[l.atom[j]] === hem && hb.elements[hb.element[l.atom[j]]] === 'N')!
    expect(hex(l.color, iron)).toBe('#ffcc00')
    expect(hex(l.color, ring)).toBe('#ff1a1a')
  })

  it('draws the nucleosome’s DNA warm and its histones apart, also for colour-blind readers', () => {
    const l = buildDrawList(nucleosome, look)
    const { scene, names } = l.colours
    scene.parts.forEach((p, i) => {
      if (p.kind === 'dna') expect(['Orange', 'Yellow', 'Red']).toContain(names[i].split(' ')[0])
    })
    expect(colourProblems(l.colours).clashes).toEqual([])
  })

  it('keeps the earlier colours for projects that ask for them', () => {
    const l = buildDrawList(hb, { ...look, palette: 'classic', saturation: 0.6 })
    // The 0.4 rule: entity 0 at hue 230, saturation 0.6.
    const a = [...Array(l.count).keys()].find((j) => hb.chains[hb.chain[l.atom[j]]].id === 'A' && hb.elements[hb.element[l.atom[j]]] === 'N')!
    expect(hex(l.color, a)).toBe('#667fff')
  })

  it('finds the contacts of a 60-copy virus shell quickly enough to recolour as a slider moves', () => {
    const virus = load('1A34')
    const t0 = performance.now()
    const first = buildDrawList(virus, { ...look, assembly: '1' })
    const t1 = performance.now()
    buildDrawList(virus, { ...look, assembly: '1', saturation: 0.4 })
    const t2 = performance.now()
    expect(first.colours.scene.parts.length).toBe(3)
    // The second build reuses the contacts.
    expect(t2 - t1).toBeLessThan(Math.max(60, (t1 - t0) * 0.8))
  })
})
