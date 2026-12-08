// Exports the drawing as the stage frames it, at a real size: the molecule, and whichever of the dimensions, scale
// bar, legend, view titles and title block are on. PNG and TIFF carry their print resolution; SVG keeps each kind of
// mark on its own layer in vector, over the molecule picture, or over its colour, shadow, depth fade and lines.
import { cloneRecipe, type Recipe } from '../illustrate/recipe'
import type { DrawList } from '../molecule/appearance'
import type { MoleculeRenderer, ViewState } from '../render/renderer'
import type { LegendRow } from '../app/model'
import type { CalloutStyle } from '../molecule/highlight'
import type { Anchor } from './callouts'
import { drawnBox } from './marks'
import { planesInView } from './membraneMarks'
import { withDpi } from './png'
import type { ExportOptions, SheetOptions } from './project'
import { paintCanvas, paintSvg, type Item, type Layer, type Picture } from './scene'
import { legendSize, localDate, overlayItems, planSheet, scaleLabel, setCells, titleCells, type SheetPlan, type TitleInfo } from './sheetLayout'
import { encodeTiff } from './tiff'
import { fromPx } from './units'

export type { LegendRow }

export interface SheetRequest {
  renderer: MoleculeRenderer
  list: DrawList
  axes: number[][]
  recipe: Recipe
  /** The view on screen, and the stage's size in CSS px. */
  view: ViewState
  stage: { width: number; height: number }
  sheet: SheetOptions
  options: ExportOptions
  legend: LegendRow[]
  /** Callouts for the view's turn; single views draw them. */
  callouts?: { anchors: Anchor[]; style: CalloutStyle }
  title: TitleInfo
  name: string
  onProgress?: (share: number) => void
}

/** The export's plan for a request: the same one the stage draws its frame from. */
export function planExport(req: Pick<SheetRequest, 'list' | 'recipe' | 'view' | 'stage' | 'sheet' | 'options' | 'legend' | 'callouts'>): SheetPlan {
  return planSheet({
    stage: req.stage,
    view: req.view,
    box: drawnBox(req.list, req.view.rotation),
    planes: planesInView(req.list.membrane, req.view.rotation),
    sheet: req.sheet,
    options: req.options,
    recipe: req.recipe,
    legend: req.sheet.legend ? legendSize(req.legend) : { w: 0, h: 0 },
    callouts: req.callouts,
  })
}

/** Pixels per ångström in the export. */
export function exportScale(plan: SheetPlan, view: ViewState, sheet: SheetOptions, list: DrawList, axes: number[][], legend: LegendRow[]): number {
  return sheet.layout === 'set' ? setCells(list, axes, plan.width, plan.pictureHeight, plan.unit, sheet.legend ? legendSize(legend) : undefined).scale : view.scale * plan.zoom
}

const MIME = { png: 'image/png', tiff: 'image/tiff', svg: 'image/svg+xml' } as const
const EXT = { png: 'png', tiff: 'tif', svg: 'svg' } as const

export function fileType(o: ExportOptions) {
  return { mime: MIME[o.format], ext: EXT[o.format] }
}

/** Renders the sheet and returns the file. */
export async function exportSheet(req: SheetRequest): Promise<{ blob: Blob; filename: string; plan: SheetPlan }> {
  const plan = planExport(req)
  if (plan.problem) throw new Error(plan.problem)
  const items = await buildSheet(req, plan)
  const o = req.options
  const base = req.name.replace(/[^A-Za-z0-9 _-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'molecule'
  const filename = `${base}.${EXT[o.format]}`
  if (o.format === 'svg') {
    const physical = o.unit === 'px' ? undefined : { w: fmt(fromPx(plan.width, o.unit, o.dpi)) + o.unit, h: fmt(fromPx(plan.height, o.unit, o.dpi)) + o.unit }
    const svg = await paintSvg(items, plan.width, plan.height, req.name, pngDataUrl, physical)
    return { blob: new Blob([svg], { type: MIME.svg }), filename, plan }
  }
  const canvas = new OffscreenCanvas(plan.width, plan.height)
  const ctx = canvas.getContext('2d')!
  paintCanvas(ctx, items)
  if (o.format === 'tiff') {
    const pixels = ctx.getImageData(0, 0, plan.width, plan.height).data
    const bytes = await encodeTiff(pixels, plan.width, plan.height, o.dpi, o.transparent)
    return { blob: new Blob([bytes as BlobPart], { type: MIME.tiff }), filename, plan }
  }
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  const bytes = withDpi(new Uint8Array(await blob.arrayBuffer()), o.dpi)
  return { blob: new Blob([bytes as BlobPart], { type: MIME.png }), filename, plan }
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

const PASS_LAYER: Record<number, Layer> = { 0: 'Molecule', 1: 'Colour', 2: 'Shadow', 3: 'Depth fade', 4: 'Lines' }

/** Everything on the sheet, as drawing items in output px. */
export async function buildSheet(req: SheetRequest, plan: SheetPlan): Promise<Item[]> {
  const { renderer, list, sheet, options: o } = req
  const { width, height, pictureHeight: ph, unit: u } = plan
  const items: Item[] = []
  // The background colour of the look, under the molecule's pictures (which are drawn clear round it).
  if (!o.transparent) items.push({ t: 'rect', layer: 'Background', x: 0, y: 0, w: width, h: height, fill: req.recipe.background })
  const recipe = cloneRecipe(req.recipe)
  recipe.lineWeight = plan.lineWeight
  const passes = o.format === 'svg' && o.layers ? [1, 2, 3, 4] : [0]
  const date = localDate()
  if (sheet.layout === 'set') {
    const set = setCells(list, req.axes, width, ph, u, sheet.legend ? legendSize(req.legend) : undefined)
    let done = 0
    for (const c of set.cells) {
      const pw = Math.max(1, Math.round(c.w))
      const pht = Math.max(1, Math.round(c.picture))
      const pictures = await renderer.renderLayers({
        width: pw,
        height: pht,
        scale: set.scale,
        transparent: true,
        passes,
        view: { rotation: c.rotation, pan: c.pan, scale: set.scale },
        recipe,
        onProgress: (s) => req.onProgress?.((done + s) / 4),
      })
      done++
      pictures.forEach((picture, k) => items.push({ t: 'image', layer: PASS_LAYER[passes[k]], x: Math.round(c.x), y: Math.round(c.y), w: pw, h: pht, picture }))
    }
    const title = titleCells(req.title, scaleLabel(set.scale, o), date)
    items.push(...overlayItems({ width, height, pictureHeight: ph, unit: u, sheet, legend: req.legend, title, stacked: plan.stacked, set }))
  } else {
    const scale = req.view.scale * plan.zoom
    const pictures = await renderer.renderLayers({
      width,
      height: ph,
      scale,
      transparent: true,
      passes,
      view: { rotation: req.view.rotation, pan: plan.pan, scale },
      recipe,
      onProgress: req.onProgress,
    })
    pictures.forEach((picture, k) => items.push({ t: 'image', layer: PASS_LAYER[passes[k]], x: 0, y: 0, w: width, h: ph, picture }))
    const box = drawnBox(list, req.view.rotation)
    const planes = planesInView(list.membrane, req.view.rotation)
    const title = titleCells(req.title, scaleLabel(scale, o), date)
    items.push(...overlayItems({ width, height, pictureHeight: ph, unit: u, sheet, legend: req.legend, title, stacked: plan.stacked, single: { box, scale, pan: plan.pan, planes }, callouts: req.callouts }))
  }
  return items
}
