// The export: its plan (frame, crop and size), the overlay the stage and the file share, the uses and sizes,
// TIFF files, and project files with bad values in them.
import { describe, expect, it } from 'vitest'
import { PRESETS, cloneRecipe } from '../illustrate/recipe'
import { chooseSize, chooseUse, SIZES, sizeOf } from './exportPresets'
import { DEFAULT_EXPORT, DEFAULT_SHEET, parseProject, SCHEMA, type ExportOptions, type SheetOptions } from './project'
import { fitLegend, fitView, legendSize, onStage, overlayItems, planSheet, setCells, stageRatio, titleCells, type PlanInput } from './sheetLayout'
import { encodeTiff } from './tiff'
import { sheetMarks } from './marks'
import { measureText, type Item } from './scene'

const recipe = cloneRecipe(PRESETS.drawing.recipe)
const box = { minX: -20, maxX: 20, minY: -10, maxY: 10 }
const stage = { width: 1000, height: 700 }
const rows = [{ name: 'Histone deacetylase 8', colors: ['#3366cc'] }]

function input(o: Partial<ExportOptions>, sheet: Partial<SheetOptions> = {}, view = { scale: 10, pan: [0, 0] as [number, number] }): PlanInput {
  const s = { ...DEFAULT_SHEET, ...sheet }
  return { stage, view, box, sheet: s, options: { ...DEFAULT_EXPORT, ...o }, recipe, legend: rows }
}

describe('export plan', () => {
  it('frames a fixed size at its own shape, centred, and makes exactly that many pixels', () => {
    const plan = planSheet(input({ shape: 'fixed', unit: 'px', width: 1328, height: 531 }))
    expect(plan.width).toBe(1328)
    expect(plan.height).toBe(531)
    expect(plan.rect.w / plan.rect.h).toBeCloseTo(1328 / 531, 6)
    expect(plan.rect.x + plan.rect.w / 2).toBeCloseTo(stage.width / 2, 6)
    expect(plan.rect.y + plan.rect.h / 2).toBeCloseTo(stage.height / 2, 6)
  })

  it('crops close round the molecule, with the marks inside, and sizes them for the paper', () => {
    const plan = planSheet(input({ shape: 'molecule', unit: 'mm', width: 85, dpi: 600 }))
    // The molecule's outline on the stage is 400 x 200 px, centred.
    expect(plan.rect.x).toBeLessThan(300)
    expect(plan.rect.x + plan.rect.w).toBeGreaterThan(700)
    expect(plan.rect.y).toBeLessThan(250)
    expect(plan.rect.y + plan.rect.h).toBeGreaterThan(450)
    expect(plan.width).toBe(Math.round((85 / 25.4) * 600))
    // A sheet px on the stage, enlarged to the file, is a sheet px of the print: the stage shows the export truly.
    expect(plan.screenUnit * plan.zoom).toBeCloseTo(plan.unit, 2)
    // And 12 sheet px of lettering are 7 pt on paper: 7/72 in at 600 dpi.
    expect(12 * plan.unit).toBeCloseTo((7 / 72) * 600, 6)
    expect(plan.problem).toBeNull()
  })

  it('draws the same marks on the stage as in the file, only larger', () => {
    const v = { scale: 10, pan: [3, -2] as [number, number] }
    const plan = planSheet(input({ shape: 'molecule', unit: 'mm', width: 120, dpi: 300 }, { titleBlock: true }, v))
    const title: [string, string][] = [['Molecule', 'Test'], ['Drawn', '2026-12-08']]
    // With callouts on both sides, a hidden one among them.
    const anchors = [
      { x: -15, y: 5, r: 1.6, top: 7, middle: -15, hidden: false, label: 'Asp178', number: 1, hue: 2 },
      { x: 12, y: -4, r: 1.6, top: -2, middle: 12, hidden: true, label: 'Tyr306', number: 2, hue: 300 },
    ]
    for (const style of ['note', 'balloon', 'label'] as const) {
      const at = (w: number, h: number, ph: number, unit: number, scale: number) =>
        overlayItems({ width: w, height: h, pictureHeight: ph, unit, sheet: { ...DEFAULT_SHEET, titleBlock: true }, legend: rows, title, stacked: plan.stacked, single: { box, scale, pan: plan.pan }, callouts: { anchors, style } })
      const screen = at(plan.rect.w, plan.rect.h, plan.picture.h, plan.screenUnit, v.scale)
      const file = at(plan.width, plan.height, plan.pictureHeight, plan.unit, v.scale * plan.zoom)
      expect(file.length).toBe(screen.length)
      expect(screen.filter((i) => i.layer === 'Callouts').length).toBeGreaterThan(0)
      const pos = (it: Item) => (it.t === 'line' ? [it.x1, it.y1, it.x2, it.y2] : it.t === 'circle' ? [it.cx, it.cy, it.r] : [it.x, it.y])
      screen.forEach((it, k) => pos(it).forEach((p, j) => expect(pos(file[k])[j]).toBeCloseTo(p * plan.zoom, -0.5)))
    }
  })

  it('puts the scale bar over the legend when the legend leaves no room beside it', () => {
    const wide = [{ name: 'A very long molecule name that fills most of a narrow column', colors: ['#000'] }]
    const base = input({ shape: 'molecule', unit: 'mm', width: 85 })
    expect(planSheet({ ...base, legend: wide }).stacked).toBe(true)
    expect(planSheet({ ...base, legend: rows, options: { ...base.options, width: 180 } }).stacked).toBe(false)
  })

  it('advises a larger export when a drawing set’s legend leaves its views small, without stopping it', () => {
    const many = Array.from({ length: 8 }, (_, k) => ({ name: `Residue ${k + 1}`, colors: ['#3366cc'] }))
    const base = input({ shape: 'view', unit: 'mm', width: 85, dpi: 300 }, { layout: 'set', titleBlock: false })
    const small = planSheet({ ...base, legend: many })
    expect(small.problem).toBeNull()
    expect(small.notice).toMatch(/views are small/)
    expect(planSheet({ ...base, legend: rows }).notice).toBeNull()
    expect(planSheet({ ...base, options: { ...base.options, width: 400 }, legend: many }).notice).toBeNull()
  })

  it('says so when a drawing set is too small for its views, rather than failing', () => {
    const plan = planSheet(input({ shape: 'view', unit: 'mm', width: 12, dpi: 300 }, { layout: 'set', titleBlock: false }))
    expect(plan.problem).toMatch(/too small for the drawing set/)
  })

  it('keeps room in a crop for the callouts beside the molecule', () => {
    // A residue at the molecule's left: its note stands to the left of the molecule.
    const anchors = [{ x: -18, y: 4, r: 1.6, top: 6, middle: -18, hidden: false, label: 'Tyr306 (catalytic)', number: 1, hue: 2 }]
    for (const style of ['note', 'balloon'] as const) {
      const base = input({ shape: 'molecule', unit: 'mm', width: 85, dpi: 300 })
      const plan = planSheet({ ...base, callouts: { anchors, style } })
      const items = overlayItems({ width: plan.width, height: plan.height, pictureHeight: plan.pictureHeight, unit: plan.unit, sheet: base.sheet, legend: rows, title: [], stacked: plan.stacked, single: { box, scale: 10 * plan.zoom, pan: plan.pan }, callouts: { anchors, style } })
      const mine = items.filter((i) => i.layer === 'Callouts')
      expect(mine.length).toBeGreaterThan(0)
      for (const it of mine) {
        // The leftmost reach of each item: a note's text runs left from its anchor point.
        const x = it.t === 'text' ? it.x - (it.anchor === 'end' ? measureText(it.text, it.size, it.font) : 0) : it.t === 'circle' ? it.cx - it.r : it.t === 'line' ? Math.min(it.x1, it.x2) : 0
        expect(x).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('leaves room in a fixed frame for the callouts when it fits the molecule', () => {
    const anchors = [
      { x: -18, y: 4, r: 1.6, top: 6, middle: -18, hidden: false, label: 'Tyr306, with a long callout text', number: 1, hue: 2 },
      { x: 18, y: -4, r: 1.6, top: -2, middle: 18, hidden: false, label: 'His180', number: 2, hue: 300 },
    ]
    const fixed = { ...input({ shape: 'fixed', unit: 'px', width: 1200, height: 1200 }), callouts: { anchors, style: 'note' as const } }
    const f = fitView(fixed)
    const plan = planSheet({ ...fixed, view: f })
    const items = overlayItems({ width: plan.width, height: plan.height, pictureHeight: plan.pictureHeight, unit: plan.unit, sheet: fixed.sheet, legend: rows, title: [], stacked: plan.stacked, single: { box, scale: f.scale * plan.zoom, pan: plan.pan }, callouts: fixed.callouts })
    for (const it of items.filter((i) => i.t === 'text' && i.layer === 'Callouts')) {
      if (it.t !== 'text') continue
      const w = measureText(it.text, it.size, it.font)
      const [lo, hi] = it.anchor === 'end' ? [it.x - w, it.x] : [it.x, it.x + w]
      expect(lo).toBeGreaterThanOrEqual(0)
      expect(hi).toBeLessThanOrEqual(plan.width)
    }
  })

  it('fits the molecule inside a fixed frame and a crop inside the stage', () => {
    const fixed = input({ shape: 'fixed', unit: 'px', width: 1200, height: 1200 })
    const f = fitView(fixed)
    const plan = planSheet({ ...fixed, view: f })
    const left = stage.width / 2 + (box.minX - f.pan[0]) * f.scale
    const right = stage.width / 2 + (box.maxX - f.pan[0]) * f.scale
    expect(left).toBeGreaterThan(plan.rect.x)
    expect(right).toBeLessThan(plan.rect.x + plan.rect.w)
    const crop = input({ shape: 'molecule', unit: 'mm', width: 85 })
    const c = planSheet({ ...crop, view: fitView(crop) })
    expect(c.rect.x).toBeGreaterThanOrEqual(0)
    expect(c.rect.y).toBeGreaterThanOrEqual(0)
    expect(c.rect.x + c.rect.w).toBeLessThanOrEqual(stage.width + 1e-6)
    expect(c.rect.y + c.rect.h).toBeLessThanOrEqual(stage.height + 1e-6)
  })
})

describe('uses and sizes', () => {
  it('finds every size again from the options it sets', () => {
    for (const p of SIZES) expect(sizeOf(chooseSize(p.id, DEFAULT_EXPORT))?.id).toBe(p.id)
  })

  it('sets the marks a use asks for', () => {
    const asset = chooseUse('asset', DEFAULT_EXPORT, { ...DEFAULT_SHEET, titleBlock: true })
    expect(asset.sheet).toMatchObject({ dimensions: false, scaleBar: false, legend: false, titleBlock: false })
    expect(asset.options).toMatchObject({ transparent: true, shape: 'molecule' })
    const sheet = chooseUse('sheet', DEFAULT_EXPORT, DEFAULT_SHEET)
    expect(sheet.sheet.titleBlock).toBe(true)
    // Every use sets every mark, so it looks the same after any other use.
    for (const use of ['paper', 'abstract', 'asset', 'sheet'] as const) {
      const after = chooseUse(use, DEFAULT_EXPORT, asset.sheet).sheet
      const fresh = chooseUse(use, DEFAULT_EXPORT, { ...DEFAULT_SHEET, dimensions: true, scaleBar: true, legend: true, titleBlock: true }).sheet
      expect(after).toEqual(fresh)
    }
  })
})

/** Reads back what encodeTiff writes: the tags, and the pixels through inflate and the predictor. */
async function readTiff(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  expect(String.fromCharCode(bytes[0], bytes[1])).toBe('II')
  expect(v.getUint16(2, true)).toBe(42)
  const ifd = v.getUint32(4, true)
  const tags = new Map<number, { type: number; count: number; value: number }>()
  for (let k = 0; k < v.getUint16(ifd, true); k++) {
    const at = ifd + 2 + k * 12
    const type = v.getUint16(at + 2, true)
    tags.set(v.getUint16(at, true), { type, count: v.getUint32(at + 4, true), value: type === 3 ? v.getUint16(at + 8, true) : v.getUint32(at + 8, true) })
  }
  const rational = (tag: number) => {
    const at = tags.get(tag)!.value
    return v.getUint32(at, true) / v.getUint32(at + 4, true)
  }
  const width = tags.get(256)!.value
  const height = tags.get(257)!.value
  const spp = tags.get(277)!.value
  const strip = bytes.subarray(tags.get(273)!.value, tags.get(273)!.value + tags.get(279)!.value)
  const raw = new Uint8Array(await new Response(new Blob([strip as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer())
  if (tags.get(317)?.value === 2) for (let y = 0; y < height; y++) for (let x = spp; x < width * spp; x++) raw[y * width * spp + x] = (raw[y * width * spp + x] + raw[y * width * spp + x - spp]) & 255
  return { width, height, spp, raw, dpi: rational(282), compression: tags.get(259)!.value, alpha: tags.get(338)?.value }
}

describe('TIFF', () => {
  const w = 7
  const h = 5
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) rgba.set([(i * 37) & 255, (i * 91) & 255, (i * 13 + 200) & 255, i % 3 ? 255 : 128], i * 4)

  it('writes RGB pixels back exactly, Deflate-compressed, with the dpi', async () => {
    const t = await readTiff(await encodeTiff(rgba, w, h, 600, false))
    expect([t.width, t.height, t.spp, t.compression, t.dpi]).toEqual([w, h, 3, 8, 600])
    for (let i = 0; i < w * h; i++) expect([...t.raw.subarray(i * 3, i * 3 + 3)]).toEqual([...rgba.subarray(i * 4, i * 4 + 3)])
  })

  it('keeps the alpha of a cut-out as unassociated alpha', async () => {
    const t = await readTiff(await encodeTiff(rgba, w, h, 300, true))
    expect([t.spp, t.alpha, t.dpi]).toEqual([4, 2, 300])
    expect([...t.raw]).toEqual([...rgba])
  })

  it('stores a dpi that is not a whole number as a fraction', async () => {
    expect((await readTiff(await encodeTiff(rgba, w, h, 299.5, false))).dpi).toBeCloseTo(299.5, 6)
  })
})

describe('project files with bad values', () => {
  const file = (extra: object) => JSON.stringify({ schema: SCHEMA, version: 1, source: { kind: 'sample', id: '1CRN', name: '1CRN' }, ...extra })

  it('keeps the default hues when the file has none', () => {
    expect(parseProject(file({ appearance: { hues: [] } })).appearance.hues.length).toBeGreaterThan(0)
  })

  it('has no view (so the app fits the named one) when the turn is not four numbers', () => {
    expect(parseProject(file({ view: { rotation: [1, 0], pan: [0, 0], scale: 5 } })).view).toBeUndefined()
    expect(parseProject(file({})).view).toBeUndefined()
  })

  it('keeps the stage a view was framed on, and drops one that isn’t a size', () => {
    const view = (stage: unknown) => parseProject(file({ view: { rotation: [0, 0, 0, 1], pan: [1, 2], scale: 5, stage } })).view!
    expect(view([1008, 713]).stage).toEqual([1008, 713])
    for (const bad of [undefined, [0, 713], ['1008', 713], [1008], 'wide']) expect('stage' in view(bad)).toBe(false)
  })

  it('makes a saved turn a unit quaternion', () => {
    const q = parseProject(file({ view: { rotation: [0, 0, 0, 2], pan: [1, 2], scale: 5 } })).view!.rotation
    expect(q).toEqual([0, 0, 0, 1])
  })

  it('drops unknown choices and hues that are not numbers', () => {
    const p = parseProject(file({ sheet: { layout: 'grid' }, appearance: { colorBy: 'rainbow', hueOverrides: { A: 'red', B: 40 } }, recipe: { lines: 'crayon' }, export: { format: 'gif', shape: 'oval' } }))
    expect(p.sheet.layout).toBe('single')
    expect(p.appearance.colorBy).toBe('molecule')
    expect(p.appearance.hueOverrides).toEqual({ B: 40 })
    expect(p.recipe.lines).toBe('drawing')
    expect([p.export.format, p.export.shape]).toEqual([DEFAULT_EXPORT.format, DEFAULT_EXPORT.shape])
  })
})

describe('scale bar labels', () => {
  const labels = (width: number, scale: number) =>
    sheetMarks({ minX: 0, maxX: 0, minY: 0, maxY: 0 }, { scale, pan: [0, 0] }, width, 300, { dimensions: false, scaleBar: true, lengthUnit: 'A', unit: 1 })
      .filter((m) => m.kind === 'text')
      .map((m) => (m.kind === 'text' ? m.text : ''))

  it('gives 0, half and the length where the bar is long enough for three', () => {
    expect(labels(1000, 4)).toEqual(['0', '25', '50 Å'])
  })

  it('leaves the half way label out where it would run into the others', () => {
    // A 20 Å bar 40 px long: "10" would sit between "0" and "20 Å" with no room.
    expect(labels(200, 2)).toEqual(['0', '20 Å'])
  })
})

describe('drawing set with a legend', () => {
  it('fits the top-right view below the legend, clear of it', () => {
    // A round cloud in a wide frame, so every view is as tall as its cell allows and the legend would touch it.
    const n = 200
    const position = new Float32Array(n * 3)
    const radius = new Float32Array(n).fill(1.5)
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2 * 7
      const z = (i / n) * 2 - 1
      const r = Math.sqrt(1 - z * z) * 20
      position.set([Math.cos(t) * r, Math.sin(t) * r, z * 20], i * 3)
    }
    const axes = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]
    const chains = ['A', 'B', 'C', 'D'].map((c) => ({ name: `Chain ${c}`, colors: ['#3366cc'] }))
    const legend = legendSize(chains)
    const set = setCells({ position, radius, count: n }, axes, 1600, 600, 1, legend)
    const cell = set.cells.find((c) => c.number === 2)!
    const top = cell.picture / 2 - (cell.box.maxY - cell.pan[1]) * set.scale
    const bottom = cell.picture / 2 - (cell.box.minY - cell.pan[1]) * set.scale
    // The legend's foot, in the cell: its top edge (14 px down) plus its height. The view still fits its cell.
    expect(top).toBeGreaterThan(14 + legend.h)
    expect(bottom).toBeLessThan(cell.picture)
  })

  it('puts a legend too long for the top-right view in a band under the views, at a scale near the full one', () => {
    const n = 200
    const position = new Float32Array(n * 3)
    const radius = new Float32Array(n).fill(1.5)
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2 * 7
      const z = (i / n) * 2 - 1
      const r = Math.sqrt(1 - z * z) * 20
      position.set([Math.cos(t) * r, Math.sin(t) * r, z * 20], i * 3)
    }
    const axes = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]
    // Two molecules, a ligand row and five highlighted residues.
    const many = ['Protein', 'Nucleic acid', 'Ligands', 'His142', 'Asp178', 'His180', 'Asp267', 'Tyr306'].map((name) => ({ name, colors: ['#3366cc'] }))
    const plain = setCells({ position, radius, count: n }, axes, 800, 600, 1)
    const set = setCells({ position, radius, count: n }, axes, 800, 600, 1, legendSize(many))
    expect(set.band).toBeGreaterThan(0)
    expect(set.scale).toBeGreaterThan(0.5 * plain.scale)
    for (const c of set.cells) expect(c.y + c.h).toBeLessThanOrEqual(600 - set.band + 1e-6)
    const items = overlayItems({ width: 800, height: 600, pictureHeight: 600, unit: 1, sheet: { ...DEFAULT_SHEET, layout: 'set', titleBlock: false }, legend: many, title: [], stacked: false, set })
    const legendItems = items.filter((i) => i.layer === 'Legend')
    expect(legendItems.length).toBeGreaterThan(0)
    for (const it of legendItems) expect(it.t === 'line' ? Math.min(it.y1, it.y2) : it.t === 'circle' ? it.cy - it.r : it.t === 'text' ? it.y - it.size : it.y).toBeGreaterThanOrEqual(600 - set.band)
  })
})

describe('narrow sheets and long thin molecules', () => {
  // Where a text item reaches, in its frame's px: rotated labels read upward, their letters left of the baseline.
  const reach = (it: Item) => {
    if (it.t !== 'text') return null
    const L = measureText(it.text, it.size, it.font, it.weight)
    if (it.rotate === -90) return { x0: it.x - 0.75 * it.size, x1: it.x + 0.25 * it.size, y0: it.y - L / 2, y1: it.y + L / 2 }
    const x0 = it.anchor === 'middle' ? it.x - L / 2 : it.anchor === 'end' ? it.x - L : it.x
    return { x0, x1: x0 + L, y0: it.y - 0.75 * it.size, y1: it.y + 0.25 * it.size }
  }
  // A 312 bp B-DNA duplex seen from the front: 106 nm long, 2.3 nm across.
  const duplex = { minX: -530, maxX: 530, minY: -11.5, maxY: 11.5 }
  const items = (plan: ReturnType<typeof planSheet>, view: { scale: number; pan: [number, number] }, sheet: SheetOptions, legend = rows, title: [string, string][] = []) =>
    overlayItems({ width: plan.width, height: plan.height, pictureHeight: plan.pictureHeight, unit: plan.unit, sheet, legend, title, stacked: plan.stacked, single: { box: duplex, scale: view.scale * plan.zoom, pan: plan.pan } })

  it('keeps the title block inside a one-column sheet, leaving out the date and view before the name, scale or credit', () => {
    const sheet = { ...DEFAULT_SHEET, titleBlock: true }
    const base = { ...input({ shape: 'molecule', unit: 'mm', width: 85, dpi: 600, lettering: 7 }, sheet), box: duplex }
    const view = fitView(base)
    const plan = planSheet({ ...base, view })
    const title = titleCells({ molecule: 'Idealised all-atom B-DNA of a long test sequence, 312 bp', id: 'DNA', view: 'Front' }, '710 000 : 1', '2026-12-08')
    const block = items(plan, view, sheet, rows, title).filter((i) => i.layer === 'Title block' && i.t === 'text')
    for (const it of block) expect(reach(it)!.x1).toBeLessThanOrEqual(plan.width)
    const texts = block.map((i) => (i.t === 'text' ? i.text : ''))
    expect(texts).toEqual(expect.arrayContaining(['Scale', '710 000 : 1', 'Molecule Studio', 'After D. S. Goodsell']))
    expect(texts).not.toContain('2026-12-08')
    // The name keeps room to be read.
    const name = block.find((i) => i.t === 'text' && i.text.startsWith('Idealised'))
    expect(name && name.t === 'text' && name.text.length).toBeGreaterThan(8)
    // On a wide sheet every cell stays.
    const wide = planSheet({ ...base, options: { ...base.options, width: 260 }, view })
    expect(items(wide, view, sheet, rows, title).some((i) => i.t === 'text' && i.text === '2026-12-08')).toBe(true)
  })

  it('keeps a long thin molecule’s dimension labels on the sheet', () => {
    const sheet = { ...DEFAULT_SHEET, dimensions: true }
    for (const width of [85, 120, 180]) {
      const base = { ...input({ shape: 'molecule', unit: 'mm', width, dpi: 600, lettering: 7 }, sheet), box: duplex }
      const view = fitView(base)
      const plan = planSheet({ ...base, view })
      const dims = items(plan, view, sheet).filter((i) => i.layer === 'Dimensions' && i.t === 'text')
      expect(dims.length).toBe(2)
      for (const it of dims) {
        const r = reach(it)!
        expect(r.x0).toBeGreaterThanOrEqual(0)
        expect(r.x1).toBeLessThanOrEqual(plan.width)
        expect(r.y0).toBeGreaterThanOrEqual(0)
        expect(r.y1).toBeLessThanOrEqual(plan.pictureHeight)
      }
    }
  })

  it('fits the molecule clear of a long legend in a fixed frame, and leaves it where it was when they miss', () => {
    const many = Array.from({ length: 16 }, (_, k) => ({ name: `Region ${k + 1}, bases ${k * 20 + 1}-${k * 20 + 20} [sense]`, colors: ['#3366cc'] }))
    const sheet = { ...DEFAULT_SHEET, legend: true, scaleBar: true, dimensions: true }
    const base = { ...input({ shape: 'fixed', unit: 'mm', width: 260, height: 110, dpi: 300, lettering: 7 }, sheet), box: duplex, legend: many }
    const view = fitView(base)
    const plan = planSheet({ ...base, view })
    const s = plan.screenUnit
    const drawn = legendSize(plan.legend)
    const legendTop = plan.picture.y + plan.picture.h - (16 + drawn.h) * s
    const legendRight = plan.picture.x + (16 + drawn.w) * s
    const left = stage.width / 2 + (duplex.minX - view.pan[0]) * view.scale
    const right = stage.width / 2 + (duplex.maxX - view.pan[0]) * view.scale
    const bottom = stage.height / 2 - (duplex.minY - view.pan[1]) * view.scale
    expect(left >= legendRight || bottom <= legendTop).toBe(true)
    expect(right).toBeLessThanOrEqual(plan.picture.x + plan.picture.w)
    // A one-row legend under a round molecule misses it: the fit is the plain one.
    const round = { ...input({ shape: 'fixed', unit: 'mm', width: 180, height: 180, dpi: 300 }, sheet), box: { minX: -30, maxX: 30, minY: -30, maxY: 30 } }
    const plain = fitView({ ...round, sheet: { ...sheet, legend: false }, legend: [] })
    expect(fitView(round)).toEqual(plain)
  })
})

describe('legends too wide for their frame', () => {
  const twelve = Array.from({ length: 12 }, (_, k) => `#${(48 + k * 16).toString(16)}66cc`)
  // 6HKT coloured by chain, as the app lists it: four histones of twelve chains each, and the two DNA strands.
  const histones = [
    ['Histone H3.1', 'A, E, a, e, K, O, k, o, U, Y, u, y'],
    ['Histone H4', 'B, F, b, f, L, P, l, p, V, Z, v, z'],
    ['Histone H2A type 1-B/E', 'C, G, c, g, M, Q, m, q, W, 0, w, 2'],
    ['Histone H2B type 1-J', 'D, H, d, h, N, R, n, r, X, 1, x, 3'],
  ].map(([name, chains]) => ({ name: `${name}, chains ${chains}`, short: `${name}, 12 chains`, colors: twelve }))
  const array = [
    ...histones,
    // A row that fits on its own: it counts its chains with the others, so the legend reads as one table.
    { name: 'Linker histone, chains S, T', short: 'Linker histone, 2 chains', colors: twelve.slice(0, 2) },
    { name: 'DNA (1122-MER), chain I', colors: ['#cc6633'] },
    { name: 'DNA (1122-MER), chain J', colors: ['#cc6633'] },
  ]
  // How far right an item reaches, in its frame's px.
  const right = (it: Item) =>
    it.t === 'rect' ? it.x + it.w : it.t === 'circle' ? it.cx + it.r : it.t === 'line' ? Math.max(it.x1, it.x2) : it.t === 'text' ? it.x + measureText(it.text, it.size, it.font, it.weight) : 0
  const drawnLegend = (plan: ReturnType<typeof planSheet>, base: PlanInput, view: { scale: number; pan: [number, number] }) =>
    overlayItems({
      width: plan.width,
      height: plan.height,
      pictureHeight: plan.pictureHeight,
      unit: plan.unit,
      sheet: base.sheet,
      legend: plan.legend,
      title: [],
      stacked: plan.stacked,
      single: { box: base.box, scale: view.scale * plan.zoom, pan: plan.pan },
    }).filter((i) => i.layer === 'Legend')

  it('counts the chains in every row of a chain-coloured legend on a one-column crop, inside the frame', () => {
    const base = { ...input({ shape: 'molecule', unit: 'mm', width: 85, dpi: 600, lettering: 7 }), legend: array }
    const view = fitView(base)
    const plan = planSheet({ ...base, view })
    const drawn = drawnLegend(plan, base, view)
    expect(drawn.length).toBeGreaterThan(0)
    for (const it of drawn) expect(right(it)).toBeLessThanOrEqual(plan.width - 16 * plan.unit + 0.5)
    expect(plan.legend.map((r) => r.name)).toEqual([
      'Histone H3.1, 12 chains',
      'Histone H4, 12 chains',
      'Histone H2A type 1-B/E, 12 chains',
      'Histone H2B type 1-J, 12 chains',
      'Linker histone, 2 chains',
      'DNA (1122-MER), chain I',
      'DNA (1122-MER), chain J',
    ])
    expect(plan.notice).toBeNull()
  })

  it('lists every chain when the frame has room for them', () => {
    const base = { ...input({ shape: 'molecule', unit: 'mm', width: 180, dpi: 600, lettering: 7 }), legend: array }
    const plan = planSheet({ ...base, view: fitView(base) })
    expect(plan.legend.map((r) => r.name)).toEqual(array.map((r) => r.name))
  })

  it('cuts a name still too long for the frame short, and says how to show it whole', () => {
    const long = [{ name: 'Glyceraldehyde-3-phosphate dehydrogenase of a thermophilic archaeon, recombinant', colors: ['#3366cc'] }]
    const base = { ...input({ shape: 'molecule', unit: 'mm', width: 50, dpi: 600, lettering: 7 }), legend: long }
    const plan = planSheet({ ...base, view: fitView(base) })
    const name = plan.legend[0].name
    expect(name.endsWith('…')).toBe(true)
    expect(long[0].name.startsWith(name.slice(0, -1))).toBe(true)
    expect(legendSize(plan.legend).w).toBeLessThanOrEqual(plan.width / plan.unit - 32 + 0.5)
    expect(plan.notice).toMatch(/cut short.*lettering smaller/)
  })

  it('leaves no comma before the ellipsis of a cut name', () => {
    // Room for the twelve swatches and "Histone H4," with its ellipsis, not for the count after it.
    const h4 = histones[1]
    const room = legendSize([{ ...h4, name: '' }]).w + measureText('Histone H4,…', 12, 'sans') + 1
    expect(fitLegend([h4], room).rows[0].name).toBe('Histone H4…')
  })

  it('keeps the legend inside a fixed frame in px on a phone’s stage, where the lettering follows the screen', () => {
    const base = { ...input({ shape: 'fixed', unit: 'px', width: 1328, height: 531 }), stage: { width: 375, height: 640 }, legend: array }
    const view = fitView(base)
    const plan = planSheet({ ...base, view })
    const drawn = drawnLegend(plan, base, view)
    expect(drawn.length).toBeGreaterThan(0)
    for (const it of drawn) expect(right(it)).toBeLessThanOrEqual(plan.width - 16 * plan.unit + 0.5)
    expect(plan.notice).toMatch(/cut short.*wider window/)
  })

  it('fits a drawing set’s legend across its sheet', () => {
    const base = { ...input({ shape: 'view', unit: 'mm', width: 85, dpi: 300, lettering: 7 }, { layout: 'set', titleBlock: false }), legend: array }
    const plan = planSheet(base)
    const band = (legendSize(plan.legend).h + 28) * plan.unit
    const drawn = overlayItems({ width: plan.width, height: plan.height, pictureHeight: plan.pictureHeight, unit: plan.unit, sheet: base.sheet, legend: plan.legend, title: [], stacked: false, set: { cells: [], scale: 1, band } }).filter(
      (i) => i.layer === 'Legend',
    )
    expect(drawn.length).toBeGreaterThan(0)
    for (const it of drawn) expect(right(it)).toBeLessThanOrEqual(plan.width - 14 * plan.unit + 0.5)
  })
})

describe('title block', () => {
  it('calls the id a PDB ID only when it is one', () => {
    const label = (id: string) => titleCells({ molecule: 'M', id, view: 'Front' }, '1 : 1', '2026-12-09')[1][0]
    expect(label('1C3W')).toBe('PDB ID')
    expect(label('pdb_00001c3w')).toBe('PDB ID')
    expect(label('bR trimer')).toBe('File')
    expect(label('1C3W-OPM')).toBe('File')
  })

  it('keeps every cell whole when the sheet has room, whatever the sums round to', () => {
    // Cells exactly as wide as their text: rounding in their sum must not shorten the last one.
    for (const width of [180, 210, 260, 297, 420]) {
      const base = input({ shape: 'fixed', unit: 'mm', width, height: 110, dpi: 300, lettering: 7 }, { titleBlock: true })
      const plan = planSheet({ ...base, view: fitView(base) })
      const title = titleCells({ molecule: 'Idealised B-DNA of a long test sequence, 312 bp, with one modified base near the end of a strand', id: 'DNA', view: 'Front' }, '1 800 000 : 1', '2026-12-08')
      const texts = overlayItems({ width: plan.width, height: plan.height, pictureHeight: plan.pictureHeight, unit: plan.unit, sheet: base.sheet, legend: [], title, stacked: false })
        .filter((i) => i.layer === 'Title block' && i.t === 'text')
        .map((i) => (i.t === 'text' ? i.text : ''))
      for (const whole of ['File', 'DNA', 'View', 'Front', 'Scale', '1 800 000 : 1', 'Drawn', '2026-12-08', 'Molecule Studio', 'After D. S. Goodsell']) expect(texts).toContain(whole)
    }
  })
})

describe('one picture on any stage', () => {
  const big = { width: 1008, height: 713 }
  const phone = { width: 349, height: 473 }
  const view = { pan: [4, -3] as [number, number], scale: 6 }

  it('a fixed frame holds the same part of the molecule, whatever the window', () => {
    for (const o of [{ unit: 'px', width: 1328, height: 531 }, { unit: 'mm', width: 297, height: 210 }] as const) {
      const at = (stage: typeof big, v: typeof view) => {
        const i = input({ shape: 'fixed', ...o }, {}, v)
        const p = planSheet({ ...i, stage })
        return { pxPerA: v.scale * p.zoom, pan: p.pan }
      }
      const a = at(big, view)
      const k = stageRatio(big, phone, { ...DEFAULT_EXPORT, shape: 'fixed', ...o })
      const b = at(phone, { ...view, scale: view.scale * k })
      expect(b.pxPerA / a.pxPerA).toBeCloseTo(1, 2)
      expect(b.pan[0]).toBeCloseTo(a.pan[0], 6)
      expect(b.pan[1]).toBeCloseTo(a.pan[1], 6)
    }
  })

  it('a crop that was on the stage stays on it', () => {
    const o = { ...DEFAULT_EXPORT, shape: 'molecule', unit: 'mm', width: 85, dpi: 600 } as const
    const fit = fitView({ ...input(o), stage: big })
    const k = stageRatio(big, phone, o)
    const r = planSheet({ ...input(o, {}, { ...view, ...fit, scale: fit.scale * k }), stage: phone }).rect
    expect(onStage(r, phone)).toBe(true)
    expect(onStage(planSheet({ ...input(o, {}, { ...view, ...fit }), stage: phone }).rect, phone)).toBe(false)
  })
})
