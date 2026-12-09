// The drawing's marks: dimension lines for the molecule's width and height, and a block scale bar, in the style of
// gil336699.github.io (redline dimensions with slash ticks, mono lettering, solid and open scale blocks). The same
// marks go on screen, into PNG and into SVG, so an export shows what the view shows.
import { formatLength, niceLength } from './units'

export interface Box {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export type Mark =
  | { kind: 'line'; role: 'dim-line' | 'dim-tick' | 'dim-ext'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'rect'; role: 'bar-solid' | 'bar-open'; x: number; y: number; w: number; h: number }
  | { kind: 'text'; role: 'dim-text' | 'bar-text'; x: number; y: number; text: string; anchor: 'start' | 'middle' | 'end'; rotate: number }

/** Line widths and text size of each role, in sheet pixels (CSS px on screen; 1/96 in on paper). */
export const MARK_STYLE = {
  'dim-line': 1,
  'dim-tick': 1.5,
  'dim-ext': 0.75,
  'bar-solid': 1,
  'bar-open': 1,
  'dim-text': 12,
  'bar-text': 11,
} as const

/** Rows of the rotation matrix of a quaternion x, y, z, w: view x, y and z of a point are rows . point. */
export function rotationRows(q: readonly [number, number, number, number]): number[][] {
  const [x, y, z, w] = q
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ]
}

/** Spheres to draw, with the cutaway that may take some away (see `cutAway`). */
export interface Spheres {
  position: Float32Array
  radius: Float32Array
  count: number
  /** Per sphere: the middle of its cut group (a lipid) and 1 if the cutaway may take it, else 0. */
  cut?: Float32Array
  /** The point the cutaway's plane passes through, facing the viewer: the protein's middle. */
  cutCenter?: [number, number, number]
  /** What a representation draws in place of every sphere at its radius (RepGeometry). */
  rep?: { spheres: { index: Uint32Array; radius: Float32Array } | null; mesh: { position: Float32Array } | null }
}

/**
 * The spheres a view's cutaway takes away: those of lipids whose middle is nearer the viewer than the protein's
 * middle. Null when there is no cutaway. The renderer makes the same cut on the graphics card (ATOM_VERTEX).
 */
export function cutAway(l: Spheres, rotation: readonly [number, number, number, number]): Uint8Array | null {
  if (!l.cut || !l.cutCenter) return null
  const [, , r2] = rotationRows(rotation)
  const zc = r2[0] * l.cutCenter[0] + r2[1] * l.cutCenter[1] + r2[2] * l.cutCenter[2]
  const out = new Uint8Array(l.count)
  for (let i = 0; i < l.count; i++) {
    if (l.cut[i * 4 + 3] < 0.5) continue
    if (r2[0] * l.cut[i * 4] + r2[1] * l.cut[i * 4 + 1] + r2[2] * l.cut[i * 4 + 2] > zc) out[i] = 1
  }
  return out
}

/**
 * The box of what a view draws: the spheres its cutaway takes away left out. With a representation, its own spheres
 * at the sizes it draws them, and every point of its ribbons or surface, so dimensions measure what is drawn.
 */
export function drawnBox(l: Spheres, rotation: readonly [number, number, number, number]): Box {
  const skip = cutAway(l, rotation)
  const only = l.rep?.spheres
  if (!only) return viewBox(l.position, l.radius, l.count, rotation, skip)
  const [r0, r1] = rotationRows(rotation)
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (let n = 0; n < only.index.length; n++) {
    const j = only.index[n]
    if (skip && skip[j]) continue
    const px = l.position[j * 3]
    const py = l.position[j * 3 + 1]
    const pz = l.position[j * 3 + 2]
    const x = r0[0] * px + r0[1] * py + r0[2] * pz
    const y = r1[0] * px + r1[1] * py + r1[2] * pz
    const r = only.radius[n]
    if (x - r < minX) minX = x - r
    if (x + r > maxX) maxX = x + r
    if (y - r < minY) minY = y - r
    if (y + r > maxY) maxY = y + r
  }
  const m = l.rep?.mesh?.position
  if (m)
    for (let v = 0; v < m.length; v += 3) {
      const x = r0[0] * m[v] + r0[1] * m[v + 1] + r0[2] * m[v + 2]
      const y = r1[0] * m[v] + r1[1] * m[v + 1] + r1[2] * m[v + 2]
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  if (!Number.isFinite(minX)) return { minX: -1, maxX: 1, minY: -1, maxY: 1 }
  return { minX, maxX, minY, maxY }
}

/** The molecule's outline box in the view, in Å from its centre, spheres included; `skip` marks spheres left out. */
export function viewBox(position: Float32Array, radius: Float32Array, count: number, rotation: readonly [number, number, number, number], skip?: Uint8Array | null): Box {
  const [r0, r1] = rotationRows(rotation)
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let any = false
  for (let i = 0; i < count; i++) {
    if (skip && skip[i]) continue
    any = true
    const px = position[i * 3]
    const py = position[i * 3 + 1]
    const pz = position[i * 3 + 2]
    const x = r0[0] * px + r0[1] * py + r0[2] * pz
    const y = r1[0] * px + r1[1] * py + r1[2] * pz
    const r = radius[i]
    if (x - r < minX) minX = x - r
    if (x + r > maxX) maxX = x + r
    if (y - r < minY) minY = y - r
    if (y + r > maxY) maxY = y + r
  }
  if (!any) return { minX: -1, maxX: 1, minY: -1, maxY: 1 }
  return { minX, maxX, minY, maxY }
}

/** Scale (px per Å) and pan (Å) that fit the box in a frame, filling `fill` of it, centred. */
export function fitBox(box: Box, width: number, height: number, fill = 0.78): { scale: number; pan: [number, number] } {
  const w = Math.max(box.maxX - box.minX, 1)
  const h = Math.max(box.maxY - box.minY, 1)
  return { scale: Math.min(width / w, height / h) * fill, pan: [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2] }
}

export interface MarkOptions {
  dimensions: boolean
  scaleBar: boolean
  /** Lengths in Å or nm. */
  lengthUnit: 'A' | 'nm'
  /** Sheet pixel in output pixels: 1 on screen, dpi / 96 in a print. */
  unit: number
  /** Output px the scale bar is raised by, to sit over the legend when there is no room beside it. */
  barLift?: number
}

/** The marks for a frame of `width` x `height` output px, the view at `scale` px per Å and `pan` Å. */
export function sheetMarks(box: Box, view: { scale: number; pan: readonly [number, number] }, width: number, height: number, o: MarkOptions): Mark[] {
  const u = o.unit
  const marks: Mark[] = []
  const sx = (x: number) => width / 2 + (x - view.pan[0]) * view.scale
  const sy = (y: number) => height / 2 - (y - view.pan[1]) * view.scale
  const edge = 14 * u
  if (o.dimensions) {
    const left = sx(box.minX)
    const right = sx(box.maxX)
    const top = sy(box.maxY)
    const bottom = sy(box.minY)
    const gap = 4 * u
    const offset = 22 * u
    const tick = 4 * u
    const textGap = (text: string) => (text.length * 7.3 + 10) * u
    // Width, under the molecule.
    const y = Math.min(bottom + offset, height - edge)
    const wText = formatLength(Math.max(0, box.maxX - box.minX), o.lengthUnit)
    marks.push({ kind: 'line', role: 'dim-ext', x1: left, y1: bottom + gap, x2: left, y2: y + tick * 1.5 })
    marks.push({ kind: 'line', role: 'dim-ext', x1: right, y1: bottom + gap, x2: right, y2: y + tick * 1.5 })
    const mid = (left + right) / 2
    const half = textGap(wText) / 2
    if (right - left > 2 * half + 8 * u) {
      marks.push({ kind: 'line', role: 'dim-line', x1: left, y1: y, x2: mid - half, y2: y })
      marks.push({ kind: 'line', role: 'dim-line', x1: mid + half, y1: y, x2: right, y2: y })
      marks.push({ kind: 'text', role: 'dim-text', x: mid, y: y + 4 * u, text: wText, anchor: 'middle', rotate: 0 })
    } else {
      marks.push({ kind: 'line', role: 'dim-line', x1: left, y1: y, x2: right, y2: y })
      // Under a short dimension the label is wider than the molecule; it stays on the sheet.
      const reach = (wText.length * 7.3 * u) / 2 + 3 * u
      marks.push({ kind: 'text', role: 'dim-text', x: Math.max(reach, Math.min(mid, width - reach)), y: y + 16 * u, text: wText, anchor: 'middle', rotate: 0 })
    }
    for (const x of [left, right]) marks.push({ kind: 'line', role: 'dim-tick', x1: x - tick, y1: y + tick, x2: x + tick, y2: y - tick })
    // Height, to the right.
    const x = Math.min(right + offset, width - edge)
    const hText = formatLength(Math.max(0, box.maxY - box.minY), o.lengthUnit)
    marks.push({ kind: 'line', role: 'dim-ext', x1: right + gap, y1: top, x2: x + tick * 1.5, y2: top })
    marks.push({ kind: 'line', role: 'dim-ext', x1: right + gap, y1: bottom, x2: x + tick * 1.5, y2: bottom })
    const vmid = (top + bottom) / 2
    const vhalf = textGap(hText) / 2
    if (bottom - top > 2 * vhalf + 8 * u) {
      marks.push({ kind: 'line', role: 'dim-line', x1: x, y1: top, x2: x, y2: vmid - vhalf })
      marks.push({ kind: 'line', role: 'dim-line', x1: x, y1: vmid + vhalf, x2: x, y2: bottom })
      marks.push({ kind: 'text', role: 'dim-text', x: x + 4 * u, y: vmid, text: hText, anchor: 'middle', rotate: -90 })
    } else {
      marks.push({ kind: 'line', role: 'dim-line', x1: x, y1: top, x2: x, y2: bottom })
      // Beside a short dimension the label stands outside its line, and must stay on the sheet: a long thin molecule
      // (a DNA duplex) has a label longer than its height. The label reads upward, so its letters lie left of its
      // baseline: keeping the baseline 3 sheet px inside the frame keeps the letters in.
      const reach = (hText.length * 7.3 * u) / 2 + 3 * u
      const ty = Math.max(reach, Math.min(vmid, height - reach))
      marks.push({ kind: 'text', role: 'dim-text', x: Math.min(x + 16 * u, width - 3 * u), y: ty, text: hText, anchor: 'middle', rotate: -90 })
    }
    for (const yy of [top, bottom]) marks.push({ kind: 'line', role: 'dim-tick', x1: x - tick, y1: yy + tick, x2: x + tick, y2: yy - tick })
  }
  if (o.scaleBar) {
    // Four blocks, solid and open in turn, about a fifth of the frame wide, at the bottom right.
    const length = niceLength((width * 0.2) / view.scale)
    const w = length * view.scale
    const h = 5 * u
    const x0 = width - edge - w - 22 * u
    const y0 = height - edge - 14 * u - (o.barLift ?? 0)
    for (let k = 0; k < 4; k++) {
      marks.push({ kind: 'rect', role: k % 2 ? 'bar-open' : 'bar-solid', x: x0 + (k * w) / 4, y: y0, w: w / 4, h })
    }
    const label = (v: number) => (o.lengthUnit === 'nm' ? +(v / 10).toPrecision(3) : +v.toPrecision(3)).toString()
    marks.push({ kind: 'text', role: 'bar-text', x: x0, y: y0 + h + 12 * u, text: '0', anchor: 'middle', rotate: 0 })
    // The half way label, if it clears the 0 and the end label (mono letters are about 0.6 of their size wide).
    const end = `${label(length)} ${o.lengthUnit === 'nm' ? 'nm' : 'Å'}`
    const half = label(length / 2)
    const charW = 0.6 * MARK_STYLE['bar-text'] * u
    if (w / 2 - (half.length / 2 + Math.max(1, end.length / 2)) * charW > 6 * u)
      marks.push({ kind: 'text', role: 'bar-text', x: x0 + w / 2, y: y0 + h + 12 * u, text: half, anchor: 'middle', rotate: 0 })
    marks.push({ kind: 'text', role: 'bar-text', x: x0 + w, y: y0 + h + 12 * u, text: `${label(length)} ${o.lengthUnit === 'nm' ? 'nm' : 'Å'}`, anchor: 'middle', rotate: 0 })
  }
  return marks
}
