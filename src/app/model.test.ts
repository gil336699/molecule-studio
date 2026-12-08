import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { buildDrawList, DEFAULT_APPEARANCE } from '../molecule/appearance'
import { parseStructure } from '../molecule/mmcif'
import { KIND } from '../molecule/structure'
import { chainList, countSpheres, describeMolecule, describeSphere, legendRows } from './model'
import { cleanPdbId, downloadEntry } from './samples'

const virus = parseStructure(gunzipSync(readFileSync('test-fixtures/1A34.cif.gz')).toString(), '1A34.cif')
const info = describeMolecule(virus)

describe('what the panels show', () => {
  it('lists the molecules with their chains, and the ligands apart', () => {
    expect(info.entities.map((e) => e.chains.map((c) => c.id).join(''))).toEqual(['A', 'B', 'C'])
    expect(info.ligands).toEqual(['SO4', 'U5P'])
    expect(info.water).toBeGreaterThan(0)
  })

  it('counts the spheres a choice would draw, as the draw list does', () => {
    for (const a of [
      { ...DEFAULT_APPEARANCE, assembly: '1' },
      { ...DEFAULT_APPEARANCE, assembly: '1', showWater: true },
      { ...DEFAULT_APPEARANCE, assembly: '1', hiddenChains: ['B', 'C'] },
      { ...DEFAULT_APPEARANCE, showLigands: false },
      { ...DEFAULT_APPEARANCE, showHydrogen: true },
    ]) {
      expect(countSpheres(virus, info, a)).toBe(buildDrawList(virus, a).count)
    }
  })

  it('names one legend row per molecule shown, then ligands', () => {
    const rows = legendRows(virus, info, DEFAULT_APPEARANCE)
    expect(rows).toHaveLength(4)
    expect(rows[3].name).toBe('Ligands SO4, U5P')
    const fewer = legendRows(virus, info, { ...DEFAULT_APPEARANCE, hiddenChains: ['B'], showLigands: false })
    expect(fewer).toHaveLength(2)
  })

  it('names the single colour for the kinds of molecule shown', () => {
    const one = { ...DEFAULT_APPEARANCE, colorBy: 'single' as const, showLigands: false }
    // 1A34 is a protein shell round RNA; with the RNA hidden, only protein is left.
    expect(legendRows(virus, info, one)[0].name).toBe('Protein and nucleic acid')
    const rna = info.entities.filter((e) => e.chains.some((c) => c.kinds[KIND.nucleic] > 0)).flatMap((e) => e.chains.map((c) => c.id))
    expect(legendRows(virus, info, { ...one, hiddenChains: rna })[0].name).not.toBe('Protein and nucleic acid')
    const hb = parseStructure(gunzipSync(readFileSync('public/samples/4HHB.cif.gz')).toString(), '4HHB.cif')
    expect(legendRows(hb, describeMolecule(hb), one)[0].name).toBe('Proteins')
  })

  it('names ligands and ions as the file does', () => {
    const t = parseStructure(gunzipSync(readFileSync('public/samples/1T64.cif.gz')).toString(), '1T64.cif')
    const ti = describeMolecule(t)
    expect(legendRows(t, ti, DEFAULT_APPEARANCE).map((r) => r.name)).toContain('Trichostatin A (TSN)')
    const l = buildDrawList(t, DEFAULT_APPEARANCE)
    let ca = -1
    for (let k = 0; k < l.count && ca < 0; k++) if (t.kind[l.atom[k]] === KIND.ion && t.resNames[t.resName[l.atom[k]]] === 'CA') ca = k
    const text = describeSphere(t, ti, l, ca, 1)!
    expect(text).toMatch(/^Calcium ion \d+ · chain A$/)
    const tsn = [...Array(l.count).keys()].find((k) => t.resNames[t.resName[l.atom[k]]] === 'TSN')!
    expect(describeSphere(t, ti, l, tsn, 1)).toMatch(/· Trichostatin A$/)
  })

  it('keeps one legend row per molecule when chains have their own colours', () => {
    const rows = legendRows(virus, info, { ...DEFAULT_APPEARANCE, colorBy: 'chain', showLigands: false })
    expect(rows).toHaveLength(3)
    expect(rows[0].colors).toHaveLength(1)
    expect(chainList(['A', 'B', 'C', 'D'])).toBe('A–D')
    expect(chainList(['A', 'C'])).toBe('A, C')
  })

  it('says what the pointer is over, with the copy in an assembly', () => {
    const l = buildDrawList(virus, { ...DEFAULT_APPEARANCE, assembly: '1' })
    const text = describeSphere(virus, info, l, l.count - 1, 60)
    expect(text).toMatch(/· chain [A-C] · /)
    expect(text).toMatch(/copy 60 of 60$/)
  })
})

describe('PDB IDs', () => {
  it('accepts four-character IDs and the extended form', () => {
    expect(cleanPdbId(' 1aon ')).toBe('1AON')
    expect(cleanPdbId('pdb_00001aon')).toBe('pdb_00001aon')
    expect(cleanPdbId('AON1')).toBeNull()
    expect(cleanPdbId('1AO')).toBeNull()
  })
})

describe('downloading entries', () => {
  const fake = (files: number | 'blocked', data: number | 'down'): typeof fetch =>
    (async (input: RequestInfo | URL) => {
      const u = String(input)
      const answer = u.startsWith('https://files.rcsb.org') ? files : data
      if (answer === 'blocked' || answer === 'down') throw new TypeError('Failed to fetch')
      return new Response('data_X', { status: answer })
    }) as typeof fetch

  it('says an entry is missing when the file server’s 404 is blocked by CORS', async () => {
    await expect(downloadEntry('1AAA', fake('blocked', 404))).rejects.toThrow(/has no entry 1AAA/)
  })

  it('says the PDB can’t be reached when neither server answers', async () => {
    await expect(downloadEntry('1T64', fake('blocked', 'down'))).rejects.toThrow(/couldn’t be reached/)
  })

  it('returns the file when it is there', async () => {
    const bytes = await downloadEntry('1T64', fake(200, 200))
    expect(new TextDecoder().decode(bytes)).toBe('data_X')
  })
})
