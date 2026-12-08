// Tests for the parsing problems an independent review found: modified residues in mmCIF, insertion codes,
// alternate locations that hold different residues, and assembly rows that would copy a chain twice.
import { describe, expect, it } from 'vitest'
import { DEFAULT_APPEARANCE, buildDrawList } from './appearance'
import { parseMmcif } from './mmcif'
import { parsePdb } from './pdb'
import { KIND } from './structure'
import { describeMolecule, describeSphere } from '../app/model'

/** A small mmCIF: a polymer entity 1 with a phosphoserine (HETATM SEP) in chain A, and a ligand entity 2. */
function cif(atoms: string[], extra = '') {
  return `data_TEST
_entry.id TEST
loop_
_entity.id
_entity.type
_entity.pdbx_description
1 polymer 'Test kinase'
2 non-polymer 'ATP'
loop_
_atom_site.group_PDB
_atom_site.id
_atom_site.type_symbol
_atom_site.label_atom_id
_atom_site.label_alt_id
_atom_site.label_comp_id
_atom_site.label_asym_id
_atom_site.label_entity_id
_atom_site.auth_seq_id
_atom_site.pdbx_PDB_ins_code
_atom_site.auth_asym_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.pdbx_PDB_model_num
${atoms.join('\n')}
${extra}`
}

describe('review fixes', () => {
  it('keeps a modified residue (HETATM in a polymer entity) in its chain, not with the ligands', () => {
    const s = parseMmcif(
      cif([
        'ATOM   1 N N   . GLY A 1 1 ? A 0 0 0 1',
        'HETATM 2 P P   . SEP A 1 2 ? A 1 0 0 1',
        'HETATM 3 C C1  . ATP B 2 3 ? A 9 0 0 1',
      ]),
    )
    expect(s.kind[1]).toBe(KIND.protein)
    expect(s.kind[2]).toBe(KIND.ligand)
  })

  it('counts residues 100, 100A and 100B as three, and names 100A on hover', () => {
    const line = (n: number, ins: string, x: number) =>
      `ATOM  ${String(n).padStart(5)}  CA  GLY H 100${ins}   ${x.toFixed(3).padStart(8)}   0.000   0.000  1.00  0.00           C`
    const s = parsePdb([line(1, ' ', 0), line(2, 'A', 4), line(3, 'B', 8), 'END'].join('\n'))
    expect([...s.residue]).toEqual([0, 1, 2])
    const list = buildDrawList(s, DEFAULT_APPEARANCE)
    expect(new Set(list.residue).size).toBe(3)
    expect(describeSphere(s, describeMolecule(s), list, 1, 1)).toMatch(/^GLY 100A CA/)
  })

  it('keeps one residue whole where an alternate location holds another (SER in A, THR in B)', () => {
    const at = (n: number, name: string, alt: string, res: string, x: number) =>
      `ATOM  ${String(n).padStart(5)} ${name.padEnd(4)}${alt}${res} A  10    ${x.toFixed(3).padStart(8)}   0.000   0.000  0.50  0.00           ${name[0]}`
    const s = parsePdb(
      [at(1, ' CA', 'A', 'SER', 0), at(2, ' OG', 'A', 'SER', 1), at(3, ' CA', 'B', 'THR', 0.2), at(4, ' OG1', 'B', 'THR', 1.2), at(5, ' CG2', 'B', 'THR', 2), 'END'].join('\n'),
    )
    expect(s.atomCount).toBe(2)
    expect([...s.resName].map((r) => s.resNames[r])).toEqual(['SER', 'SER'])
  })

  it('copies a chain once when two assembly rows list its label chains with the same operators', () => {
    const s = parseMmcif(
      cif(
        ['ATOM   1 C CA  . GLY A 1 1 ? A 0 0 0 1', 'HETATM 2 C C1  . ATP B 2 2 ? A 5 0 0 1'],
        `loop_
_pdbx_struct_assembly_gen.assembly_id
_pdbx_struct_assembly_gen.oper_expression
_pdbx_struct_assembly_gen.asym_id_list
1 1 A
1 1 B
loop_
_pdbx_struct_oper_list.id
_pdbx_struct_oper_list.matrix[1][1]
_pdbx_struct_oper_list.matrix[1][2]
_pdbx_struct_oper_list.matrix[1][3]
_pdbx_struct_oper_list.vector[1]
_pdbx_struct_oper_list.matrix[2][1]
_pdbx_struct_oper_list.matrix[2][2]
_pdbx_struct_oper_list.matrix[2][3]
_pdbx_struct_oper_list.vector[2]
_pdbx_struct_oper_list.matrix[3][1]
_pdbx_struct_oper_list.matrix[3][2]
_pdbx_struct_oper_list.matrix[3][3]
_pdbx_struct_oper_list.vector[3]
1 1 0 0 0 0 1 0 0 0 0 1 0`,
      ),
    )
    const list = buildDrawList(s, { ...DEFAULT_APPEARANCE, assembly: '1' })
    expect(list.count).toBe(2)
  })
})
