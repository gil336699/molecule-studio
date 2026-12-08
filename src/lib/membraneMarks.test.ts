// The membrane on the drawing and the section through a bilayer: the planes a view sees level, how they are drawn,
// the room a crop keeps for them, and the lipids a section cuts away (from the box, the callouts and the set).
import { describe, expect, it } from 'vitest'
import { buildDrawList, DEFAULT_APPEARANCE } from '../molecule/appearance'
import type { Membrane } from '../molecule/membrane'
import { parsePdb } from '../molecule/pdb'
import { KIND } from '../molecule/structure'
import { PRESETS, cloneRecipe } from '../illustrate/recipe'
import { calloutAnchors, calloutItems, type Anchor } from './callouts'
import { layoutSet } from './drawingSet'
import { cutAway, drawnBox, viewBox, type Spheres } from './marks'
import { PLANE_ROOM, planeItems, planesInView, type Planes } from './membraneMarks'
import { DEFAULT_EXPORT, DEFAULT_SHEET, type SheetOptions } from './project'
import { legendSize, overlayItems, planSheet, type PlanInput } from './sheetLayout'
import type { Item } from './scene'

const FRONT: [number, number, number, number] = [0, 0, 0, 1]
/** Half a turn about the view's depth: the membrane upside down. */
const FLIPPED: [number, number, number, number] = [0, 0, 1, 0]
/** Half a turn about the vertical: the back comes to the front. */
const BACK: [number, number, number, number] = [0, 1, 0, 0]
/** A turn of `deg` about the view's depth. */
const roll = (deg: number): [number, number, number, number] => [0, 0, Math.sin((deg * Math.PI) / 360), Math.cos((deg * Math.PI) / 360)]

const opm: Membrane = { normal: [0, 1, 0], center: [0, 2, 0], halfThickness: 15, planes: 'core', sided: true }

describe('the planes a view sees', () => {
  it('are level in the front view, the outer plane up, and upside down when the view is', () => {
    expect(planesInView(opm, FRONT)).toEqual({ outer: 17, inner: -13, sided: true, planes: 'core' })
    const p = planesInView(opm, FLIPPED)!
    expect(p.outer).toBeCloseTo(-17)
    expect(p.inner).toBeCloseTo(13)
  })

  it('are left out when the membrane is tilted in the view, and when there is none', () => {
    expect(planesInView(opm, roll(5))).not.toBeNull()
    expect(planesInView(opm, roll(30))).toBeNull()
    // Seen from above, the membrane is a face, not an edge.
    expect(planesInView(opm, [Math.SQRT1_2, 0, 0, Math.SQRT1_2])).toBeNull()
    expect(planesInView(null, FRONT)).toBeNull()
  })
})

describe('how the planes are drawn', () => {
  // The molecule spans 400 x 200 px in the middle of a 1000 x 700 frame; the planes are 300 px apart.
  const box = { minX: -20, maxX: 20, minY: -10, maxY: 10 }
  const view = { scale: 10, pan: [0, 0] as [number, number] }
  const planes: Planes = { outer: 15, inner: -15, sided: true, planes: 'core' }
  const draw = (p: Planes = planes, dimensions = true) => planeItems(p, box, view, 1000, 700, 1, { dimensions, lengthUnit: 'A' }, 0, 0)
  const on = (items: Item[], layer: string) => items.filter((i) => i.layer === layer)
  const texts = (items: Item[]) => items.filter((i): i is Extract<Item, { t: 'text' }> => i.t === 'text')

  it('as two phantom lines across the molecule, on their own layer', () => {
    const lines = on(draw(), 'Membrane').filter((i): i is Extract<Item, { t: 'line' }> => i.t === 'line')
    expect(lines.map((l) => l.y1)).toEqual([200, 500])
    for (const l of lines) {
      expect(l.y2).toBe(l.y1)
      // Long dash, two dots: three gaps and two dots between the dashes.
      expect(l.dash).toEqual([24, 3, 1, 3, 1, 3])
      expect(l.x1).toBeLessThan(300)
      expect(l.x2).toBeGreaterThan(700)
    }
  })

  it('labelled outside and inside on their far sides, when the file says which is which', () => {
    const [outside, inside] = texts(on(draw(), 'Membrane'))
    expect(outside.text).toBe('OUTSIDE')
    expect(outside.y).toBeLessThan(200)
    expect(inside.text).toBe('INSIDE')
    expect(inside.y).toBeGreaterThan(500)
    // Upside down, each label is still beyond its own plane.
    const [o2, i2] = texts(on(draw({ ...planes, outer: -15, inner: 15 }), 'Membrane'))
    expect(o2.y).toBeGreaterThan(500)
    expect(i2.y).toBeLessThan(200)
    expect(texts(draw({ ...planes, sided: false }))).toHaveLength(1)
  })

  it('with the distance between them dimensioned left of the molecule, when dimensions are on', () => {
    const dims = on(draw(), 'Dimensions')
    expect(texts(dims).map((t) => t.text)).toEqual(['30.0 Å'])
    for (const i of dims) if (i.t === 'line') expect(Math.max(i.x1, i.x2)).toBeLessThan(300)
    expect(on(draw(planes, false), 'Dimensions')).toHaveLength(0)
  })
})

describe('the room a crop keeps for the planes', () => {
  const recipe = cloneRecipe(PRESETS.drawing.recipe)
  const box = { minX: -20, maxX: 20, minY: -10, maxY: 10 }
  const planes: Planes = { outer: 15, inner: -15, sided: true, planes: 'core' }
  const plan = (p: Planes | null, sheet: Partial<SheetOptions> = {}) => {
    const s = { ...DEFAULT_SHEET, ...sheet }
    const input: PlanInput = { stage: { width: 1000, height: 700 }, view: { scale: 10, pan: [0, 0] }, box, sheet: s, options: { ...DEFAULT_EXPORT, shape: 'molecule', unit: 'px' }, recipe, legend: legendSize([]), planes: p }
    return planSheet(input).rect
  }

  it('is a column left of the molecule, only while the planes are drawn', () => {
    const without = plan(null)
    const withPlanes = plan(planes)
    expect(withPlanes.w - without.w).toBeCloseTo(PLANE_ROOM)
    expect(without.x - withPlanes.x).toBeCloseTo(PLANE_ROOM)
    expect(plan(planes, { membrane: false })).toEqual(without)
  })

  it('and the overlay draws them only when they are on', () => {
    const sheet = (membrane: boolean) => ({ ...DEFAULT_SHEET, membrane })
    const items = (membrane: boolean) => overlayItems({ width: 1000, height: 700, pictureHeight: 700, unit: 1, sheet: sheet(membrane), legend: [], title: [], stacked: false, single: { box, scale: 10, pan: [0, 0], planes } })
    expect(items(true).some((i) => i.layer === 'Membrane')).toBe(true)
    expect(items(false).some((i) => i.layer === 'Membrane')).toBe(false)
  })

  it('moves the left callouts out past the planes’ dimension', () => {
    const a: Anchor = { x: -15, y: 0, r: 1.6, top: 2, middle: -15, hidden: false, label: 'Tyr306', number: 1, hue: 2 }
    const minX = (items: Item[]) => Math.min(...items.flatMap((i) => (i.t === 'line' ? [i.x1, i.x2] : i.t === 'text' ? [i.x] : [])))
    const view = { scale: 10, pan: [0, 0] as [number, number] }
    const shift = minX(calloutItems([a], box, view, 1000, 700, 1, 'note', true, 0)) - minX(calloutItems([a], box, view, 1000, 700, 1, 'note', true, PLANE_ROOM))
    expect(shift).toBeCloseTo(PLANE_ROOM)
  })
})

/** Spheres for the cut: a protein sphere at the origin, and a lipid of two spheres at depth `z` (middle `z`). */
function spheres(z: number): Spheres {
  return {
    position: new Float32Array([0, 0, 0, 30, 0, z - 1, 30, 0, z + 1]),
    radius: new Float32Array([2, 2, 2]),
    count: 3,
    cut: new Float32Array([0, 0, 0, 0, 30, 0, z, 1, 30, 0, z, 1]),
    // Just behind the protein sphere, whose own entry (no group) sits at the origin: only lipids are cut.
    cutCenter: [0, 0, -1],
  }
}

describe('the section’s cut', () => {
  it('takes away whole lipids in front of the protein’s middle, never the protein', () => {
    expect([...cutAway(spheres(10), FRONT)!]).toEqual([0, 1, 1])
    expect([...cutAway(spheres(-10), FRONT)!]).toEqual([0, 0, 0])
  })

  it('turns with the view: from the back, the lipids behind come away instead', () => {
    expect([...cutAway(spheres(10), BACK)!]).toEqual([0, 0, 0])
    expect([...cutAway(spheres(-10), BACK)!]).toEqual([0, 1, 1])
  })

  it('leaves the cut lipids out of the box the marks measure', () => {
    const l = spheres(10)
    expect(viewBox(l.position, l.radius, l.count, FRONT).maxX).toBeCloseTo(32)
    expect(drawnBox(l, FRONT).maxX).toBeCloseTo(2)
    expect(drawnBox(spheres(-10), FRONT).maxX).toBeCloseTo(32)
    expect(cutAway({ ...l, cut: undefined }, FRONT)).toBeNull()
  })
})

/** One fixed-column PDB ATOM line. */
function line(serial: number, name: string, res: string, chain: string, seq: number, [x, y, z]: number[]) {
  const nm = name.length < 4 ? ' ' + name.padEnd(3) : name
  return `ATOM  ${String(serial).padStart(5)} ${nm} ${res.padEnd(4)}${chain}${String(seq).padStart(4)}    ${x.toFixed(3).padStart(8)}${y.toFixed(3).padStart(8)}${z.toFixed(3).padStart(8)}  1.00  0.00           ${name[0]}`
}

/**
 * A simulation file: a glycine at the origin in a bilayer level across y (phosphates 38 Å apart), and one lipid's
 * tail right in front of the glycine, which covers it unless the section takes it away.
 */
function membraneProtein() {
  const lines = [line(1, 'CA', 'GLY', 'A', 1, [0, 0, 0])]
  let n = 2
  let seq = 100
  for (let x = -40; x <= 40; x += 10)
    for (let z = -40; z <= 40; z += 10)
      for (const side of [-1, 1]) {
        lines.push(line(n++, 'P', 'POPC', ' ', seq, [x, side * 19, z]))
        lines.push(line(n++, 'C2', 'POPC', ' ', seq++, [x, side * 9, z]))
      }
  lines.push(line(n++, 'C1', 'POPC', ' ', seq, [0, 0, 3]))
  lines.push(line(n++, 'C2', 'POPC', ' ', seq, [0, 0, 5]))
  return parsePdb(lines.join('\n'), 'TEST')
}

describe('a section through a bilayer', () => {
  const s = membraneProtein()

  it('is made for a bilayer found from its lipids, with each lipid cut whole', () => {
    expect(s.membrane?.planes).toBe('phosphate')
    const l = buildDrawList(s, DEFAULT_APPEARANCE)
    expect(l.cut).toBeDefined()
    const middles = new Map<number, string>()
    for (let i = 0; i < l.count; i++) {
      const lipid = s.kind[l.atom[i]] === KIND.lipid
      expect(l.cut![i * 4 + 3]).toBe(lipid ? 1 : 0)
      if (!lipid) continue
      const m = [...l.cut!.slice(i * 4, i * 4 + 3)].map((v) => v.toFixed(3)).join()
      const r = s.residue[l.atom[i]]
      expect(middles.get(r) ?? m).toBe(m)
      middles.set(r, m)
    }
  })

  it('is not made when the switch is off, or for OPM’s marked core, which has no lipids to cut', () => {
    expect(buildDrawList(s, { ...DEFAULT_APPEARANCE, section: false }).cut).toBeUndefined()
    const core = { ...s, membrane: { ...s.membrane!, planes: 'core' as const } }
    expect(buildDrawList(core, DEFAULT_APPEARANCE).cut).toBeUndefined()
  })

  it('uncovers what the cut lipids hid from a callout', () => {
    const gly = { chain: 'A', resSeq: 1, insCode: '', label: '', hue: 2, callout: true }
    expect(calloutAnchors(s, buildDrawList(s, { ...DEFAULT_APPEARANCE, section: false }), FRONT, [gly])[0].hidden).toBe(true)
    expect(calloutAnchors(s, buildDrawList(s, DEFAULT_APPEARANCE), FRONT, [gly])[0].hidden).toBe(false)
  })

  it('shapes the drawing set, whose front and side see the planes and whose top does not', () => {
    const l = buildDrawList(s, DEFAULT_APPEARANCE)
    const { cells } = layoutSet(l, [[1, 0, 0], [0, 1, 0], [0, 0, 1]], 800, 600, 1)
    const by = Object.fromEntries(cells.map((c) => [c.view, c]))
    expect(by.front.planes).not.toBeNull()
    expect(by.side.planes).not.toBeNull()
    expect(by.top.planes).toBeNull()
    expect(by.front.planes!.outer - by.front.planes!.inner).toBeCloseTo(38, 0)
    const sheet = (membrane: boolean) => ({ ...DEFAULT_SHEET, layout: 'set' as const, membrane })
    const drawn = (membrane: boolean) => overlayItems({ width: 800, height: 600, pictureHeight: 600, unit: 1, sheet: sheet(membrane), legend: [], title: [], stacked: false, set: { cells, scale: 2 } })
    // Two phantom lines in each of the front and side views.
    expect(drawn(true).filter((i) => i.layer === 'Membrane' && i.t === 'line')).toHaveLength(4)
    expect(drawn(false).some((i) => i.layer === 'Membrane')).toBe(false)
  })
})
