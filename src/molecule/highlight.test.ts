// Highlighted residues: their colours in the drawing and the legend, the next hue offered, and how a project file
// keeps them.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { describeMolecule, legendRows } from '../app/model'
import { calloutAnchors } from '../lib/callouts'
import { defaultProject, parseProject, serializeProject } from '../lib/project'
import { buildDrawList, DEFAULT_APPEARANCE, hsvToRgb } from './appearance'
import { findResidue, HIGHLIGHT_HUES, HIGHLIGHT_SATURATION, highlightFor, MUTED, residueName, type Emphasis, type Highlight } from './highlight'
import { parsePdb } from './pdb'

const crn = parsePdb(readFileSync('test-fixtures/1CRN.pdb', 'utf8'), '1CRN')
const info = describeMolecule(crn)
const h = (resSeq: number, more: Partial<Highlight> = {}): Highlight => ({ chain: 'A', resSeq, insCode: '', label: '', hue: 2, callout: true, ...more })
const rgb = (c: Uint8Array, k: number) => [c[k * 4], c[k * 4 + 1], c[k * 4 + 2]]

describe('highlight colours', () => {
  const plain = buildDrawList(crn, DEFAULT_APPEARANCE)
  const emphasis: Emphasis = { highlights: [h(21, { hue: 300 })], mute: false, style: 'note' }
  const inRes = (k: number) => crn.resSeq[plain.atom[k]] === 21
  const isC = (k: number) => crn.elements[crn.element[plain.atom[k]]] === 'C'

  it('draws the residue in its own hue, stronger than the chain, carbons paler as elsewhere, and leaves the rest', () => {
    const marked = buildDrawList(crn, DEFAULT_APPEARANCE, undefined, emphasis)
    const want = (sat: number) => hsvToRgb(300, sat, 1).map((v) => Math.round(v * 255))
    let n = 0
    for (let k = 0; k < plain.count; k++) {
      if (inRes(k)) {
        n++
        expect(rgb(marked.color, k)).toEqual(want(isC(k) ? HIGHLIGHT_SATURATION * DEFAULT_APPEARANCE.carbonSaturation : HIGHLIGHT_SATURATION))
      } else expect(rgb(marked.color, k)).toEqual(rgb(plain.color, k))
    }
    // Thr21: N, CA, C, O, CB, OG1, CG2.
    expect(n).toBe(7)
  })

  it('marks the residue’s atoms to keep their colour on a white fill, and no others', () => {
    const marked = buildDrawList(crn, DEFAULT_APPEARANCE, undefined, emphasis)
    for (let k = 0; k < plain.count; k++) expect(marked.spot?.[k]).toBe(inRes(k) ? 1 : 0)
    expect(plain.spot?.every((v) => v === 0)).toBe(true)
  })

  it('pales every other atom toward white when asked, and not the residue', () => {
    const marked = buildDrawList(crn, DEFAULT_APPEARANCE, undefined, emphasis)
    const muted = buildDrawList(crn, DEFAULT_APPEARANCE, undefined, { ...emphasis, mute: true })
    for (let k = 0; k < plain.count; k++) {
      if (inRes(k)) expect(rgb(muted.color, k)).toEqual(rgb(marked.color, k))
      else rgb(plain.color, k).forEach((c, j) => expect(Math.abs(rgb(muted.color, k)[j] - (255 - (255 - c) * MUTED))).toBeLessThanOrEqual(1))
    }
  })
})

describe('the legend with highlights', () => {
  const hs = [h(21), h(22, { callout: false, hue: 300 }), h(23, { label: 'Site' })]

  it('names a residue without a callout in the legend, and leaves notes to name the rest', () => {
    const base = legendRows(crn, info, DEFAULT_APPEARANCE)
    const rows = legendRows(crn, info, DEFAULT_APPEARANCE, { highlights: hs, mute: false, style: 'note' })
    expect(rows.slice(base.length).map((r) => [r.name, r.number])).toEqual([['Pro22', undefined]])
  })

  it('keys only the highlights on a white fill, which shows no other colour', () => {
    const rows = legendRows(crn, info, DEFAULT_APPEARANCE, { highlights: hs, mute: false, style: 'note' }, 'white')
    expect(rows.map((r) => r.name)).toEqual(['Pro22'])
    expect(legendRows(crn, info, DEFAULT_APPEARANCE, undefined, 'white')).toEqual([])
  })

  it('numbers balloons in the legend as on the drawing', () => {
    const rows = legendRows(crn, info, DEFAULT_APPEARANCE, { highlights: hs, mute: false, style: 'balloon' })
    const base = legendRows(crn, info, DEFAULT_APPEARANCE).length
    expect(rows.slice(base).map((r) => [r.name, r.number])).toEqual([
      ['Thr21', 1],
      ['Pro22', undefined],
      ['Site', 2],
    ])
    const anchors = calloutAnchors(crn, buildDrawList(crn, DEFAULT_APPEARANCE), [0, 0, 0, 1], hs)
    expect(anchors.map((a) => [a.label, a.number])).toEqual([
      ['Thr21', 1],
      ['Site', 2],
    ])
  })

  it('pales the molecules’ swatches when the rest is muted, as drawn', () => {
    const [plain] = legendRows(crn, info, DEFAULT_APPEARANCE, { highlights: hs, mute: false, style: 'note' })
    const [muted] = legendRows(crn, info, DEFAULT_APPEARANCE, { highlights: hs, mute: true, style: 'note' })
    const v = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16))
    v(plain.colors[0]).forEach((c, j) => expect(Math.abs(v(muted.colors[0])[j] - (255 - (255 - c) * MUTED))).toBeLessThanOrEqual(1))
  })
})

describe('highlight hues', () => {
  it('keeps each hue clear of the ions’ and ligands’ colours, which are as strong', () => {
    const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
    for (const hue of HIGHLIGHT_HUES) {
      expect(apart(hue, DEFAULT_APPEARANCE.ionHue)).toBeGreaterThanOrEqual(25)
      expect(apart(hue, DEFAULT_APPEARANCE.ligandHue)).toBeGreaterThanOrEqual(25)
    }
  })
})

describe('picking residues', () => {
  it('names a residue as the file numbers it and offers the next hue not in use', () => {
    expect(residueName('TYR', 306, '')).toBe('Tyr306')
    expect(residueName('GLN', 100, 'A')).toBe('Gln100A')
    // Nucleotides and modified residues as scientists write them, not 'Da5' or 'Sep3'.
    expect(residueName('DA', 5, '')).toBe('dA5')
    expect(residueName('G', 12, '')).toBe('G12')
    expect(residueName('SEP', 3, '')).toBe('SEP3')
    const i = findResidue(crn, 'A', 21)
    expect(crn.resNames[crn.resName[i]]).toBe('THR')
    expect(findResidue(crn, 'B', 21)).toBe(-1)
    expect(highlightFor(crn, i, [])).toEqual(h(21))
    expect(highlightFor(crn, i, [h(5), h(6, { hue: 300 })]).hue).toBe(190)
    // After the first was removed, its hue is free again rather than doubling the second's.
    expect(highlightFor(crn, i, [h(6, { hue: 300 })]).hue).toBe(2)
  })
})

describe('highlights in project files', () => {
  const source = { kind: 'rcsb' as const, id: '1CRN', name: '1CRN' }

  it('saves and opens them again as they were', () => {
    const p = defaultProject(source)
    p.emphasis = { highlights: [h(21, { label: 'Site A', hue: 300 }), h(40, { insCode: 'A', callout: false })], mute: true, style: 'balloon' }
    expect(parseProject(serializeProject(p, '0.2.0')).emphasis).toEqual(p.emphasis)
  })

  it('drops bad highlights and doubles, and keeps the good ones within bounds', () => {
    const emphasis = {
      mute: 'yes',
      style: 'arrows',
      highlights: [{ chain: 'A', resSeq: 21, label: 'Site A', hue: -30 }, { chain: 'A', resSeq: 21, label: 'again' }, { chain: 5, resSeq: 3 }, { chain: 'B', resSeq: 2.5 }, { chain: 'A', resSeq: 40, insCode: 'AB', callout: false, label: 'x'.repeat(100) }],
    }
    const p = parseProject(JSON.stringify({ schema: 'molecule-studio.project', version: 1, source, emphasis }))
    expect(p.emphasis.mute).toBe(false)
    expect(p.emphasis.style).toBe('note')
    expect(p.emphasis.highlights).toEqual([h(21, { label: 'Site A', hue: 330 }), h(40, { insCode: 'A', callout: false, label: 'x'.repeat(80) })])
  })
})
