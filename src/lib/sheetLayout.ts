// The export's frame, and everything drawn over the molecule in it: dimensions, scale bar, legend, view titles and
// title block. The screen and the file use the same plan and the same items, so the stage shows the export as it
// will be: its shape, its crop and the size of its lettering against the molecule.
//
// Sizes come in three kinds of pixel. Stage px are CSS px of the drawing on screen. Output px are the file's.
// Sheet px are the marks' own unit. Their lettering is 12 sheet px, so in a print a sheet px is a twelfth of the
// lettering size (7 pt lettering: a sheet px of 7/12 pt); in exports in px it is one stage px, and the marks scale
// with the picture, as the lines do. `screenUnit` is a sheet px in stage px; `unit` the same in output px.
import type { LegendRow } from '../app/model'
import type { CalloutStyle } from '../molecule/highlight'
import { calloutItems, calloutRoom, type Anchor } from './callouts'
import type { Recipe } from '../illustrate/recipe'
import { layoutSet, type SetCell } from './drawingSet'
import { fitBox, MARK_STYLE, sheetMarks, type Box, type Mark, type Spheres } from './marks'
import type { Membrane } from '../molecule/membrane'
import { isPdbId } from '../molecule/structure'
import { PLANE_ROOM, planeItems, type Planes } from './membraneMarks'
import type { ExportOptions, SheetOptions } from './project'
import { measureText, SHEET, type Item, type Layer } from './scene'
import { drawingScale, formatScale, MAX_AREA, MAX_SIDE, MM_PER_IN, toPx } from './units'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Height of the title block, sheet px. */
export const TITLE_BAND = 40
/** Stage px kept free round a frame that doesn't fill the stage, for its crop marks. */
export const INSET = 28
const EDGE = 14

export interface PlanInput {
  stage: { width: number; height: number }
  view: { scale: number; pan: readonly [number, number] }
  /** The molecule's outline in the view, Å. */
  box: Box
  sheet: SheetOptions
  options: ExportOptions
  recipe: Recipe
  /** The legend's rows as the app lists them; the plan fits them to the frame (`SheetPlan.legend`). */
  legend: LegendRow[]
  /** Callouts to highlighted residues: a crop keeps room beside the molecule for their notes. */
  callouts?: { anchors: Anchor[]; style: CalloutStyle }
  /** The membrane's planes in the view: a crop keeps room left of the molecule for their dimension. */
  planes?: Planes | null
}

/** Sheet px beside the molecule for callouts' notes, and on the left for the membrane's planes when drawn. */
function sideRoom(input: Omit<PlanInput, 'view'>): { left: number; right: number } {
  const notes = input.callouts ? calloutRoom(input.callouts.anchors, input.box, input.callouts.style) : { left: 0, right: 0 }
  const planes = input.planes && input.sheet.membrane && input.sheet.layout === 'single' ? PLANE_ROOM : 0
  return { left: notes.left + planes, right: notes.right }
}

export interface SheetPlan {
  /** The export on the stage, title block included, in stage px. */
  rect: Rect
  /** The picture's part of it: the rect less the title block. */
  picture: Rect
  screenUnit: number
  /** The view's pan, moved to the picture's centre: the export is drawn about it. */
  pan: [number, number]
  /** Output size in px. */
  width: number
  height: number
  pictureHeight: number
  unit: number
  /** Output px per stage px. */
  zoom: number
  /** Inside line weight in output px. */
  lineWeight: number
  /** The scale bar sits over the legend, for want of room beside it. */
  stacked: boolean
  /** The legend's rows as drawn, on the stage and in the file: fitted across the frame; none with the legend off. */
  legend: LegendRow[]
  problem: string | null
  /** Advice that doesn't stop the export. */
  notice: string | null
}

/** The legend's size in sheet px. */
export function legendSize(rows: LegendRow[]): { w: number; h: number } {
  if (!rows.length) return { w: 0, h: 0 }
  return { w: Math.max(...rows.map((r) => rowWidth(r, r.name))), h: rows.length * 20 }
}

/** A legend row's width in sheet px with `name`: the swatches, the name and the padding round them. */
const rowWidth = (r: LegendRow, name: string) => 8 + swatchWidth(r, 1) + 8 + measureText(name, 12, 'sans') + 10

/** Sheet px kept between the legend and the frame's edges, left and right together. */
const LEGEND_MARGIN = 32

/**
 * The legend's rows fitted to `room` sheet px across. A legend that fits is kept as it is. One too wide counts its
 * chains instead of listing them, in every row at once (one row counting and the next listing would read as a
 * mistake); a name still too long ends in an ellipsis, at a word break where it can. `cut` says a name was shortened.
 */
export function fitLegend(rows: LegendRow[], room: number): { rows: LegendRow[]; cut: boolean } {
  if (rows.every((r) => rowWidth(r, r.name) <= room + 0.5)) return { rows, cut: false }
  let cut = false
  const fitted = rows.map((r) => {
    const name = r.short ?? r.name
    const text = room - rowWidth(r, '')
    if (measureText(name, 12, 'sans') <= text + 0.5) return { ...r, name }
    cut = true
    return { ...r, name: shorten(name, 12, 'sans', undefined, Math.max(0, text)) }
  })
  return { rows: fitted, cut }
}

/** A fixed frame on the stage: the export's shape, as large as the stage holds with room for its crop marks. */
function fixedRect(stage: PlanInput['stage'], o: ExportOptions): Rect {
  const aspect = toPx(o.width, o.unit, 96) / Math.max(1e-6, toPx(o.height, o.unit, 96))
  const h = Math.max(1, Math.min((stage.width - 2 * INSET) / aspect, stage.height - 2 * INSET))
  const w = h * aspect
  return { x: (stage.width - w) / 2, y: (stage.height - h) / 2, w, h }
}

/**
 * How much the scale (px per Å) changes when a view set on one stage is shown on another, so the picture stays the
 * same: by the frame for a fixed shape, which is what the file holds, else so all that was on the stage stays on it.
 */
export function stageRatio(from: PlanInput['stage'], to: PlanInput['stage'], o: ExportOptions): number {
  if (o.shape === 'fixed') return fixedRect(to, o).w / fixedRect(from, o).w
  return Math.min(to.width / from.width, to.height / from.height)
}

/** Whether a frame lies on the stage, whole. */
export function onStage(r: Rect, stage: PlanInput['stage']): boolean {
  return r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= stage.width + 0.5 && r.y + r.h <= stage.height + 0.5
}

/** Whether the scale bar must sit over the legend: a bar is at most a fifth of the frame, right of 0.8 of it less 40. */
function stackBar(sheet: SheetOptions, legend: { w: number; h: number }, frameSheetWidth: number): boolean {
  return sheet.layout === 'single' && sheet.legend && sheet.scaleBar && legend.h > 0 && 16 + legend.w + 8 > 0.8 * frameSheetWidth - 40
}

/** Sheet px kept round the molecule in a crop: dimensions to the right and below, then the scale bar and legend. */
function cropRoom(sheet: SheetOptions, legend: { w: number; h: number }, stacked: boolean, notes = { left: 0, right: 0 }) {
  const dims = sheet.dimensions ? 28 : 0
  const bar = sheet.scaleBar ? 34 : 0
  const leg = sheet.legend && legend.h ? legend.h + 22 : 0
  const band = stacked ? legend.h + 48 : Math.max(bar, leg)
  return { left: EDGE + notes.left, right: (sheet.dimensions ? 36 : EDGE) + notes.right, top: EDGE, bottom: dims + (band || EDGE) }
}

export function planSheet(input: PlanInput): SheetPlan {
  const { stage, view, box, sheet, options: o, recipe } = input
  const tb = sheet.titleBlock ? TITLE_BAND : 0
  // A sheet px in print, in 1/96 in: 12 sheet px of lettering are `lettering` points (72 to the inch).
  const sheetIn96 = o.unit === 'px' ? 1 : ((o.lettering / 12) * 96) / 72
  // The paper's width in sheet px, for exports in mm or in.
  const paper = o.unit === 'px' ? 0 : toPx(o.width, o.unit, 96) / sheetIn96
  const crop = o.shape === 'molecule' && sheet.layout === 'single'
  // The legend, fitted across the frame. A print's frame is its paper. In px a sheet px is a stage px: the frame is
  // as drawn on the stage, and a crop, which grows to hold its legend, is held to the stage's width.
  const frameSheet = paper || (o.shape === 'fixed' ? fixedRect(stage, o).w : crop ? stage.width - 2 * INSET : stage.width)
  const fit = sheet.legend ? fitLegend(input.legend, frameSheet > 0 ? frameSheet - LEGEND_MARGIN : Infinity) : { rows: [], cut: false }
  const legend = legendSize(fit.rows)
  let rect: Rect
  let s: number
  let problem: string | null = null
  if (o.shape === 'fixed') {
    rect = fixedRect(stage, o)
    s = paper ? rect.w / paper : 1
  } else if (crop) {
    const left = stage.width / 2 + (box.minX - view.pan[0]) * view.scale
    const right = stage.width / 2 + (box.maxX - view.pan[0]) * view.scale
    const top = stage.height / 2 - (box.maxY - view.pan[1]) * view.scale
    const bottom = stage.height / 2 - (box.minY - view.pan[1]) * view.scale
    const mw = Math.max(right - left, 1)
    const mh = Math.max(bottom - top, 1)
    const side = sideRoom(input)
    const notes = side.left || side.right ? side : undefined
    // Widths in sheet px: the frame's, and the molecule's within it.
    let frameW: number
    let molW: number
    if (paper) {
      frameW = paper
      const room = cropRoom(sheet, legend, stackBar(sheet, legend, frameW), notes)
      molW = paper - room.left - room.right
      if (molW < 20) {
        problem = 'That’s too narrow for the molecule and its marks. Make it wider, or turn the dimensions off.'
        molW = Math.max(molW, 20)
      }
      s = mw / molW
    } else {
      s = 1
      molW = mw
      frameW = Math.max(mw + EDGE + (sheet.dimensions ? 36 : EDGE) + (notes ? notes.left + notes.right : 0), sheet.legend && legend.w ? legend.w + 30 : 0)
    }
    const room = cropRoom(sheet, legend, stackBar(sheet, legend, frameW), notes)
    const spare = Math.max(0, frameW - molW - room.left - room.right) / 2
    rect = {
      x: left - (room.left + spare) * s,
      y: top - room.top * s,
      w: frameW * s,
      h: mh + (room.top + room.bottom + tb) * s,
    }
  } else {
    rect = { x: 0, y: 0, w: stage.width, h: stage.height }
    s = paper ? stage.width / paper : 1
  }
  const picture = { x: rect.x, y: rect.y, w: rect.w, h: rect.h - tb * s }
  const width = Math.max(1, Math.round(toPx(o.width, o.unit, o.dpi)))
  const zoom = width / Math.max(1e-6, rect.w)
  const height = Math.max(1, o.shape === 'fixed' ? Math.round(toPx(o.height, o.unit, o.dpi)) : Math.round(rect.h * zoom))
  const unit = o.unit === 'px' ? zoom : (o.dpi / 96) * sheetIn96
  const pictureHeight = height - Math.round(tb * unit)
  const lineWeight = o.lineWeight === 'view' ? recipe.lineWeight * zoom : (o.lineWeight * o.dpi) / MM_PER_IN
  const pan: [number, number] = [view.pan[0] + (picture.x + picture.w / 2 - stage.width / 2) / view.scale, view.pan[1] - (picture.y + picture.h / 2 - stage.height / 2) / view.scale]
  if (width > MAX_SIDE || height > MAX_SIDE) problem = `That’s ${width} × ${height} px; browsers can’t save images over ${MAX_SIDE} px a side. Lower the width or the dpi.`
  else if (width * height > MAX_AREA) problem = `That’s ${((width * height) / 1e6).toFixed(0)} million pixels, over the ${(MAX_AREA / 1e6).toFixed(0)} million a browser can save. Lower the width or the dpi.`
  else if (width < 16 || height < 16) problem = 'That’s too small to draw. Make it at least 16 px wide and high.'
  else if (pictureHeight < 16) problem = 'The title block leaves no room for the drawing. Make the export taller, or turn the title block off.'
  else if (sheet.layout === 'set' && (pictureHeight / 2 - 30 * unit < 8 || width / 2 < 8)) problem = 'That’s too small for the drawing set’s four views. Make it larger.'
  const stacked = stackBar(sheet, legend, rect.w / s)
  let notice: string | null = null
  if (!problem && sheet.layout === 'set' && sheet.legend && setLegend(width, pictureHeight, unit, legend).band > 0.4 * pictureHeight)
    notice = 'The legend takes much of the drawing set at this size, so the views are small. Make the export larger, or turn the legend off.'
  else if (!problem && fit.cut)
    notice = paper
      ? 'The legend’s names are cut short to fit the frame. Make the export wider or the lettering smaller to show them whole.'
      : 'The legend’s names are cut short to fit the frame. In px the lettering follows the drawing on screen: a wider window shows them whole.'
  return { rect, picture, screenUnit: s, pan, width, height, pictureHeight, unit, zoom, lineWeight, stacked, legend: fit.rows, problem, notice }
}

/** The view that fits the molecule in the export's frame: centred in a fixed frame, or with its crop on the stage. */
export function fitView(input: Omit<PlanInput, 'view'>, fill = 0.72): { scale: number; pan: [number, number] } {
  const { stage, box, options: o, sheet } = input
  let { scale, pan } = fitBox(box, stage.width, stage.height, fill)
  if (o.shape === 'fixed') {
    const plan = planSheet({ ...input, view: { scale, pan } })
    const p = plan.picture
    // The molecule fills the picture less the callouts' columns beside it.
    const notes = sideRoom(input)
    const l = Math.min(notes.left * plan.screenUnit, p.w / 3)
    const r = Math.min(notes.right * plan.screenUnit, p.w / 3)
    // The molecule centred in the part of the picture from x, w wide, from the top, h high.
    const fitIn = (x: number, w: number, h: number) => {
      const f = fitBox(box, w, h, fill)
      return { scale: f.scale, pan: [f.pan[0] - (x + w / 2 - stage.width / 2) / f.scale, f.pan[1] + (p.y + h / 2 - stage.height / 2) / f.scale] as [number, number] }
    }
    let best = fitIn(p.x + l, p.w - l - r, p.h)
    // The legend stands in the bottom-left corner, the scale bar beside or over it. A long legend (or a long thin
    // molecule) would cover the molecule there: then fit the molecule above the legend or right of it, whichever
    // draws it larger. Frames where they miss each other keep the molecule where it was.
    const legend = legendSize(plan.legend)
    if (sheet.layout === 'single' && legend.h) {
      const s = plan.screenUnit
      const lw = (16 + legend.w + 8) * s
      const lh = (16 + legend.h + 8 + (plan.stacked ? 34 : 0)) * s
      const left = (v: { scale: number; pan: [number, number] }) => stage.width / 2 + (box.minX - v.pan[0]) * v.scale
      const bottom = (v: { scale: number; pan: [number, number] }) => stage.height / 2 - (box.minY - v.pan[1]) * v.scale
      if (left(best) < p.x + lw && bottom(best) > p.y + p.h - lh) {
        const above = fitIn(p.x + l, p.w - l - r, p.h - lh)
        const beside = fitIn(p.x + Math.max(l, lw), p.w - Math.max(l, lw) - r, p.h)
        best = above.scale >= beside.scale ? above : beside
      }
    }
    scale = best.scale
    pan = best.pan
  } else if (o.shape === 'molecule' && sheet.layout === 'single') {
    // The crop grows with the molecule (and, in px, by a fixed margin), so settle it in a few steps.
    for (let i = 0; i < 4; i++) {
      const plan = planSheet({ ...input, view: { scale, pan } })
      const k = Math.min((stage.width - 2 * INSET) / plan.rect.w, (stage.height - 2 * INSET) / plan.rect.h)
      if (Number.isFinite(k) && k > 0) scale *= k
      const again = planSheet({ ...input, view: { scale, pan } })
      const dx = again.rect.x + again.rect.w / 2 - stage.width / 2
      const dy = again.rect.y + again.rect.h / 2 - stage.height / 2
      pan = [pan[0] + dx / scale, pan[1] - dy / scale]
    }
  }
  return { scale, pan }
}

/** The scale as the title block gives it: px per Å for screens, a ratio for prints. */
export function scaleLabel(pxPerA: number, o: ExportOptions): string {
  return o.unit === 'px' ? `${pxPerA.toFixed(1)} px/Å` : formatScale(drawingScale(pxPerA, o.dpi))
}

export interface TitleInfo {
  molecule: string
  id: string
  view: string
}

export function titleCells(info: TitleInfo, scale: string, date: string): [string, string][] {
  return [
    ['Molecule', info.molecule],
    [info.id && !isPdbId(info.id) ? 'File' : 'PDB ID', info.id || '–'],
    ['View', info.view],
    ['Scale', scale],
    ['Drawn', date],
    ['Molecule Studio', 'After D. S. Goodsell'],
  ]
}

/** Today's local date, YYYY-MM-DD: toISOString would give tomorrow's in the evening west of Greenwich. */
export function localDate(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export interface OverlayInput {
  /** The frame in output px (or stage px, on screen), title block included. */
  width: number
  height: number
  pictureHeight: number
  unit: number
  sheet: SheetOptions
  legend: LegendRow[]
  title: [string, string][]
  stacked: boolean
  /** `planes`: the membrane's, when the view sees it level. */
  single?: { box: Box; scale: number; pan: readonly [number, number]; planes?: Planes | null }
  /** `band`: output px under the views that hold the legend, when it is too large for the top-right cell. */
  set?: { cells: SetCell[]; scale: number; band?: number }
  callouts?: { anchors: Anchor[]; style: CalloutStyle }
}

/** Everything drawn over the molecule, in the frame's px. */
export function overlayItems(o: OverlayInput): Item[] {
  const { width, pictureHeight: ph, unit: u, sheet } = o
  const items: Item[] = []
  const legendBox = legendSize(o.legend)
  if (o.single) {
    const marks = sheetMarks(o.single.box, o.single, width, ph, {
      dimensions: sheet.dimensions,
      scaleBar: sheet.scaleBar,
      lengthUnit: sheet.lengthUnit,
      unit: u,
      barLift: o.stacked ? (legendBox.h + 14) * u : 0,
    })
    items.push(...markItems(marks, 0, 0, u))
    const planes = sheet.membrane ? o.single.planes : null
    if (planes) items.push(...planeItems(planes, o.single.box, o.single, width, ph, u, sheet))
    if (o.callouts?.anchors.length) items.push(...calloutItems(o.callouts.anchors, o.single.box, o.single, width, ph, u, o.callouts.style, sheet.dimensions, planes ? PLANE_ROOM : 0))
    if (sheet.legend) items.push(...legend(o.legend, 16 * u, ph - 16 * u, u, 'left'))
  }
  if (o.set) {
    for (const c of o.set.cells) {
      if (sheet.dimensions) {
        const marks = sheetMarks(c.box, { scale: o.set.scale, pan: c.pan }, c.w, c.picture, { dimensions: true, scaleBar: false, lengthUnit: sheet.lengthUnit, unit: u })
        items.push(...markItems(marks, c.x, c.y, u))
      }
      if (sheet.membrane && c.planes) items.push(...planeItems(c.planes, c.box, { scale: o.set.scale, pan: c.pan }, c.w, c.picture, u, sheet, c.x, c.y))
      items.push(...viewTitle(c.number, c.title, c.x + 14 * u, c.y + c.h - 11 * u, u))
    }
    // The cell rules, as on a drawing sheet, and the rule over the legend's band.
    const band = sheet.legend ? (o.set.band ?? 0) : 0
    const cellsH = ph - band
    items.push({ t: 'line', layer: 'View titles', x1: width / 2, y1: 0, x2: width / 2, y2: cellsH, width: u, color: SHEET.hair })
    items.push({ t: 'line', layer: 'View titles', x1: 0, y1: cellsH / 2, x2: width, y2: cellsH / 2, width: u, color: SHEET.hair })
    if (band) items.push({ t: 'line', layer: 'View titles', x1: 0, y1: cellsH, x2: width, y2: cellsH, width: u, color: SHEET.hair })
    if (sheet.scaleBar) {
      // In the band beside the legend if it fits there, else over the band, at the foot of the bottom-right view.
      const beside = band > 0 && (14 + legendBox.w + 20) * u <= 0.8 * width - 60 * u
      const marks = sheetMarks({ minX: 0, maxX: 0, minY: 0, maxY: 0 }, { scale: o.set.scale, pan: [0, 0] }, width, ph, { dimensions: false, scaleBar: true, lengthUnit: sheet.lengthUnit, unit: u, barLift: band && !beside ? band : 0 })
      items.push(...markItems(marks, 0, 0, u))
    }
    if (sheet.legend) items.push(...(band ? legend(o.legend, 14 * u, ph - 14 * u, u, 'left') : legend(o.legend, width - 14 * u, 14 * u, u, 'right')))
  }
  if (sheet.titleBlock) items.push(...titleBlock(o.title, width, ph, o.height, u))
  return items
}

/**
 * The drawing set's cells for a plan, in output px (or, with the stage's unit, in stage px). With a legend, the
 * top-right view keeps room for it, so the legend in that corner stays clear of the view and its dimensions.
 */
export function setCells(
  list: Spheres & { membrane?: Membrane | null },
  axes: number[][],
  width: number,
  pictureHeight: number,
  unit: number,
  legend: { w: number; h: number } = { w: 0, h: 0 },
): { cells: SetCell[]; scale: number; band: number } {
  const ph = Math.max(1, pictureHeight)
  const { reserve, band } = setLegend(width, ph, unit, legend)
  const set = layoutSet(list, axes, width, Math.max(1, ph - band), unit, reserve)
  return { ...set, band }
}

/**
 * Where a drawing set's legend goes, in output px. It stands in the top-right cell (that view fitted below it, by
 * `reserve`) while it takes at most half the view's height and fits across it; a longer or wider one gets a `band`
 * of its own under the four views, so one view doesn't shrink them all.
 */
function setLegend(width: number, ph: number, unit: number, legend: { w: number; h: number }): { reserve: number; band: number } {
  if (!legend.h) return { reserve: 0, band: 0 }
  const reserve = (14 + legend.h + 10) * unit
  const corner = reserve <= 0.5 * (ph / 2 - 30 * unit) && (legend.w + 28) * unit <= width / 2
  return corner ? { reserve, band: 0 } : { reserve: 0, band: (legend.h + 28) * unit }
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

// Swatches overlap by a third, as on a key; at most 14 a row.
/** Swatches in a row: its colours, and first a balloon with its number for a numbered callout. */
const swatchCount = (r: LegendRow) => Math.min(r.colors.length + (r.number ? 1 : 0), 14)
const swatchWidth = (r: LegendRow, u: number) => 12 * u + (swatchCount(r) - 1) * 8 * u

/** The legend: a ruled table of swatches and names. `x, y` is its bottom-left (left) or top-right (right) corner. */
function legend(rows: LegendRow[], x: number, y: number, u: number, side: 'left' | 'right'): Item[] {
  if (!rows.length) return []
  const rowH = 20 * u
  const size = 12 * u
  const { w: sw } = legendSize(rows)
  const w = sw * u
  const h = rows.length * rowH
  const left = side === 'left' ? x : x - w
  const top = side === 'left' ? y - h : y
  const items: Item[] = [{ t: 'rect', layer: 'Legend', x: left, y: top, w, h, fill: SHEET.mat, stroke: SHEET.ink, width: u }]
  rows.forEach((r, k) => {
    const ry = top + k * rowH
    if (k) items.push({ t: 'line', layer: 'Legend', x1: left, y1: ry, x2: left + w, y2: ry, width: u, color: SHEET.ink })
    const shift = r.number ? 1 : 0
    for (let j = swatchCount(r) - 1; j >= 0; j--) {
      const cx = left + 14 * u + j * 8 * u
      if (j === 0 && r.number) {
        items.push({ t: 'circle', layer: 'Legend', cx, cy: ry + rowH / 2, r: 6.5 * u, fill: SHEET.mat, stroke: SHEET.ink, width: u })
        items.push({ t: 'text', layer: 'Legend', x: cx, y: ry + rowH / 2 + 3.2 * u, text: String(r.number), size: 9 * u, font: 'sans', weight: 600, color: SHEET.ink, anchor: 'middle' })
      } else items.push({ t: 'circle', layer: 'Legend', cx, cy: ry + rowH / 2, r: 6 * u, fill: r.colors[j - shift], stroke: SHEET.ink, width: u })
    }
    items.push({ t: 'text', layer: 'Legend', x: left + 8 * u + swatchWidth(r, u) + 8 * u, y: ry + rowH / 2 + 4.2 * u, text: r.name, size, font: 'sans', color: SHEET.ink, anchor: 'start' })
  })
  return items
}

/** Sheet px the molecule's name keeps in the title block before other cells are left out. */
const NAME_ROOM = 110
/** Cells left out of a narrow title block, in this order: the name, scale and credit always stay. */
const DROPPED_FIRST = ['Drawn', 'View', 'PDB ID']

/** `text` shortened with an ellipsis, at a word break where it can be, to fit `room`. */
function shorten(text: string, size: number, font: 'sans' | 'mono', weight: number | undefined, room: number): string {
  // A cell is made exactly as wide as its text, so allow for rounding: half a px.
  if (measureText(text, size, font, weight) <= room + 0.5) return text
  let t = text
  while (t.length > 1 && measureText(t + '…', size, font, weight) > room) t = t.slice(0, -1)
  const word = t.replace(/\s+\S{0,2}$/, '')
  // No comma or colon left before the ellipsis: "Histone H4…", not "Histone H4,…".
  return (word.length >= 4 ? word : t).replace(/[\s,;:]+$/, '') + '…'
}

/** The title block across the bottom of the sheet, ruled like the site's: a mono label over each value. */
function titleBlock(all: [string, string][], width: number, top: number, bottom: number, u: number): Item[] {
  const items: Item[] = []
  const pad = 10 * u
  const valueSize = 12 * u
  const labelSize = 9 * u
  const widthOf = ([label, value]: [string, string]) => Math.max(measureText(value, valueSize, 'sans', 600), measureText(label, labelSize, 'mono')) + 2 * pad
  // On a narrow sheet (a journal column), leave cells out rather than run them off the sheet's edge.
  let cells = all
  for (const label of DROPPED_FIRST) {
    const others = cells.slice(1).reduce((s, c) => s + widthOf(c), 0)
    if (width - others >= NAME_ROOM * u) break
    cells = cells.filter(([l], k) => k === 0 || l !== label)
  }
  const widths = cells.map(widthOf)
  // The first cell (the molecule) takes what is left, and is shortened to fit if it must.
  const others = widths.slice(1).reduce((s, w) => s + w, 0)
  widths[0] = Math.max(width - others, 60 * u)
  items.push({ t: 'rect', layer: 'Title block', x: 0, y: top, w: width, h: bottom - top, fill: SHEET.mat })
  items.push({ t: 'line', layer: 'Title block', x1: 0, y1: top, x2: width, y2: top, width: u, color: SHEET.ink })
  let x = 0
  cells.forEach(([label, value], k) => {
    if (x >= width - pad) return
    if (k) items.push({ t: 'line', layer: 'Title block', x1: x, y1: top, x2: x, y2: bottom, width: u, color: SHEET.ink })
    // Each cell's text stops inside the cell, or (the last) inside the sheet's frame.
    const room = Math.min(widths[k], width - x) - 2 * pad
    const name = shorten(label, labelSize, 'mono', undefined, room)
    const text = shorten(value, valueSize, 'sans', 600, room)
    items.push({ t: 'text', layer: 'Title block', x: x + pad, y: top + 14 * u, text: name, size: labelSize, font: 'mono', color: k === 0 ? SHEET.red : SHEET.ink2, anchor: 'start' })
    items.push({ t: 'text', layer: 'Title block', x: x + pad, y: top + 31 * u, text, size: valueSize, font: 'sans', weight: 600, color: SHEET.ink, anchor: 'start' })
    x += widths[k]
  })
  // The heavy frame round the whole sheet.
  items.push({ t: 'rect', layer: 'Title block', x: 0.75 * u, y: 0.75 * u, w: width - 1.5 * u, h: bottom - 1.5 * u, stroke: SHEET.ink, width: 1.5 * u })
  return items
}
