import { describe, expect, it } from 'vitest'
import { layoutSet } from './drawingSet'
import { fitBox, sheetMarks, viewBox } from './marks'
import { crc32, readDpi, withDpi } from './png'
import { DEFAULT_EXPORT, defaultProject, merge, parseProject, ProjectError, serializeProject, VERSION } from './project'
import { turn } from './turn'
import { drawingScale, formatLength, formatScale, fromPx, niceLength, toPx } from './units'
import { principalAxes } from '../molecule/axes'

describe('units', () => {
  it('turns mm and inches into pixels at a dpi and back', () => {
    expect(toPx(25.4, 'mm', 300)).toBeCloseTo(300)
    expect(toPx(2, 'in', 150)).toBe(300)
    expect(fromPx(toPx(180, 'mm', 600), 'mm', 600)).toBeCloseTo(180)
  })

  it('gives the drawing scale of a print: 1 Å drawn as 2 mm is 20 000 000 : 1', () => {
    const pxPerA = (2 / 25.4) * 300
    expect(drawingScale(pxPerA, 300)).toBeCloseTo(2e7, 0)
    expect(formatScale(2e7)).toBe('20 000 000 : 1')
    expect(formatScale(12_345_678)).toBe('12 000 000 : 1')
  })

  it('picks round scale bar lengths', () => {
    expect(niceLength(37)).toBe(20)
    expect(niceLength(55)).toBe(50)
    expect(niceLength(9.9)).toBe(5)
    expect(niceLength(100)).toBe(100)
    expect(formatLength(52.34)).toBe('52.3 Å')
    expect(formatLength(523.4, 'nm')).toBe('52.3 nm')
  })
})

describe('PNG print size', () => {
  // The smallest PNG: 1 x 1 grey pixel, from a canvas, without a pHYs chunk.
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

  it('computes the PNG CRC', () => {
    expect(crc32(new TextEncoder().encode('IEND'))).toBe(0xae426082)
  })

  it('writes the dpi after IHDR, once, readable again', () => {
    expect(readDpi(png)).toBeNull()
    const out = withDpi(png, 300)
    expect(readDpi(out)).toBeCloseTo(300, 0)
    // IHDR is 8 + 25 bytes; pHYs follows it.
    expect(String.fromCharCode(...out.subarray(37, 41))).toBe('pHYs')
    const again = withDpi(out, 600)
    expect(again.length).toBe(out.length)
    expect(readDpi(again)).toBeCloseTo(600, 0)
  })
})

describe('marks', () => {
  const box = { minX: -20, maxX: 30, minY: -10, maxY: 10 }

  it('dimensions the molecule’s width and height in the view', () => {
    const marks = sheetMarks(box, { scale: 5, pan: [5, 0] }, 600, 400, { dimensions: true, scaleBar: false, lengthUnit: 'A', unit: 1 })
    const texts = marks.filter((m) => m.kind === 'text').map((m) => (m.kind === 'text' ? m.text : ''))
    expect(texts).toEqual(['50.0 Å', '20.0 Å'])
    // The width's extension lines stand at the box's sides on screen.
    const ext = marks.filter((m) => m.kind === 'line' && m.role === 'dim-ext').map((m) => (m.kind === 'line' ? m.x1 : 0))
    expect(ext.slice(0, 2)).toEqual([300 + (-20 - 5) * 5, 300 + (30 - 5) * 5])
  })

  it('makes a scale bar of four blocks of a round length', () => {
    const marks = sheetMarks(box, { scale: 4, pan: [0, 0] }, 600, 400, { dimensions: false, scaleBar: true, lengthUnit: 'A', unit: 1 })
    const blocks = marks.filter((m) => m.kind === 'rect')
    expect(blocks).toHaveLength(4)
    const total = blocks.reduce((s, b) => s + (b.kind === 'rect' ? b.w : 0), 0)
    // A fifth of 600 px at 4 px/Å is 30 Å; the round length below that is 20 Å.
    expect(total / 4).toBeCloseTo(20)
    expect(marks.some((m) => m.kind === 'text' && m.text === '20 Å')).toBe(true)
  })

  it('fits a box in a frame, centred', () => {
    const fit = fitBox(box, 500, 500, 1)
    expect(fit.scale).toBe(10)
    expect(fit.pan).toEqual([5, 0])
  })
})

describe('drawing set', () => {
  // An L-shaped cloud, so each view differs.
  const pts: number[] = []
  for (let i = 0; i < 40; i++) pts.push(i, 0, 0, 0, i / 2, 0, 0, 0, i / 4)
  const position = new Float32Array(pts)
  const radius = new Float32Array(position.length / 3).fill(1)
  const axes = principalAxes(position, radius.length)

  it('aligns the top view with the front across and the side view with the front up and down', () => {
    const set = layoutSet({ position, radius, count: radius.length }, axes, 800, 600, 1)
    const cell = (v: string) => set.cells.find((c) => c.view === v)!
    expect(cell('top').pan[0]).toBeCloseTo(cell('front').pan[0])
    expect(cell('side').pan[1]).toBeCloseTo(cell('front').pan[1])
    expect(cell('top').x).toBe(cell('front').x)
    expect(cell('top').y).toBeLessThan(cell('front').y)
    expect(cell('side').x).toBeGreaterThan(cell('front').x)
  })

  it('draws all four views at one scale that fits the largest', () => {
    const set = layoutSet({ position, radius, count: radius.length }, axes, 800, 600, 1)
    for (const c of set.cells) {
      const b = c.box
      expect((b.maxX - b.minX) * set.scale).toBeLessThanOrEqual(c.w)
      expect((b.maxY - b.minY) * set.scale).toBeLessThanOrEqual(c.picture)
    }
  })
})

describe('turning', () => {
  it('turns a drag to the right about the vertical, the front moving right', () => {
    const q = turn([0, 0, 0, 1], 0.3, 0)
    // The point in front (0, 0, 1) moves toward +x.
    const [x, y, z, w] = q
    const px = 2 * (x * z + y * w)
    expect(px).toBeGreaterThan(0.2)
    expect(Math.hypot(...q)).toBeCloseTo(1, 10)
  })

  it('tips the front down on a drag down', () => {
    const [x, y, z, w] = turn([0, 0, 0, 1], 0, 0.3)
    const py = 2 * (y * z - x * w)
    expect(py).toBeLessThan(-0.2)
  })
})

describe('project files', () => {
  const source = { kind: 'rcsb' as const, id: '1AON', name: '1AON' }

  it('saves and opens again as it was', () => {
    const p = defaultProject(source)
    p.appearance.hiddenChains = ['O', 'P']
    p.appearance.hueOverrides = { 'entity:0': 28 }
    p.appearance.picks = { 'chain:O': '7,5,10', ligand: '10,1,1' }
    p.recipe.drawing.detail = 'chains'
    p.export.lineWeight = 0.18
    p.appearance.representation = 'cartoon'
    p.recipe.lineFit = false
    p.recipe.fill = 'white'
    p.view = { rotation: [0, 0.6, 0, 0.8], pan: [3, -2], scale: 4.5 }
    p.viewName = 'free'
    const back = parseProject(serializeProject(p, '0.1.0'))
    expect(back).toEqual(p)
  })

  it('opens a file from before a setting existed, with that setting’s default', () => {
    const old = JSON.stringify({ schema: 'molecule-studio.project', version: 1, source, recipe: { lines: 'drawing' }, sheet: { dimensions: false } })
    const p = parseProject(old)
    expect(p.sheet.dimensions).toBe(false)
    expect(p.sheet.scaleBar).toBe(true)
    expect(p.recipe.drawing.outline).toBe(2.5)
    expect(p.export.lineWeight).toBe('view')
    // Before 0.4.0: drawn as spheres, with lines fitted to the size.
    expect(p.appearance.representation).toBe('spacefill')
    expect(p.recipe.lineFit).toBe(true)
    expect(p.recipe.fill).toBe('colour')
  })

  it('opens a project from before 0.5.0 in the colours it was drawn in, and keeps only well-formed picks', () => {
    const file = (appearance: object) => JSON.stringify({ schema: 'molecule-studio.project', version: 1, source, appearance })
    const old = parseProject(file({ saturation: 0.6, hueOverrides: { 'entity:0': 28 } }))
    expect(old.appearance.palette).toBe('classic')
    expect(old.appearance.saturation).toBe(0.6)
    expect(old.appearance.hueOverrides).toEqual({ 'entity:0': 28 })
    expect(defaultProject(source).appearance.palette).toBe('roles')
    expect(parseProject(file({ palette: 'rainbow' })).appearance.palette).toBe('roles')
    const picks = { 'entity:0': '5,6,10', 'chain:A': '12,0,0', 'chain:B': '10,10', bogus: '5,5,5', ligand: 3, ion: '10,8,0' }
    expect(parseProject(file({ palette: 'roles', picks })).appearance.picks).toEqual({ 'entity:0': '5,6,10', ion: '10,8,0' })
  })

  it('opens a Black and white project from before 0.4.0 on white, as that style now draws', () => {
    const old = (preset: string) => JSON.stringify({ schema: 'molecule-studio.project', version: 1, source, preset, recipe: { lines: 'illustrate' } })
    expect(parseProject(old('ink')).recipe.fill).toBe('white')
    expect(parseProject(old('motm')).recipe.fill).toBe('colour')
    expect(parseProject(old('custom')).recipe.fill).toBe('colour')
    expect(parseProject(old('constructor')).recipe.fill).toBe('colour')
    // A fill saved in the file wins over its style's.
    const saved = JSON.stringify({ schema: 'molecule-studio.project', version: 1, source, preset: 'ink', recipe: { fill: 'colour' } })
    expect(parseProject(saved).recipe.fill).toBe('colour')
  })

  it('drops wrongly typed values instead of breaking', () => {
    const bad = JSON.stringify({ schema: 'molecule-studio.project', version: 1, source, appearance: { representation: 'wireframe' }, recipe: { lineWeight: 'heavy', lineFit: 'yes', fill: 'grey', shadow: { floor: null, reach: 'view' } }, export: { width: -5, unit: 'cubits', lineWeight: 'view' } })
    const p = parseProject(bad)
    expect(p.appearance.representation).toBe('spacefill')
    expect(p.recipe.lineFit).toBe(true)
    expect(p.recipe.fill).toBe('colour')
    expect(p.recipe.lineWeight).toBe(1)
    expect(p.recipe.shadow.floor).toBe(0.5)
    // 'view' is only for the export's line weight; a number setting never takes it.
    expect(p.recipe.shadow.reach).toBe(2.5)
    expect(p.export.width).toBe(DEFAULT_EXPORT.width)
    expect(p.export.unit).toBe('mm')
  })

  it('refuses other files and newer versions with clear messages', () => {
    expect(() => parseProject('{"schema":"something-else"}')).toThrow(ProjectError)
    expect(() => parseProject('not json')).toThrow(/isn’t a Molecule Studio project/)
    expect(() => parseProject(JSON.stringify({ schema: 'molecule-studio.project', version: VERSION + 1, source }))).toThrow(/newer Molecule Studio/)
    expect(() => parseProject(JSON.stringify({ schema: 'molecule-studio.project', version: 1, source: { kind: 'file', id: 'x' } }))).toThrow(/molecule file is missing/)
  })

  it('merges only known keys of the right type', () => {
    expect(merge({ a: 1, b: 'x' }, { a: 'no', b: 'y', c: 3 })).toEqual({ a: 1, b: 'y' })
    expect(merge([1, 2], [3, 'x'])).toEqual([1, 2])
    expect(merge({ m: {} as Record<string, number> }, { m: { 'chain:A': 40 } })).toEqual({ m: { 'chain:A': 40 } })
  })
})

describe('the view box', () => {
  it('turns with the view', () => {
    const p = new Float32Array([10, 0, 0, -10, 0, 0])
    const r = new Float32Array([1, 1])
    const flat = viewBox(p, r, 2, [0, 0, 0, 1])
    expect(flat.maxX - flat.minX).toBeCloseTo(22)
    const s = Math.SQRT1_2
    const turned = viewBox(p, r, 2, [0, s, 0, s])
    expect(turned.maxX - turned.minX).toBeCloseTo(2, 5)
  })
})
