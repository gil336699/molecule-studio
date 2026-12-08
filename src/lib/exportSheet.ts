// Exports the drawing as it is on screen, at a real size: the molecule, and whichever of the dimensions, scale bar,
// legend, view titles and title block are on. PNG gets its print size in a pHYs chunk; SVG keeps each kind of mark
// on its own layer, in vector, over the molecule picture.
import { cloneRecipe, type Recipe } from '../illustrate/recipe'
import type { DrawList } from '../molecule/appearance'
import type { MoleculeRenderer, ViewState } from '../render/renderer'
import { layoutSet } from './drawingSet'
import { MARK_STYLE, sheetMarks, viewBox, type Mark } from './marks'
import { withDpi } from './png'
import type { ExportOptions, SheetOptions } from './project'
import { measureText, paintCanvas, paintSvg, SHEET, type Item, type Layer, type Picture } from './scene'
import { fromPx, MAX_AREA, MAX_SIDE, MM_PER_IN, toPx } from './units'

import type { LegendRow } from '../app/model'
export type { LegendRow }

export interface SheetRequest {
  renderer: MoleculeRenderer
  list: DrawList
  axes: number[][]
  recipe: Recipe
  /** The view on screen, and the stage's size in CSS px: the export is the same picture, larger. */
  view: ViewState
  frame: { width: number; height: number }
  sheet: SheetOptions
  options: ExportOptions
  legend: LegendRow[]
  /** Title block cells, label and value, left to right. The first is the molecule's name and takes the spare room. */
  title: [string, string][]
  name: string
  onProgress?: (share: number) => void
}

export interface SheetSize {
  width: number
  pictureHeight: number
  height: number
  /** One sheet pixel (a CSS px of the screen layout) in output px: marks and lettering are drawn at this size. */
  unit: number
  /** The picture's scale against the screen's. */
  zoom: number
  /** Inside line weight in output px. */
  lineWeight: number
  problem: string | null
}

const TITLE_BAND = 40

/** The export's size in output pixels, and whether a browser can make it. */
export function sheetSize(frame: { width: number; height: number }, sheet: SheetOptions, o: ExportOptions, recipe: Recipe): SheetSize {
  const width = Math.max(1, Math.round(toPx(o.width, o.unit, o.dpi)))
  const zoom = width / Math.max(1, frame.width)
  const pictureHeight = Math.max(1, Math.round(width * (frame.height / Math.max(1, frame.width))))
  const unit = o.unit === 'px' ? zoom : o.dpi / 96
  const height = pictureHeight + (sheet.titleBlock ? Math.round(TITLE_BAND * unit) : 0)
  const lineWeight = o.lineWeight === 'view' ? recipe.lineWeight * zoom : (o.lineWeight * o.dpi) / MM_PER_IN
  let problem: string | null = null
  if (width > MAX_SIDE || height > MAX_SIDE) problem = `That’s ${width} × ${height} px; browsers can’t save images over ${MAX_SIDE} px a side. Lower the width or the dpi.`
  else if (width * height > MAX_AREA) problem = `That’s ${(width * height / 1e6).toFixed(0)} million pixels, over the ${(MAX_AREA / 1e6).toFixed(0)} million a browser can save. Lower the width or the dpi.`
  else if (width < 16) problem = 'That’s too small to draw. Make it at least 16 px wide.'
  return { width, pictureHeight, height, unit, zoom, lineWeight, problem }
}

/** Renders the sheet and returns the file. */
export async function exportSheet(req: SheetRequest): Promise<{ blob: Blob; filename: string; size: SheetSize }> {
  const size = sheetSize(req.frame, req.sheet, req.options, req.recipe)
  if (size.problem) throw new Error(size.problem)
  const items = await buildSheet(req, size)
  const o = req.options
  const base = req.name.replace(/[^A-Za-z0-9 _-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'molecule'
  if (o.format === 'png') {
    const canvas = new OffscreenCanvas(size.width, size.height)
    const ctx = canvas.getContext('2d')!
    paintCanvas(ctx, items)
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    const bytes = withDpi(new Uint8Array(await blob.arrayBuffer()), o.unit === 'px' ? 96 : o.dpi)
    return { blob: new Blob([bytes as BlobPart], { type: 'image/png' }), filename: `${base}.png`, size }
  }
  const physical = o.unit === 'px' ? undefined : { w: fmt(fromPx(size.width, o.unit, o.dpi)) + o.unit, h: fmt(fromPx(size.height, o.unit, o.dpi)) + o.unit }
  const svg = await paintSvg(items, size.width, size.height, req.name, pngDataUrl, physical)
  return { blob: new Blob([svg], { type: 'image/svg+xml' }), filename: `${base}.svg`, size }
}

const fmt = (v: number) => String(+v.toFixed(3))

async function pngDataUrl(p: Picture): Promise<string> {
  const c = new OffscreenCanvas(p.width, p.height)
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0)
  const blob = await c.convertToBlob({ type: 'image/png' })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:image/png;base64,${btoa(s)}`
}

/** Everything on the sheet, as drawing items in output px. */
export async function buildSheet(req: SheetRequest, size: SheetSize): Promise<Item[]> {
  const { renderer, list, sheet } = req
  const { width, pictureHeight: ph, unit: u } = size
  const items: Item[] = []
  if (!req.options.transparent) items.push({ t: 'rect', layer: 'Molecule', x: 0, y: 0, w: width, h: size.height, fill: SHEET.mat })

  const saved = renderer.getView()
  const recipe = cloneRecipe(req.recipe)
  recipe.lineWeight = size.lineWeight
  renderer.setRecipe(recipe)
  try {
    if (sheet.layout === 'set') {
      const set = layoutSet(list.position, list.radius, list.count, req.axes, width, ph, u)
      let done = 0
      for (const c of set.cells) {
        const pw = Math.round(c.w)
        const pht = Math.round(c.picture)
        renderer.setView({ rotation: c.rotation, pan: c.pan, scale: set.scale })
        const img = await renderer.renderImage({
          width: pw,
          height: pht,
          scale: set.scale,
          transparent: true,
          onProgress: (s) => req.onProgress?.((done + s) / 4),
        })
        done++
        items.push({ t: 'image', layer: 'Molecule', x: Math.round(c.x), y: Math.round(c.y), w: pw, h: pht, picture: img })
        if (sheet.dimensions) {
          const marks = sheetMarks(c.box, { scale: set.scale, pan: c.pan }, c.w, c.picture, { dimensions: true, scaleBar: false, lengthUnit: sheet.lengthUnit, unit: u })
          items.push(...markItems(marks, c.x, c.y, u))
        }
        items.push(...viewTitle(c.number, c.title, c.x + 14 * u, c.y + c.h - 11 * u, u))
      }
      // The cell rules, as on a drawing sheet.
      items.push({ t: 'line', layer: 'View titles', x1: width / 2, y1: 0, x2: width / 2, y2: ph, width: u, color: SHEET.hair })
      items.push({ t: 'line', layer: 'View titles', x1: 0, y1: ph / 2, x2: width, y2: ph / 2, width: u, color: SHEET.hair })
      if (sheet.scaleBar) {
        const marks = sheetMarks({ minX: 0, maxX: 0, minY: 0, maxY: 0 }, { scale: set.scale, pan: [0, 0] }, width, ph, { dimensions: false, scaleBar: true, lengthUnit: sheet.lengthUnit, unit: u })
        items.push(...markItems(marks, 0, 0, u))
      }
      if (sheet.legend) items.push(...legend(req.legend, width - 14 * u, 14 * u, u, 'right'))
    } else {
      const scale = req.view.scale * size.zoom
      renderer.setView({ ...req.view, scale })
      const img = await renderer.renderImage({ width, height: ph, scale, transparent: true, onProgress: req.onProgress })
      items.push({ t: 'image', layer: 'Molecule', x: 0, y: 0, w: width, h: ph, picture: img })
      const box = viewBox(list.position, list.radius, list.count, req.view.rotation)
      const marks = sheetMarks(box, { scale, pan: req.view.pan }, width, ph, {
        dimensions: sheet.dimensions,
        scaleBar: sheet.scaleBar,
        lengthUnit: sheet.lengthUnit,
        unit: u,
      })
      items.push(...markItems(marks, 0, 0, u))
      if (sheet.legend) items.push(...legend(req.legend, 16 * u, ph - 16 * u, u, 'left'))
    }
  } finally {
    renderer.setView(saved)
    renderer.setRecipe(req.recipe)
  }
  if (sheet.titleBlock) items.push(...titleBlock(req.title, width, ph, size.height, u))
  return items
}

const MARK_LAYER: Record<Mark['role'], Layer> = {
  'dim-line': 'Dimensions',
  'dim-tick': 'Dimensions',
  'dim-ext': 'Dimensions',
  'dim-text': 'Dimensions',
  'bar-solid': 'Scale bar',
  'bar-open': 'Scale bar',
  'bar-text': 'Scale bar',
}

function markItems(marks: Mark[], ox: number, oy: number, u: number): Item[] {
  return marks.map((m): Item => {
    const layer = MARK_LAYER[m.role]
    if (m.kind === 'line') return { t: 'line', layer, x1: ox + m.x1, y1: oy + m.y1, x2: ox + m.x2, y2: oy + m.y2, width: MARK_STYLE[m.role] * u, color: SHEET.red }
    if (m.kind === 'rect')
      return { t: 'rect', layer, x: ox + m.x, y: oy + m.y, w: m.w, h: m.h, fill: m.role === 'bar-solid' ? SHEET.ink : SHEET.mat, stroke: SHEET.ink, width: MARK_STYLE[m.role] * u }
    return {
      t: 'text',
      layer,
      x: ox + m.x,
      y: oy + m.y,
      text: m.text,
      size: MARK_STYLE[m.role] * u,
      font: 'mono',
      color: m.role === 'dim-text' ? SHEET.red : SHEET.ink,
      anchor: m.anchor,
      rotate: m.rotate,
    }
  })
}

/** An architect's view title: the view's number in a circle, its name, and a rule under the name. */
export function viewTitle(number: number, title: string, x: number, baseline: number, u: number): Item[] {
  const r = 8 * u
  const cx = x + r
  const cy = baseline - 4 * u
  const tx = cx + r + 7 * u
  const tw = measureText(title, 12 * u, 'sans', 600)
  return [
    { t: 'circle', layer: 'View titles', cx, cy, r, fill: SHEET.mat, stroke: SHEET.ink, width: u },
    { t: 'text', layer: 'View titles', x: cx, y: cy + 4 * u, text: String(number), size: 11 * u, font: 'mono', color: SHEET.red, anchor: 'middle' },
    { t: 'text', layer: 'View titles', x: tx, y: baseline, text: title, size: 12 * u, font: 'sans', weight: 600, color: SHEET.ink, anchor: 'start' },
    { t: 'line', layer: 'View titles', x1: tx, y1: baseline + 4 * u, x2: tx + tw, y2: baseline + 4 * u, width: 1.5 * u, color: SHEET.ink },
  ]
}

/** The legend: a ruled table of swatches and names. `x, y` is its bottom-left (left) or top-right (right) corner. */
function legend(rows: LegendRow[], x: number, y: number, u: number, side: 'left' | 'right'): Item[] {
  if (!rows.length) return []
  const rowH = 20 * u
  const size = 12 * u
  // Swatches overlap by a third, as on the screen's legend; at most 14 per row.
  const swatches = (r: LegendRow) => Math.min(r.colors.length, 14)
  const swatchW = (r: LegendRow) => 12 * u + (swatches(r) - 1) * 8 * u
  const textW = Math.max(...rows.map((r) => swatchW(r) + 8 * u + measureText(r.name, size, 'sans')))
  const w = 8 * u + textW + 10 * u
  const h = rows.length * rowH
  const left = side === 'left' ? x : x - w
  const top = side === 'left' ? y - h : y
  const items: Item[] = [{ t: 'rect', layer: 'Legend', x: left, y: top, w, h, fill: SHEET.mat, stroke: SHEET.ink, width: u }]
  rows.forEach((r, k) => {
    const ry = top + k * rowH
    if (k) items.push({ t: 'line', layer: 'Legend', x1: left, y1: ry, x2: left + w, y2: ry, width: u, color: SHEET.ink })
    for (let j = swatches(r) - 1; j >= 0; j--) {
      items.push({ t: 'circle', layer: 'Legend', cx: left + 14 * u + j * 8 * u, cy: ry + rowH / 2, r: 6 * u, fill: r.colors[j], stroke: SHEET.ink, width: u })
    }
    items.push({ t: 'text', layer: 'Legend', x: left + 8 * u + swatchW(r) + 8 * u, y: ry + rowH / 2 + 4.2 * u, text: r.name, size, font: 'sans', color: SHEET.ink, anchor: 'start' })
  })
  return items
}

/** The title block across the bottom of the sheet, ruled like the site's: a mono label over each value. */
function titleBlock(cells: [string, string][], width: number, top: number, bottom: number, u: number): Item[] {
  const items: Item[] = []
  const pad = 10 * u
  const valueSize = 12 * u
  const labelSize = 9 * u
  const widths = cells.map(([label, value]) => Math.max(measureText(value, valueSize, 'sans', 600), measureText(label, labelSize, 'mono')) + 2 * pad)
  // The first cell (the molecule) takes what is left, and is shortened to fit if it must.
  const others = widths.slice(1).reduce((s, w) => s + w, 0)
  widths[0] = Math.max(width - others, 60 * u)
  items.push({ t: 'rect', layer: 'Title block', x: 0, y: top, w: width, h: bottom - top, fill: SHEET.mat })
  items.push({ t: 'line', layer: 'Title block', x1: 0, y1: top, x2: width, y2: top, width: u, color: SHEET.ink })
  let x = 0
  cells.forEach(([label, value], k) => {
    if (k) items.push({ t: 'line', layer: 'Title block', x1: x, y1: top, x2: x, y2: bottom, width: u, color: SHEET.ink })
    let text = value
    if (k === 0) {
      while (text.length > 4 && measureText(text, valueSize, 'sans', 600) > widths[0] - 2 * pad) text = text.slice(0, -2)
      if (text !== value) text = text.replace(/\s+\S?$/, '') + '…'
    }
    items.push({ t: 'text', layer: 'Title block', x: x + pad, y: top + 14 * u, text: label, size: labelSize, font: 'mono', color: k === 0 ? SHEET.red : SHEET.ink2, anchor: 'start' })
    items.push({ t: 'text', layer: 'Title block', x: x + pad, y: top + 31 * u, text, size: valueSize, font: 'sans', weight: 600, color: SHEET.ink, anchor: 'start' })
    x += widths[k]
  })
  // The heavy frame round the whole sheet.
  items.push({ t: 'rect', layer: 'Title block', x: 0.75 * u, y: 0.75 * u, w: width - 1.5 * u, h: bottom - 1.5 * u, stroke: SHEET.ink, width: 1.5 * u })
  return items
}
