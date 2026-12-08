// The project file: everything needed to open a drawing again as it was, as versioned JSON.
// Old files keep opening: every section is merged over today's defaults, so fields added later get their defaults,
// and unknown or wrongly typed fields are dropped rather than breaking the app.
import { DEFAULT_APPEARANCE, type Appearance } from '../molecule/appearance'
import { cloneRecipe, PRESETS, type PresetId, type Recipe } from '../illustrate/recipe'
import type { ViewState } from '../render/renderer'
import type { Unit } from './units'

export const SCHEMA = 'molecule-studio.project'
export const VERSION = 1

export type ViewName = 'front' | 'side' | 'top' | 'axo' | 'ligand' | 'free'

export interface SheetOptions {
  /** One view, or the drawing set: top, front, side and axonometric on one sheet. */
  layout: 'single' | 'set'
  dimensions: boolean
  scaleBar: boolean
  legend: boolean
  titleBlock: boolean
  lengthUnit: 'A' | 'nm'
}

export interface ExportOptions {
  format: 'png' | 'svg'
  unit: Unit
  /** Width in `unit`; the height follows the view's shape. */
  width: number
  dpi: number
  transparent: boolean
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
}

export const DEFAULT_SHEET: SheetOptions = { layout: 'single', dimensions: true, scaleBar: true, legend: true, titleBlock: true, lengthUnit: 'A' }
export const DEFAULT_EXPORT: ExportOptions = { format: 'png', unit: 'mm', width: 180, dpi: 300, transparent: false, lineWeight: 'view' }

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
  }
}

export class ProjectError extends Error {}

export function serializeProject(p: Project, appVersion: string): string {
  return JSON.stringify({ schema: SCHEMA, version: VERSION, app: appVersion, saved: new Date().toISOString(), ...p }, null, 1)
}

export function parseProject(text: string): Project {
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
  const view = merge(base.view, raw.view)
  if (!view.rotation.every(Number.isFinite) || Math.hypot(...view.rotation) < 1e-6) view.rotation = [0, 0, 0, 1]
  if (!(view.scale > 0)) view.scale = 10
  return {
    source: base.source,
    appearance: merge(base.appearance, raw.appearance),
    preset: presetIds.includes(raw.preset as string) ? (raw.preset as Project['preset']) : 'custom',
    recipe: merge(base.recipe, raw.recipe),
    view,
    viewName: ['front', 'side', 'top', 'axo', 'ligand', 'free'].includes(raw.viewName as string) ? (raw.viewName as ViewName) : 'free',
    sheet: merge(base.sheet, raw.sheet),
    export: exportOptions(base.export, raw.export),
  }
}

/** Export options, where the line weight is 'view' or a number of mm. */
function exportOptions(defaults: ExportOptions, value: unknown): ExportOptions {
  const out = merge(defaults, value)
  const lw = isObject(value) ? value.lineWeight : undefined
  out.lineWeight = typeof lw === 'number' && lw > 0 && lw < 5 ? lw : 'view'
  if (!['png', 'svg'].includes(out.format)) out.format = defaults.format
  if (!['px', 'mm', 'in'].includes(out.unit)) out.unit = defaults.unit
  if (!(out.width > 0)) out.width = defaults.width
  if (!(out.dpi >= 36 && out.dpi <= 2400)) out.dpi = defaults.dpi
  return out
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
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
    return (value.every((v) => typeof v === typeof sample) ? value.slice() : structuredClone(defaults)) as T
  }
  if (isObject(defaults)) {
    if (!isObject(value)) return structuredClone(defaults)
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(defaults)) out[k] = merge((defaults as Record<string, unknown>)[k], value[k])
    // Maps keyed by the user (hue overrides) keep their own keys.
    if (!Object.keys(defaults).length) for (const [k, v] of Object.entries(value)) if (typeof v === 'number' || typeof v === 'string') out[k] = v
    return out as T
  }
  if (typeof defaults === 'number') return (typeof value === 'number' && Number.isFinite(value) ? value : defaults) as T
  return (typeof value === typeof defaults ? value : defaults) as T
}
