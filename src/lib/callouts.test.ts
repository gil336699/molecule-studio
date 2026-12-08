// Callouts to highlighted residues: which atom a leader points at, how the leader and its note are drawn, and the
// room a crop keeps for them.
import { describe, expect, it } from 'vitest'
import { buildDrawList, DEFAULT_APPEARANCE } from '../molecule/appearance'
import type { Highlight } from '../molecule/highlight'
import { parsePdb } from '../molecule/pdb'
import { calloutAnchors, calloutItems, type Anchor } from './callouts'
import { SHEET, type Item } from './scene'

/** A PDB ATOM line in chain A. */
function atom(n: number, name: string, res: string, seq: number, x: number, y: number, z: number) {
  return `ATOM  ${String(n).padStart(5)} ${name.padEnd(4)} ${res.padStart(3)} A${String(seq).padStart(4)}    ${x.toFixed(3).padStart(8)}${y.toFixed(3).padStart(8)}${z.toFixed(3).padStart(8)}  1.00  0.00           C`
}

const one = (seq: number): Highlight => ({ chain: 'A', resSeq: seq, insCode: '', label: '', hue: 2, callout: true })
const FRONT: [number, number, number, number] = [0, 0, 0, 1]
/** Half a turn about the vertical: the back comes to the front. */
const BACK: [number, number, number, number] = [0, 1, 0, 0]

describe('where a callout points', () => {
  it('points at the nearest atom of the residue that nothing covers', () => {
    // Gly1's CA is nearest the viewer but Ala2's CB stands in front of it; Gly1's C, off to the side, is in view.
    const s = parsePdb([atom(1, 'CA', 'GLY', 1, 0, 0, 0), atom(2, 'C', 'GLY', 1, 6, 0, -1), atom(3, 'CB', 'ALA', 2, 0, 0, 3)].join('\n'), 'TEST')
    const list = buildDrawList(s, DEFAULT_APPEARANCE)
    const c = [...Array(list.count).keys()].find((k) => s.atomNames[s.atomName[list.atom[k]]] === 'C')!
    const [a] = calloutAnchors(s, list, FRONT, [one(1)])
    expect(a.x).toBeCloseTo(list.position[c * 3], 5)
    expect(a.hidden).toBe(false)
    expect(a.label).toBe('Gly1')
    expect(a.number).toBe(1)
  })

  it('marks a residue hidden when every atom of it is covered, and not once the view turns it to the front', () => {
    const s = parsePdb([atom(1, 'CA', 'GLY', 1, 0, 0, 0), atom(2, 'CB', 'ALA', 2, 0, 0, 3)].join('\n'), 'TEST')
    const list = buildDrawList(s, DEFAULT_APPEARANCE)
    expect(calloutAnchors(s, list, FRONT, [one(1)])[0].hidden).toBe(true)
    expect(calloutAnchors(s, list, BACK, [one(1)])[0].hidden).toBe(false)
  })

  it('numbers only the highlights that have callouts, in order, and uses their own labels', () => {
    const s = parsePdb([atom(1, 'CA', 'GLY', 1, 0, 0, 0), atom(2, 'CA', 'ALA', 2, 4, 0, 0), atom(3, 'CA', 'SER', 3, 8, 0, 0)].join('\n'), 'TEST')
    const list = buildDrawList(s, DEFAULT_APPEARANCE)
    const hs = [one(1), { ...one(2), callout: false }, { ...one(3), label: ' Ser3 site ' }]
    expect(calloutAnchors(s, list, FRONT, hs).map((a) => [a.label, a.number])).toEqual([
      ['Gly1', 1],
      ['Ser3 site', 2],
    ])
  })
})

describe('how a callout is drawn', () => {
  // The molecule spans 400 x 200 px in the middle of a 1000 x 700 frame.
  const box = { minX: -20, maxX: 20, minY: -10, maxY: 10 }
  const view = { scale: 10, pan: [0, 0] as [number, number] }
  const at = (x: number, y: number, more: Partial<Anchor> = {}): Anchor => ({ x, y, r: 1.6, top: y + 2, middle: x, hidden: false, label: 'Tyr306', number: 1, hue: 2, ...more })
  const draw = (anchors: Anchor[], style: 'note' | 'balloon' | 'label' = 'note', dims = false) => calloutItems(anchors, box, view, 1000, 700, 1, style, dims)
  const lines = (items: Item[]) => items.filter((i): i is Extract<Item, { t: 'line' }> => i.t === 'line' && i.color === SHEET.ink)
  const texts = (items: Item[]) => items.filter((i): i is Extract<Item, { t: 'text' }> => i.t === 'text')

  it('runs a leader from a dot on the residue, at a slant, to a level shoulder and the note', () => {
    // The anchor is at (350, 300) px, upper left: the leader rises away from the middle, to the left.
    const items = draw([at(-15, 5)])
    expect(items.every((i) => i.layer === 'Callouts')).toBe(true)
    const dot = items.find((i) => i.t === 'circle' && i.fill === SHEET.ink)!
    expect(dot).toMatchObject({ cx: 350, cy: 300, r: 2.5 })
    const [lead, shoulder] = lines(items)
    expect([lead.x1, lead.y1]).toEqual([350, 300])
    // About 27°: rising half as much as it runs.
    expect(lead.y1 - lead.y2).toBeCloseTo(0.5 * (lead.x1 - lead.x2), 6)
    expect(lead.x2).toBeLessThan(300)
    expect(shoulder.y1).toBe(shoulder.y2)
    expect(shoulder.x2).toBeLessThan(shoulder.x1)
    const [note] = texts(items)
    expect(note).toMatchObject({ text: 'Tyr306', anchor: 'end', y: shoulder.y1 + 4 })
    expect(note.x).toBeLessThan(shoulder.x2)
  })

  it('casts a white casing under the leader so it reads over the outlines', () => {
    const items = draw([at(-15, 5)])
    const casing = items.find((i) => i.t === 'line' && i.color === SHEET.mat)!
    const [lead] = lines(items)
    expect(casing).toMatchObject({ x1: lead.x1, y1: lead.y1, x2: lead.x2, y2: lead.y2 })
    expect((casing as { width: number }).width).toBeGreaterThan(lead.width)
    expect(items.indexOf(casing)).toBeLessThan(items.indexOf(lead))
  })

  it('dashes the leader to a hidden residue', () => {
    expect(lines(draw([at(-15, 5)]))[0].dash).toBeUndefined()
    expect(lines(draw([at(-15, 5, { hidden: true })]))[0].dash).toEqual([4, 3])
  })

  it('keeps notes on one side a line apart', () => {
    const notes = texts(draw([at(-15, 5, { label: 'One' }), at(-15, 5, { label: 'Two' })]))
    expect(notes).toHaveLength(2)
    expect(Math.abs(notes[0].y - notes[1].y)).toBeGreaterThanOrEqual(18)
  })

  it('puts a residue on the right in the right column, beyond the height dimension', () => {
    const items = draw([at(15, -5)], 'note', true)
    const [lead] = lines(items)
    // The molecule's right edge is at 700 px; the dimension takes 36 px more, then the gap.
    expect(lead.x2).toBe(750)
    // Lower half: the leader falls away from the middle.
    expect(lead.y2).toBeGreaterThan(lead.y1)
    expect(texts(items)[0].anchor).toBe('start')
  })

  it('ends a balloon’s leader on its circle and puts the number in it', () => {
    const items = draw([at(-15, 5, { number: 3 })], 'balloon')
    const ring = items.find((i) => i.t === 'circle' && i.fill === SHEET.mat && i.stroke === SHEET.ink) as Extract<Item, { t: 'circle' }>
    const [lead] = lines(items)
    expect(Math.hypot(lead.x2 - ring.cx, lead.y2 - ring.cy)).toBeCloseTo(ring.r, 6)
    expect(texts(items).map((t) => t.text)).toEqual(['3'])
  })

  it('stands a label over the residue, with a halo and no leader', () => {
    const items = draw([at(-15, 5)], 'label')
    expect(lines(items)).toHaveLength(0)
    const [label] = texts(items)
    // The residue's top is 7 Å up: 280 px; the label stands 5 px over it, across its middle.
    expect(label).toMatchObject({ x: 350, y: 275, anchor: 'middle', halo: SHEET.mat })
  })
})
