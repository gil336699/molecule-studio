// The membrane on the drawing: its two planes as phantom lines, labelled Outside and Inside when the file says which
// side is which, with the distance between them dimensioned as the molecule's own size is. The line is ISO 128-2:2020
// type 05, long-dashed double-dotted (long dash 24d, gaps 3d, dots of d); ISO 128-24 gives it, as 05.1, for outlines
// of adjacent parts. Drawn when the membrane is level and seen edge-on, as in the Front and Side views; seen at a
// slant, a plane is not a line.
import type { Membrane } from '../molecule/membrane'
import { MARK_STYLE, rotationRows, type Box } from './marks'
import { SHEET, type Item } from './scene'
import { formatLength } from './units'

/** The membrane's planes in a view: their heights in Å up the view (the outer plane's and the inner's). */
export interface Planes {
  outer: number
  inner: number
  sided: boolean
  /** What the planes are: the hydrocarbon core's boundaries or a bilayer's phosphate sheets. */
  planes: Membrane['planes']
}

/** Level: the normal within 8° of the view's vertical. */
const LEVEL = Math.cos((8 * Math.PI) / 180)

/** Sheet px a crop keeps left of the molecule for the planes' dimension and the lines' ends. */
export const PLANE_ROOM = 34

/** The planes in a view turned by `rotation`, for a membrane in the draw list's coordinates; null unless level. */
export function planesInView(m: Membrane | null | undefined, rotation: readonly [number, number, number, number]): Planes | null {
  if (!m) return null
  const [, r1] = rotationRows(rotation)
  const up = r1[0] * m.normal[0] + r1[1] * m.normal[1] + r1[2] * m.normal[2]
  if (Math.abs(up) < LEVEL) return null
  const mid = r1[0] * m.center[0] + r1[1] * m.center[1] + r1[2] * m.center[2]
  return { outer: mid + up * m.halfThickness, inner: mid - up * m.halfThickness, sided: m.sided, planes: m.planes }
}

/** The planes as drawing items, in px of a frame `width` x `height` at (ox, oy); `view` places Å on the frame. */
export function planeItems(
  p: Planes,
  box: Box,
  view: { scale: number; pan: readonly [number, number] },
  width: number,
  height: number,
  u: number,
  o: { dimensions: boolean; lengthUnit: 'A' | 'nm' },
  ox = 0,
  oy = 0,
): Item[] {
  const sx = (x: number) => ox + width / 2 + (x - view.pan[0]) * view.scale
  const sy = (y: number) => oy + height / 2 - (y - view.pan[1]) * view.scale
  const items: Item[] = []
  const left = sx(box.minX)
  const right = sx(box.maxX)
  const yo = sy(p.outer)
  const yi = sy(p.inner)
  // The dimension stands left of the molecule; the lines run from just past it to just past the molecule's right.
  const xd = left - 16 * u
  const x0 = xd - 8 * u
  const x1 = right + 10 * u
  const dash = [24, 3, 1, 3, 1, 3].map((v) => v * u)
  for (const y of [yo, yi]) items.push({ t: 'line', layer: 'Membrane', x1: x0, y1: y, x2: x1, y2: y, width: u, color: SHEET.ink2, dash })
  if (p.sided) {
    // Each label on its plane's far side from the other plane, over the molecule if it must, so with a casing.
    const label = (text: string, y: number, away: number) =>
      items.push({ t: 'text', layer: 'Membrane', x: xd + 6 * u, y: y + (away < 0 ? -5 * u : 13 * u), text, size: 11 * u, font: 'mono', weight: 600, color: SHEET.ink2, anchor: 'start', halo: SHEET.mat, haloWidth: 3 * u })
    label('OUTSIDE', yo, Math.sign(yo - yi))
    label('INSIDE', yi, Math.sign(yi - yo))
  }
  if (o.dimensions) {
    const top = Math.min(yo, yi)
    const bottom = Math.max(yo, yi)
    const text = formatLength(Math.abs(p.outer - p.inner), o.lengthUnit)
    const tick = 4 * u
    const half = (text.length * 7.3 + 10) * u * 0.5
    const mid = (top + bottom) / 2
    const red = SHEET.red
    if (bottom - top > 2 * half + 8 * u) {
      items.push({ t: 'line', layer: 'Dimensions', x1: xd, y1: top, x2: xd, y2: mid - half, width: MARK_STYLE['dim-line'] * u, color: red })
      items.push({ t: 'line', layer: 'Dimensions', x1: xd, y1: mid + half, x2: xd, y2: bottom, width: MARK_STYLE['dim-line'] * u, color: red })
      items.push({ t: 'text', layer: 'Dimensions', x: xd + 4 * u, y: mid, text, size: MARK_STYLE['dim-text'] * u, font: 'mono', color: red, anchor: 'middle', rotate: -90 })
    } else {
      items.push({ t: 'line', layer: 'Dimensions', x1: xd, y1: top, x2: xd, y2: bottom, width: MARK_STYLE['dim-line'] * u, color: red })
      items.push({ t: 'text', layer: 'Dimensions', x: xd - 6 * u, y: mid, text, size: MARK_STYLE['dim-text'] * u, font: 'mono', color: red, anchor: 'middle', rotate: -90 })
    }
    for (const y of [top, bottom]) items.push({ t: 'line', layer: 'Dimensions', x1: xd - tick, y1: y + tick, x2: xd + tick, y2: y - tick, width: MARK_STYLE['dim-tick'] * u, color: red })
  }
  return items
}
