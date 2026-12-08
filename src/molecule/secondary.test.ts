import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseMmcif } from './mmcif'
import { parsePdb } from './pdb'
import { backboneOf, SS, type Backbone } from './secondary'
import type { Structure } from './structure'

const crnPdb = readFileSync('test-fixtures/1CRN.pdb', 'utf8')
const crnCif = readFileSync('test-fixtures/1CRN.cif', 'utf8')

/** Secondary structure as a string, one letter per protein residue: - coil, H helix, E strand. */
const letters = (b: Backbone) => Array.from(b.ss, (v) => '-HE'[v]).join('')

/** 1CRN's records: helices 7-19 and 23-30, strands 1-4 and 32-35 (residues 1 to 46). */
const CRAMBIN = 'EEEE--HHHHHHHHHHHHH---HHHHHHHH-EEEE-----------'

const withoutRecords = (text: string) =>
  text
    .split('\n')
    .filter((l) => !l.startsWith('HELIX') && !l.startsWith('SHEET'))
    .join('\n')

describe('secondary structure', () => {
  it('reads the HELIX and SHEET records of a PDB file', () => {
    const s = parsePdb(crnPdb, '1CRN')
    expect(s.secondary).toEqual([
      { kind: 1, chain: 'A', start: 7, startIns: '', end: 19, endIns: '' },
      { kind: 1, chain: 'A', start: 23, startIns: '', end: 30, endIns: '' },
      { kind: 2, chain: 'A', start: 1, startIns: '', end: 4, endIns: '' },
      { kind: 2, chain: 'A', start: 32, startIns: '', end: 35, endIns: '' },
    ])
  })

  it('reads the same helices from mmCIF struct_conf', () => {
    const s = parseMmcif(crnCif, '1CRN')
    expect(s.secondary.filter((r) => r.kind === 1)).toEqual(parsePdb(crnPdb).secondary.filter((r) => r.kind === 1))
  })

  it('draws the file’s records, ends included, in both formats', () => {
    const b = backboneOf(parsePdb(crnPdb, '1CRN'))
    expect(b.ssFrom).toBe('file')
    expect(letters(b)).toBe(CRAMBIN)
    // 1CRN.cif has helices only (no struct_sheet_range), and they match.
    const c = backboneOf(parseMmcif(crnCif, '1CRN'))
    expect(c.ssFrom).toBe('file')
    expect(letters(c).replace(/E/g, '-')).toBe(CRAMBIN.replace(/E/g, '-'))
  })

  it('starts a range at the next residue when its first is missing from the file', () => {
    const text = crnPdb
      .split('\n')
      .filter((l) => !(l.startsWith('ATOM') && l.slice(22, 26).trim() === '7'))
      .join('\n')
    const b = backboneOf(parsePdb(text))
    expect(b.count).toBe(45)
    // Residue 8 (now the 7th in the file) begins the helix.
    expect(letters(b).slice(0, 19)).toBe('EEEE--' + 'H'.repeat(12) + '-')
  })

  it('works them out from hydrogen bonds when the file has no records, close to what the PDB records', () => {
    const b = backboneOf(parsePdb(withoutRecords(crnPdb)))
    expect(b.ssFrom).toBe('bonds')
    const got = letters(b)
    let same = 0
    for (let i = 0; i < got.length; i++) if (got[i] === CRAMBIN[i]) same++
    expect(same / got.length).toBeGreaterThan(0.8)
    // Both helices and the little sheet are found. The first ends at Ala17: Pro19's N has no H to bond with Glu15.
    expect(got.slice(8, 17)).toBe('HHHHHHHHH')
    expect(got[17]).toBe('-')
    expect(got.slice(23, 29)).toBe('HHHHHH')
    expect(got.slice(1, 3)).toBe('EE')
    expect(got.slice(32, 34)).toBe('EE')
  })

  it('draws a π helix as helix, so a helix with a one-turn bulge stays whole', () => {
    // HDAC7 (3C10) chain A, 765-795, without its records: an i → i + 5 turn at 778-779 bridges a gap at 781.
    const b = backboneOf(parsePdb(readFileSync('test-fixtures/3C10-A765-795.pdb', 'utf8')))
    expect(b.ssFrom).toBe('bonds')
    expect(letters(b)).toBe('------' + 'H'.repeat(19) + '------')
  })

  it('falls back to hydrogen bonds when no record names a chain in the file', () => {
    const s: Structure = { ...parsePdb(crnPdb), secondary: [{ kind: 1, chain: 'Z', start: 1, startIns: '', end: 40, endIns: '' }] }
    expect(backboneOf(s).ssFrom).toBe('bonds')
  })

  it('breaks the backbone at a gap, and puts no helix across it', () => {
    // Residues 12 to 14 removed: the chain breaks between 11 and 15.
    const text = withoutRecords(crnPdb)
      .split('\n')
      .filter((l) => !(l.startsWith('ATOM') && [12, 13, 14].includes(Number(l.slice(22, 26)))))
      .join('\n')
    const b = backboneOf(parsePdb(text))
    expect(b.count).toBe(43)
    expect(Array.from(b.brk).reduce((a, v) => a + v, 0)).toBe(2)
    expect(b.brk[11]).toBe(1)
    expect(b.ss[10] === SS.helix && b.ss[11] === SS.helix && b.brk[11] === 0).toBe(false)
  })
})
