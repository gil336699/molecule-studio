// The project file: everything needed to open a drawing again as it was, as versioned JSON.
// Old files keep opening: every section is merged over today's defaults, so fields added later get their defaults,
// and unknown or wrongly typed fields are dropped rather than breaking the app.
import { DEFAULT_APPEARANCE, type Appearance } from '../molecule/appearance'
import { parseTenths } from '../molecule/palette'
import { cloneRecipe, FILLS, PRESETS, type Fill, type PresetId, type Recipe } from '../illustrate/recipe'
import { DEFAULT_EMPHASIS, type Emphasis, type Highlight } from '../molecule/highlight'
import type { ViewState } from '../render/renderer'
import type { Unit } from './units'

export const SCHEMA = 'molecule-studio.project'
export const VERSION = 1

export type ViewName = 'front' | 'side' | 'top' | 'axo' | 'ligand' | 'residue' | 'free'

export interface SheetOptions {
  /** One view, or the drawing set: top, front, side and axonometric on one sheet. */
  layout: 'single' | 'set'
  dimensions: boolean
  scaleBar: boolean
  legend: boolean
  titleBlock: boolean
  lengthUnit: 'A' | 'nm'
  /** The membrane's planes, where the file marks a membrane and the view sees it level. */
  membrane: boolean
}

/** What an export is for. Choosing one sets the size, file and marks to suit; any of them can be changed after. */
export type Purpose = 'paper' | 'abstract' | 'asset' | 'sheet'

/** The export's shape: the whole stage, a fixed width and height, or cropped close round the molecule and its marks. */
export type Shape = 'view' | 'fixed' | 'molecule'

export interface ExportOptions {
  purpose: Purpose
  format: 'png' | 'tiff' | 'svg'
  shape: Shape
  unit: Unit
  /** Width in `unit`. */
  width: number
  /** Height in `unit`, for the fixed shape; the other shapes set their own. */
  height: number
  /** Dots per inch: sets the pixels of a print size, and is saved in the file for layout programs. */
  dpi: number
  transparent: boolean
  /** SVG only: the molecule as four pictures (colour, shadow, depth fade, lines) on their own layers. */
  layers: boolean
  /** Prints only: the size of the lettering in points; the marks grow and shrink with it. Screens follow the picture. */
  lettering: number
  /** Inside line weight on paper in mm, or 'view' to scale the lines with the picture, as on screen. */
  lineWeight: 'view' | number
}

/** Where the molecule came from: a bundled sample, an RCSB entry fetched by ID, or a file (kept in the project). */
export interface Source {
  kind: 'sample' | 'rcsb' | 'file'
  id: string
  name: string
  text?: string
}

export interface Project {
  source: Source
  appearance: Appearance
  preset: PresetId | 'custom'
  recipe: Recipe
  view: ViewState
  viewName: ViewName
  sheet: SheetOptions
  export: ExportOptions
  /** Highlighted residues and their callouts. */
  emphasis: Emphasis
}

export const DEFAULT_SHEET: SheetOptions = { layout: 'single', dimensions: true, scaleBar: true, legend: true, titleBlock: false, lengthUnit: 'A', membrane: true }
export const DEFAULT_EXPORT: ExportOptions = {
  purpose: 'paper',
  format: 'tiff',
  shape: 'molecule',
  unit: 'mm',
  width: 85,
  height: 60,
  dpi: 600,
  transparent: false,
  layers: false,
  lettering: 7,
  lineWeight: 'view',
}

export function defaultProject(source: Source): Project {
  return {
    source,
    appearance: structuredClone(DEFAULT_APPEARANCE),
    preset: 'drawing',
    recipe: cloneRecipe(PRESETS.drawing.recipe),
    view: { rotation: [0, 0, 0, 1], pan: [0, 0], scale: 10 },
    viewName: 'front',
    sheet: { ...DEFAULT_SHEET },
    export: { ...DEFAULT_EXPORT },
    emphasis: structuredClone(DEFAULT_EMPHASIS),
  }
}

export class ProjectError extends Error {}

export function serializeProject(p: Project, appVersion: string): string {
  return JSON.stringify({ schema: SCHEMA, version: VERSION, app: appVersion, saved: new Date().toISOString(), ...p }, null, 1)
}

/** A project as read from a file. A file without a view has none, so the app fits its named view. */
export type OpenedProject = Omit<Project, 'view'> & { view?: ViewState }

export function parseProject(text: string): OpenedProject {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new ProjectError('This file isn’t a Molecule Studio project. Projects are .molecule.json files saved from the app.')
  }
  if (!isObject(raw) || raw.schema !== SCHEMA) {
    throw new ProjectError('This file isn’t a Molecule Studio project. Projects are .molecule.json files saved from the app.')
  }
  const version = typeof raw.version === 'number' ? raw.version : 0
  if (version > VERSION) {
    throw new ProjectError(`This project was saved by a newer Molecule Studio (file version ${version}). Update the app to open it.`)
  }
  const source = raw.source
  if (!isObject(source) || typeof source.id !== 'string' || !['sample', 'rcsb', 'file'].includes(source.kind as string)) {
    throw new ProjectError('This project doesn’t say which molecule it shows, so it can’t be opened.')
  }
  if (source.kind === 'file' && typeof source.text !== 'string') {
    throw new ProjectError('This project’s molecule file is missing from it, so it can’t be opened.')
  }
  const base = defaultProject({ kind: source.kind as Source['kind'], id: source.id, name: typeof source.name === 'string' ? source.name : source.id })
  if (source.kind === 'file') base.source.text = source.text as string
  const presetIds = [...Object.keys(PRESETS), 'custom']
  const appearance = merge(base.appearance, raw.appearance)
  appearance.colorBy = oneOf(appearance.colorBy, ['molecule', 'chain', 'single', 'element'], base.appearance.colorBy)
  appearance.representation = oneOf(appearance.representation, ['spacefill', 'molecular', 'gaussian', 'cartoon', 'tube', 'pipes', 'ballstick', 'sticks'], base.appearance.representation)
  // Projects from before 0.5.0 have no palette: they keep the earlier colours, as they were drawn.
  const rawLook = isObject(raw.appearance) ? raw.appearance : {}
  appearance.palette = rawLook.palette === undefined ? 'classic' : oneOf(appearance.palette, ['roles', 'classic'], base.appearance.palette)
  appearance.picks = readPicks(rawLook.picks)
  const recipe = merge(base.recipe, raw.recipe)
  recipe.lines = oneOf(recipe.lines, ['drawing', 'illustrate'], base.recipe.lines)
  // Files from before 0.4.0 have no fill: their style's own (Black and white became white), else colour.
  const styleFill = typeof raw.preset === 'string' && Object.hasOwn(PRESETS, raw.preset) ? PRESETS[raw.preset as PresetId].recipe.fill : base.recipe.fill
  recipe.fill = oneOf((isObject(raw.recipe) ? raw.recipe.fill : undefined) as Fill, FILLS, styleFill)
  recipe.drawing.detail = oneOf(recipe.drawing.detail, ['atoms', 'residues', 'chains'], base.recipe.drawing.detail)
  const sheet = merge(base.sheet, raw.sheet)
  sheet.layout = oneOf(sheet.layout, ['single', 'set'], base.sheet.layout)
  sheet.lengthUnit = oneOf(sheet.lengthUnit, ['A', 'nm'], base.sheet.lengthUnit)
  return {
    source: base.source,
    appearance,
    preset: presetIds.includes(raw.preset as string) ? (raw.preset as Project['preset']) : 'custom',
    recipe,
    view: readView(raw.view),
    viewName: ['front', 'side', 'top', 'axo', 'ligand', 'residue', 'free'].includes(raw.viewName as string) ? (raw.viewName as ViewName) : 'free',
    sheet,
    export: exportOptions(base.export, raw.export),
    emphasis: readEmphasis(raw.emphasis),
  }
}

/** Highlights as saved: each needs a chain and a whole residue number; the rest falls back to defaults. */
function readEmphasis(value: unknown): Emphasis {
  const out = structuredClone(DEFAULT_EMPHASIS)
  if (!isObject(value)) return out
  out.mute = value.mute === true
  out.style = oneOf(value.style as Emphasis['style'], ['note', 'balloon', 'label'], out.style)
  if (!Array.isArray(value.highlights)) return out
  for (const h of value.highlights.slice(0, 500)) {
    if (!isObject(h) || typeof h.chain !== 'string' || !Number.isInteger(h.resSeq)) continue
    const item: Highlight = {
      chain: h.chain,
      resSeq: h.resSeq as number,
      insCode: typeof h.insCode === 'string' ? h.insCode.slice(0, 1) : '',
      label: typeof h.label === 'string' ? h.label.slice(0, 80) : '',
      hue: typeof h.hue === 'number' && Number.isFinite(h.hue) ? ((h.hue % 360) + 360) % 360 : 2,
      callout: h.callout !== false,
    }
    if (!out.highlights.some((x) => x.chain === item.chain && x.resSeq === item.resSeq && x.insCode === item.insCode)) out.highlights.push(item)
  }
  return out
}

/** A saved view: a turn (four numbers, made a unit quaternion), a pan (two) and a scale above 0; else none. */
function readView(value: unknown): ViewState | undefined {
  if (!isObject(value)) return undefined
  const { rotation: q, pan, scale, stage } = value
  if (!Array.isArray(q) || q.length !== 4 || !q.every((v) => typeof v === 'number' && Number.isFinite(v))) return undefined
  const length = Math.hypot(...q)
  if (length < 1e-6) return undefined
  const ok = Array.isArray(pan) && pan.length === 2 && pan.every((v) => typeof v === 'number' && Number.isFinite(v))
  return {
    rotation: q.map((v) => v / length) as ViewState['rotation'],
    pan: ok ? (pan as [number, number]) : [0, 0],
    scale: typeof scale === 'number' && scale > 0 && Number.isFinite(scale) ? scale : 10,
    // Files from before 0.7.0 don't say which stage their scale was set on.
    ...(Array.isArray(stage) && stage.length === 2 && stage.every((v) => typeof v === 'number' && v >= 1 && v < 1e5) ? { stage: [stage[0], stage[1]] as [number, number] } : {}),
  }
}

/** Export options, where the line weight is 'view' or a number of mm. */
function exportOptions(defaults: ExportOptions, value: unknown): ExportOptions {
  const out = merge(defaults, value)
  const lw = isObject(value) ? value.lineWeight : undefined
  out.lineWeight = typeof lw === 'number' && lw > 0 && lw < 5 ? lw : 'view'
  out.purpose = oneOf(out.purpose, ['paper', 'abstract', 'asset', 'sheet'], defaults.purpose)
  out.format = oneOf(out.format, ['png', 'tiff', 'svg'], defaults.format)
  out.shape = oneOf(out.shape, ['view', 'fixed', 'molecule'], defaults.shape)
  out.unit = oneOf(out.unit, ['px', 'mm', 'in'], defaults.unit)
  if (!(out.width > 0)) out.width = defaults.width
  if (!(out.height > 0)) out.height = defaults.height
  if (!(out.lettering >= 4 && out.lettering <= 36)) out.lettering = defaults.lettering
  if (!(out.dpi >= 36 && out.dpi <= 2400)) out.dpi = defaults.dpi
  return out
}

function oneOf<T extends string>(value: T, allowed: T[], fallback: T): T {
  return allowed.includes(value) ? value : fallback
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Colours chosen by hand: keys as the app writes them, values as Illustrate's tenths ("5,6,10"). */
function readPicks(value: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!isObject(value)) return out
  for (const [k, v] of Object.entries(value)) if (/^(entity:\d+|chain:.{1,4}|single|ligand|ion)$/.test(k) && typeof v === 'string' && parseTenths(v)) out[k] = v
  return out
}

/**
 * `value` laid over `defaults`: only keys the defaults have, of the same type, are taken. Objects merge key by key;
 * arrays are taken whole when their items have the defaults' type.
 */
export function merge<T>(defaults: T, value: unknown): T {
  if (value === undefined) return structuredClone(defaults)
  if (Array.isArray(defaults)) {
    if (!Array.isArray(value)) return structuredClone(defaults)
    const sample = defaults[0]
    if (sample === undefined) return value.filter((v) => typeof v === 'string' || typeof v === 'number') as T
    // A list the defaults fill (hues) is never taken empty.
    return (value.length && value.every((v) => typeof v === typeof sample) ? value.slice() : structuredClone(defaults)) as T
  }
  if (isObject(defaults)) {
    if (!isObject(value)) return structuredClone(defaults)
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(defaults)) out[k] = merge((defaults as Record<string, unknown>)[k], value[k])
    // Maps keyed by the user (hue overrides, in degrees) keep their own keys, with numbers only.
    if (!Object.keys(defaults).length) for (const [k, v] of Object.entries(value)) if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
    return out as T
  }
  if (typeof defaults === 'number') return (typeof value === 'number' && Number.isFinite(value) ? value : defaults) as T
  return (typeof value === typeof defaults ? value : defaults) as T
}
