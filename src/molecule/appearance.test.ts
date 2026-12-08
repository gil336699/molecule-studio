import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { buildDrawList, DEFAULT_APPEARANCE, hsvToRgb, radiusOf } from './appearance'
import { principalAxes, viewRotation } from './axes'
import { parseStructure } from './mmcif'
import { parsePdb } from './pdb'
import { rotationRows } from '../lib/marks'

const crn = parsePdb(readFileSync('test-fixtures/1CRN.pdb', 'utf8'), '1CRN')
const virus = parseStructure(gunzipSync(readFileSync('test-fixtures/1A34.cif.gz')).toString(), '1A34.cif')

describe('Goodsell colours', () => {
  it('gives the HDAC8 blue of the PDB-101 plate within 3 levels', () => {
    // Measured on the plate: non-carbon (100, 124, 252), carbon (130, 156, 252); hue 230, saturation 0.6 and 0.48.
    const other = hsvToRgb(230, 0.6, 1).map((v) => Math.round(v * 255))
    const carbon = hsvToRgb(230, 0.6 * 0.8, 1).map((v) => Math.round(v * 255))
    ;[100, 124, 252].forEach((v, i) => expect(Math.abs(other[i] - v)).toBeLessThanOrEqual(3))
    ;[130, 156, 252].forEach((v, i) => expect(Math.abs(carbon[i] - v)).toBeLessThanOrEqual(3))
  })

  it('uses Illustrate’s radii', () => {
    expect(radiusOf('C')).toBe(1.6)
    expect(radiusOf('S')).toBe(1.8)
    expect(radiusOf('N')).toBe(1.5)
  })
})

describe('draw lists', () => {
  it('draws every crambin atom, centred, with carbons paler than the rest', () => {
    const l = buildDrawList(crn, DEFAULT_APPEARANCE)
    expect(l.count).toBe(327)
    let lo = [Infinity, Infinity, Infinity]
    let hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < l.count; i++)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], l.position[i * 3 + k])
        hi[k] = Math.max(hi[k], l.position[i * 3 + k])
      }
    for (let k = 0; k < 3; k++) expect(lo[k] + hi[k]).toBeCloseTo(0, 4)
    const c = crn.elements.indexOf('C')
    const carbon = [...Array(l.count).keys()].find((i) => crn.element[l.atom[i]] === c)!
    const other = [...Array(l.count).keys()].find((i) => crn.element[l.atom[i]] !== c)!
    // Paler: higher red for a blue hue.
    expect(l.color[carbon * 4]).toBeGreaterThan(l.color[other * 4])
    lo = hi = []
  })

  it('leaves hidden chains, water and ligands out', () => {
    const all = buildDrawList(virus, { ...DEFAULT_APPEARANCE, showWater: true })
    const noWater = buildDrawList(virus, DEFAULT_APPEARANCE)
    expect(noWater.count).toBeLessThan(all.count)
    const noA = buildDrawList(virus, { ...DEFAULT_APPEARANCE, hiddenChains: ['A'] })
    expect(noA.count).toBeLessThan(noWater.count)
    for (let i = 0; i < noA.count; i++) expect(virus.chains[virus.chain[noA.atom[i]]].id).not.toBe('A')
  })

  it('builds 60 copies for the virus assembly, each chain copy its own subunit', () => {
    const asu = buildDrawList(virus, DEFAULT_APPEARANCE)
    const shell = buildDrawList(virus, { ...DEFAULT_APPEARANCE, assembly: '1' })
    expect(shell.count).toBe(60 * asu.count)
    expect(shell.subunits.length).toBe(60 * virus.chains.length)
    // The shell is round: about as wide in every direction.
    const axes = principalAxes(shell.position, shell.count)
    const spread = axes.map(([x, y, z]) => {
      let m = 0
      for (let i = 0; i < shell.count; i++) m = Math.max(m, Math.abs(x * shell.position[i * 3] + y * shell.position[i * 3 + 1] + z * shell.position[i * 3 + 2]))
      return m
    })
    expect(Math.max(...spread) / Math.min(...spread)).toBeLessThan(1.1)
  })
})

describe('drawing views', () => {
  const cloud = new Float32Array(3000)
  // A box 40 x 20 x 10 along x, y, z, tilted, so the principal axes must be found.
  for (let i = 0; i < 1000; i++) {
    const p = [(((i * 7919) % 1000) / 1000 - 0.5) * 40, (((i * 104729) % 1000) / 1000 - 0.5) * 20, (((i * 1299709) % 1000) / 1000 - 0.5) * 10]
    const a = 0.6
    cloud[i * 3] = Math.cos(a) * p[0] - Math.sin(a) * p[1]
    cloud[i * 3 + 1] = Math.sin(a) * p[0] + Math.cos(a) * p[1]
    cloud[i * 3 + 2] = p[2]
  }
  const axes = principalAxes(cloud, 1000)
  const width = (q: [number, number, number, number], row: number) => {
    const r = rotationRows(q)[row]
    let lo = Infinity
    let hi = -Infinity
    for (let i = 0; i < 1000; i++) {
      const v = r[0] * cloud[i * 3] + r[1] * cloud[i * 3 + 1] + r[2] * cloud[i * 3 + 2]
      lo = Math.min(lo, v)
      hi = Math.max(hi, v)
    }
    return hi - lo
  }

  it('shows the widest face in front, longest axis across', () => {
    const front = viewRotation(axes, 'front')
    const rows = rotationRows(front)
    // Across is the box's long side (turned 0.6 rad), the view looks along its thin side (z).
    expect(Math.abs(rows[0][0] * Math.cos(0.6) + rows[0][1] * Math.sin(0.6))).toBeGreaterThan(0.99)
    expect(Math.abs(rows[2][2])).toBeGreaterThan(0.99)
    expect(width(front, 0)).toBeGreaterThan(width(front, 1))
  })

  it('lays the side and top views out as in third-angle projection', () => {
    const front = rotationRows(viewRotation(axes, 'front'))
    const side = rotationRows(viewRotation(axes, 'side'))
    const top = rotationRows(viewRotation(axes, 'top'))
    const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    // The side view shares the front's up; it looks from the front's right, so the front's near face is on its left.
    expect(dot(side[1], front[1])).toBeCloseTo(1, 5)
    expect(dot(side[2], front[0])).toBeCloseTo(1, 5)
    expect(dot(side[0], front[2])).toBeCloseTo(-1, 5)
    // The top view shares the front's across; it looks from above, so the front's near face is at its bottom.
    expect(dot(top[0], front[0])).toBeCloseTo(1, 5)
    expect(dot(top[2], front[1])).toBeCloseTo(1, 5)
    expect(dot(top[1], front[2])).toBeCloseTo(-1, 5)
  })

  it('tilts the axonometric view to the isometric angles', () => {
    const axo = rotationRows(viewRotation(axes, 'axo'))
    const front = rotationRows(viewRotation(axes, 'front'))
    // In an isometric view each of the three axes is foreshortened alike: |view z . axis| = 1/sqrt(3).
    for (const a of front) expect(Math.abs(axo[2][0] * a[0] + axo[2][1] * a[1] + axo[2][2] * a[2])).toBeCloseTo(1 / Math.sqrt(3), 5)
  })
})
