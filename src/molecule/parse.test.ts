import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { expandOperators, parseMmcif, parseStructure, readCif } from './mmcif'
import { elementOf, ParseError, parsePdb, tidyName } from './pdb'
import { classify, KIND } from './structure'

const crnPdb = readFileSync('test-fixtures/1CRN.pdb', 'utf8')
const crnCif = readFileSync('test-fixtures/1CRN.cif', 'utf8')

describe('PDB files', () => {
  it('reads crambin: 327 atoms in chain A, named from COMPND', () => {
    const s = parsePdb(crnPdb, '1CRN')
    expect(s.id).toBe('1CRN')
    expect(s.atomCount).toBe(327)
    expect(s.chains).toEqual([{ id: 'A', entity: 0 }])
    expect(s.entities[0].name).toBe('Crambin')
    expect(s.elements.sort()).toEqual(['C', 'N', 'O', 'S'])
  })

  it('keeps the first of alternate positions and says so as a note, not a warning', () => {
    const lines = [
      'ATOM      1  N   SER A   1       1.000   2.000   3.000  1.00  0.00           N',
      'ATOM      2  CA ASER A   1       2.000   2.000   3.000  0.50  0.00           C',
      'ATOM      3  CA BSER A   1       2.500   2.000   3.000  0.50  0.00           C',
      'END',
    ].join('\n')
    const s = parsePdb(lines)
    expect(s.atomCount).toBe(2)
    expect(s.x[1]).toBeCloseTo(2)
    expect(s.warnings).toEqual([])
    expect(s.notes[0]).toMatch(/1 residue has alternate positions/)
  })

  it('reads the first model only', () => {
    const atom = (n: number, x: number) => `ATOM  ${String(n).padStart(5)}  CA  ALA A   1    ${x.toFixed(3).padStart(8)}   0.000   0.000  1.00  0.00           C`
    const s = parsePdb(['MODEL        1', atom(1, 1), 'ENDMDL', 'MODEL        2', atom(1, 9), 'ENDMDL'].join('\n'))
    expect(s.atomCount).toBe(1)
    expect(s.x[0]).toBeCloseTo(1)
    expect(s.notes).toContain('Drawing model 1 of 2.')
  })

  it('refuses a file without atoms with a clear message', () => {
    expect(() => parsePdb('HEADER    NOTHING HERE\nEND\n')).toThrow(ParseError)
    expect(() => parsePdb('HEADER\n')).toThrow(/ATOM or HETATM/)
  })

  it('finds elements from columns 77-78 or the atom name', () => {
    expect(elementOf(' N', ' N  ', false)).toBe('N')
    expect(elementOf('ZN', 'ZN  ', true)).toBe('Zn')
    expect(elementOf('  ', ' CA ', false)).toBe('C')
    expect(elementOf('  ', 'FE  ', true)).toBe('Fe')
    expect(elementOf('  ', 'HG12', false)).toBe('H')
  })

  it('tidies molecule names but keeps codes', () => {
    expect(tidyName('HISTONE DEACETYLASE 8')).toBe('Histone deacetylase 8')
    expect(tidyName('DNA POLYMERASE')).toBe('DNA polymerase')
    expect(tidyName('  HDAC8  ')).toBe('HDAC8')
    expect(tidyName('CRYSTAL STRUCTURE OF THE ASYMMETRIC CHAPERONIN COMPLEX GROEL/GROES/(ADP)7')).toBe('Crystal structure of the asymmetric chaperonin complex groel/groes/(ADP)7')
    expect(tidyName('HUMAN HBB, E6V MUTANT - BUILT FROM PDB ENTRY 4HHB')).toBe('Human HBB, E6V mutant - built from PDB entry 4HHB')
    expect(tidyName('SATELLITE TOBACCO MOSAIC VIRUS/RNA COMPLEX')).toBe('Satellite tobacco mosaic virus/RNA complex')
    // A letter at the end is a variant's name; elsewhere "A" is an article.
    expect(tidyName('TRICHOSTATIN A')).toBe('Trichostatin A')
    expect(tidyName('A COMPLEX OF COENZYME A')).toBe('A complex of coenzyme A')
    // Mixed case was written by a person.
    expect(tidyName('Crystal structure of GroEL')).toBe('Crystal structure of GroEL')
  })
})

describe('mmCIF files', () => {
  it('reads crambin the same as its PDB file', () => {
    const a = parseMmcif(crnCif, '1CRN')
    const b = parsePdb(crnPdb, '1CRN')
    expect(a.atomCount).toBe(b.atomCount)
    for (let i = 0; i < a.atomCount; i++) {
      expect(a.x[i]).toBeCloseTo(b.x[i], 3)
      expect(a.resSeq[i]).toBe(b.resSeq[i])
    }
    expect(a.entities[0].name).toBe('Crambin')
    expect(a.format).toBe('mmcif')
  })

  it('tokenizes quotes, text fields and comments', () => {
    const cif = readCif(["data_X", "_a.one 'it''s here'", '_a.two', ';line one', 'line two', ';', '# a comment', 'loop_', '_b.x', '_b.y', '1 "two words"', '3 ?'].join('\n'))
    expect(cif.items.get('_a.one')).toBe("it''s here")
    expect(cif.items.get('_a.two')).toBe('line one\nline two')
    const loop = cif.loops.get('_b')!
    expect(loop.rows).toEqual([
      ['1', 'two words'],
      ['3', '?'],
    ])
  })

  it('expands operator expressions, products applied right to left', () => {
    const t = (x: number) => [1, 0, 0, x, 0, 1, 0, 0, 0, 0, 1, 0]
    const ops = new Map([
      ['1', t(1)],
      ['2', t(2)],
      ['3', t(10)],
    ])
    expect(expandOperators('(1-3)', ops)).toHaveLength(3)
    expect(expandOperators('1,2', ops)).toHaveLength(2)
    const product = expandOperators('(3)(1,2)', ops)
    expect(product).toHaveLength(2)
    expect(product.map((m) => m[3]).sort((a, b) => a - b)).toEqual([11, 12])
  })

  it('builds the 60 copies of satellite tobacco mosaic virus from its assembly', () => {
    const s = parseStructure(gunzipSync(readFileSync('test-fixtures/1A34.cif.gz')).toString(), '1A34.cif')
    const asm = s.assemblies.find((a) => a.id === '1')!
    expect(asm.groups.reduce((n, g) => n + g.operators.length, 0)).toBe(60)
    for (const m of asm.groups[0].operators) {
      // Rotations: rows of unit length.
      for (let r = 0; r < 3; r++) expect(Math.hypot(m[r * 4], m[r * 4 + 1], m[r * 4 + 2])).toBeCloseTo(1, 4)
    }
  })

  it('chooses the format from the text, not only the name', () => {
    expect(parseStructure(crnCif, 'crambin.txt').format).toBe('mmcif')
    expect(parseStructure(crnPdb, 'crambin.cif.txt').format).toBe('pdb')
  })
})

describe('kinds of atoms', () => {
  it('sorts residues as illustrators group them', () => {
    expect(classify('ALA', 'C', false)).toBe(KIND.protein)
    expect(classify('DA', 'C', false)).toBe(KIND.nucleic)
    expect(classify('HOH', 'O', true)).toBe(KIND.water)
    expect(classify('TSN', 'C', true)).toBe(KIND.ligand)
    expect(classify('HEM', 'Fe', true)).toBe(KIND.ligand)
  })

  it('calls single-element residues ions, whatever the case of the element', () => {
    // Parsers store elements as "Zn" and "Ca"; residue names are "ZN" and "CA".
    expect(classify('ZN', 'Zn', true)).toBe(KIND.ion)
    expect(classify('CA', 'Ca', true)).toBe(KIND.ion)
    expect(classify('NA', 'Na', true)).toBe(KIND.ion)
    expect(classify('FE2', 'Fe', true)).toBe(KIND.ion)
    expect(classify('K', 'K', true)).toBe(KIND.ion)
  })
})
