// Warming a crystal: what the file says of its blur, how far the atoms go, and how breath becomes warmth.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { BreathMeter, warm } from '../lib/breath'
import { buildDrawList, DEFAULT_APPEARANCE } from './appearance'
import { parseStructure } from './mmcif'
import { parsePdb } from './pdb'
import { loosest, Stir, strayOf, whyStill } from './stir'

const cif = gunzipSync(readFileSync('public/samples/1T64.cif.gz')).toString()
const hdac = parseStructure(cif, '1T64.cif')
const list = buildDrawList(hdac, DEFAULT_APPEARANCE)

const atom = (n: number, x: number, b: string) => `ATOM  ${String(n).padStart(5)}  CA  GLY A${String(n).padStart(4)}    ${x.toFixed(3).padStart(8)}   0.000   0.000  1.00${b.padStart(6)}           C  `
const pdb = (head: string, bs: string[]) => [head, ...bs.map((b, i) => atom(i + 1, i * 3.8, b))].join('\n')
const XRAY = 'EXPDTA    X-RAY DIFFRACTION'

describe('the blur a file gives', () => {
  it('is read from a crystal structure, with its temperature', () => {
    expect(hdac.crystal).toEqual({ kelvin: 100 })
    expect(hdac.blur).toHaveLength(hdac.atomCount)
    const first = /^ATOM .*$/m.exec(cif)![0].split(/\s+/)
    expect(hdac.blur![0]).toBeCloseTo(+first[14], 3)
    const s = parsePdb(pdb(`${XRAY}\nREMARK 200  TEMPERATURE           (KELVIN) : 293`, ['20.00', '35.50', 'junk']), 'x')
    expect(s.crystal).toEqual({ kelvin: 293 })
    expect([...s.blur!]).toEqual([20, 35.5, 0])
  })

  it('is left alone for a prediction, whose column is a confidence, for other methods, and when no atom differs', () => {
    expect(parsePdb(pdb('EXPDTA    THEORETICAL MODEL', ['95.00', '40.00']), 'x').blur).toBeNull()
    expect(parsePdb(pdb('EXPDTA    ELECTRON MICROSCOPY', ['95.00', '40.00']), 'x').blur).toBeNull()
    expect(parsePdb(pdb('REMARK', ['95.00', '40.00']), 'x').crystal).toBeNull()
    const same = parsePdb(pdb(XRAY, ['20.00', '20.00']), 'x')
    expect(same.blur).toBeNull()
    expect(whyStill(same, buildDrawList(same, DEFAULT_APPEARANCE))).toMatch(/same blur/)
    expect(whyStill(hdac, list)).toBe('')
  })
})

describe('stirring', () => {
  it('goes as far along each direction as the B-factor says', () => {
    expect(strayOf(8 * Math.PI ** 2)).toBeCloseTo(1)
    expect(strayOf(30)).toBeCloseTo(0.616, 3)
    expect(strayOf(-1)).toBe(0)
    const stir = new Stir(list, hdac.blur!)
    const out = new Float32Array(list.count * 3)
    const sum = [0, 0, 0]
    let want = 0
    const times = 200
    for (let k = 0; k < times; k++) {
      stir.at(1, k * 0.37, out)
      for (let i = 0; i < out.length; i++) sum[i % 3] += (out[i] - list.position[i]) ** 2
    }
    for (let i = 0; i < list.count; i++) want += strayOf(hdac.blur![list.atom[i]]) ** 2
    for (const s of sum) expect(s / times / want).toBeGreaterThan(0.9)
    for (const s of sum) expect(s / times / want).toBeLessThan(1.1)
    expect(stir.reach).toBeCloseTo(Math.sqrt((3 * want) / list.count), 5)
  })

  it('is at rest without warmth, and moves neighbours together', () => {
    const stir = new Stir(list, hdac.blur!)
    const out = new Float32Array(list.count * 3)
    expect(stir.at(0, 5, out).every((v, i) => v === list.position[i])).toBe(true)
    stir.at(1, 5, out)
    // Bonds to the next atom change far less than the atoms move.
    let moved = 0
    let bent = 0
    let n = 0
    for (let i = 1; i < list.count; i++) {
      const d = (p: Float32Array, a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2])
      const before = d(list.position, i, i - 1)
      if (before > 1.7) continue
      bent += Math.abs(d(out, i, i - 1) - before)
      moved += Math.hypot(out[i * 3] - list.position[i * 3], out[i * 3 + 1] - list.position[i * 3 + 1], out[i * 3 + 2] - list.position[i * 3 + 2])
      n++
    }
    expect(n).toBeGreaterThan(1000)
    expect(bent / moved).toBeLessThan(0.25)
  })

  it('names the residues blurred most, each once, and no ligand, ion or water', () => {
    const top = loosest(hdac, list, hdac.blur!, 5)
    expect(top).toHaveLength(5)
    const mean = (r: number) => {
      const b = [...list.atom].filter((i) => hdac.residue[i] === r).map((i) => hdac.blur![i])
      return b.reduce((x, y) => x + y, 0) / b.length
    }
    const means = top.map((j) => mean(hdac.residue[list.atom[j]]))
    expect(means).toEqual([...means].sort((a, b) => b - a))
    expect(new Set(top.map((j) => hdac.residue[list.atom[j]])).size).toBe(5)
    const all = new Set([...list.atom].filter((i) => hdac.kind[i] <= 1).map((i) => hdac.residue[i]))
    let higher = 0
    for (const r of all) if (mean(r) > means[4] + 1e-6) higher++
    expect(higher).toBe(4)
  })
})

describe('breath', () => {
  it('learns the room, hears a breath over it, and forgets it after', () => {
    const m = new BreathMeter()
    const hear = (db: number, seconds: number) => {
      let v = 0
      for (let t = 0; t < seconds; t += 0.02) v = m.read(db, 0.02)
      return v
    }
    expect(hear(-62, 2)).toBe(0)
    expect(hear(-56, 1)).toBe(0)
    expect(hear(-28, 3)).toBeGreaterThan(0.8)
    expect(hear(-62, 1)).toBe(0)
    expect(hear(-28, 1)).toBeGreaterThan(0.8)
    expect(m.read(-Infinity, 0.02)).toBe(0)
  })

  it('warms in about a second, cools slower, and comes to rest', () => {
    let w = 0
    for (let t = 0; t < 1.2; t += 0.02) w = warm(w, 1, 0.02)
    expect(w).toBeGreaterThan(0.8)
    for (let t = 0; t < 4; t += 0.02) w = warm(w, 1, 0.02)
    expect(w).toBe(1)
    let s = 0
    for (; w > 0 && s < 20; s += 0.02) w = warm(w, 0, 0.02)
    expect(w).toBe(0)
    expect(s).toBeGreaterThan(4)
    expect(s).toBeLessThan(15)
  })
})
