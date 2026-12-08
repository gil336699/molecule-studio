import { describe, expect, it } from 'vitest'
import { PRESETS } from '../illustrate/recipe'
import { DEFAULT_APPEARANCE } from '../molecule/appearance'
import { REP_FEATURE } from '../molecule/representation'
import { featureOf, LINE_FIT, lineWeights } from './lineWeights'

const drawing = PRESETS.drawing.recipe
const fixed = { ...LINE_FIT, mode: 'fixed' as const }

describe('line weights against scale', () => {
  it('keeps the weights as set close up, where the parts are wide', () => {
    // Crambin's atoms filling a screen: 3 Å at 30 px per Å is 90 px.
    const close = lineWeights(drawing, 1, 90, LINE_FIT)
    expect(close).toEqual(lineWeights(drawing, 1, 90, fixed))
    expect(close.inside).toBe(1)
    expect(close.outline).toBeCloseTo((2 * drawing.drawing.outline - 1) * drawing.lineWeight)
  })

  it('thins the lines on parts too small to hold them, and fades the inside lines below half a pixel', () => {
    // GroEL's sticks in a figure: 0.54 Å at 4 px per Å is about 2 px.
    const far = lineWeights(drawing, 1, 0.54 * 4, LINE_FIT)
    expect(far.step).toBe(0.5)
    expect(far.inside).toBeCloseTo((0.12 * 0.54 * 4) / 0.5)
    expect(far.inside).toBeLessThan(1)
    expect(far.chain).toBeLessThanOrEqual(0.3 * 0.54 * 4)
    // Set as they are, they would fill the sticks in.
    expect(lineWeights(drawing, 1, 0.54 * 4, fixed).outline).toBeGreaterThan(3)
  })

  it('thins Illustrate’s lines twice as soon, as its kernel looks two steps each way', () => {
    // GroEL–GroES's atoms in a figure: 3 Å at 3.8 px per Å (supersampled) is 11.4 px. Black and white drew 58 % of
    // it in ink there, as the fit left its weight at 1.
    const bw = PRESETS.ink.recipe
    expect(lineWeights(drawing, 1, 11.4, LINE_FIT).step).toBe(1)
    const w = lineWeights(bw, 1, 11.4, LINE_FIT)
    expect(w.step).toBeCloseTo((0.12 * 11.4) / 2)
    expect(w.inside).toBe(1)
    // And it fades below half a pixel, as the drawing's lines do, at twice the width.
    const thin = lineWeights(bw, 1, 0.54 * 4, LINE_FIT)
    expect(thin.step).toBe(0.5)
    expect(thin.inside).toBeCloseTo((0.12 * 0.54 * 4) / 2 / 0.5)
  })

  it('never thins the outline below a pixel of the screen, so the drawing keeps its edge', () => {
    for (const step of [1, 2, 4]) {
      const w = lineWeights(drawing, step, 0.1, LINE_FIT)
      expect(w.outline).toBe(step)
    }
    // Unless it is off.
    expect(lineWeights({ ...drawing, drawing: { ...drawing.drawing, outline: 1 } }, 1, 0.1, LINE_FIT).outline).toBe(0)
  })

  it('takes the thinnest part from the representation, or from the smallest atom drawn', () => {
    const spheres = { count: 3, radius: Float32Array.from([1.9, 0.6, 1.55]), rep: undefined }
    // Hydrogens (under 1 Å) don't count: they sit inside their atom.
    expect(featureOf(spheres)).toBeCloseTo(3.1)
    expect(featureOf({ ...spheres, rep: { kind: 'sticks', spheres: null, mesh: null, reach: null, stats: { triangles: 0, ms: 0 } } })).toBe(REP_FEATURE.sticks)
    expect(featureOf({ count: 0, radius: new Float32Array(0), rep: undefined })).toBe(3)
    expect(DEFAULT_APPEARANCE.representation).toBe('spacefill')
  })
})
