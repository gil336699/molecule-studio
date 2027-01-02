// Molecule Studio: a drawing sheet in the style of gil336699.github.io, with the molecule in the drawing space, the
// controls down the right as a title block of sections, and a strip of views under the drawing.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { buildDrawList, colourProblems, DEFAULT_APPEARANCE, type Appearance } from './molecule/appearance'
import type { SeeAs } from './molecule/colour'
import { REP_NAMES, type RepGeometry } from './molecule/representation'
import { buildInWorker, stopRepresentation } from './worker/repClient'
import { faceRotation, principalAxes, viewRotation } from './molecule/axes'
import { membraneAxes } from './molecule/membrane'
import { isPdbId, KIND, type Structure } from './molecule/structure'
import { DEFAULT_EMPHASIS, highlightFor, highlightLabel, highlightOfAtoms, residueKey, type Emphasis } from './molecule/highlight'
import { calloutAnchors } from './lib/callouts'
import { whyStill } from './molecule/stir'
import { cloneRecipe, PRESETS, type PresetId, type Recipe } from './illustrate/recipe'
import type { ViewState } from './render/renderer'
import { countSpheres, describeMolecule, describeSphere, extents, legendRows, redrawView, type MoleculeInfo } from './app/model'
import { downloadEntry, SAMPLES, sampleUrl } from './app/samples'
import { parseInWorker } from './worker/client'
import { DEFAULT_EXPORT, DEFAULT_SHEET, parseProject, serializeProject, type ExportOptions, type OpenedProject, type Project, type SheetOptions, type Source, type ViewName } from './lib/project'
import { exportScale, exportSheet, fileType, planExport } from './lib/exportSheet'
import { chooseSize, chooseUse } from './lib/exportPresets'
import { rotationRows } from './lib/marks'
import type { Purpose } from './lib/project'
import { scaleLabel, type TitleInfo } from './lib/sheetLayout'
import { storage } from './lib/storage'
import { Layers } from './lib/layers'
import { Openings, type Opening } from './lib/openings'
import { Viewport, type ViewportHandle } from './components/Viewport'
import { MoleculePanel } from './components/MoleculePanel'
import { HighlightPanel } from './components/HighlightPanel'
import { LookPanel } from './components/LookPanel'
import { SheetPanel } from './components/SheetPanel'
import { ConfirmDialog, HelpDialog, QuickStart } from './components/Dialogs'
import { TooltipLayer } from './components/Tooltip'
import { Logo, ZoneStrips } from './components/Sheet'
import { Button, Section, Seg } from './components/controls'

const VERSION = __APP_VERSION__
const NONE: number[] = []
/** More spheres than this would need hundreds of MB of graphics memory; such assemblies are refused. */
const SPHERE_LIMIT = 3_000_000
const QUICK_START_KEY = 'molecule-studio.quick-start-seen'

interface Doc {
  serial: number
  structure: Structure
  info: MoleculeInfo
  source: Source
}

/** What to do once a new molecule is drawn: fit a named view, or restore a saved view. */
type Pending = { viewName: ViewName; view?: ViewState }

/** A message in the title strip; one about a representation (`rep`, its key) goes once another is chosen. */
type Status = { text: string; tone: 'info' | 'warn'; rep?: string } | null
/** The drawing before residues were kept from the water probe, for one step back; `kept` is what was added. */
type StepBack = { kept: Emphasis; atoms: string; count: number; emphasis: Emphasis; view: ViewState; viewName: ViewName }
type Tab = 'molecule' | 'look' | 'sheet'

const VIEW_NUMBER: Record<ViewName, string> = { front: '1', side: '2', top: '3', axo: '4', ligand: '5', residue: '6', free: '–' }
const VIEW_NAME: Record<ViewName, string> = { front: 'Front', side: 'Right side', top: 'Top', axo: 'Axonometric', ligand: 'Facing the ligand', residue: 'Facing the residue', free: 'Free view' }

export default function App() {
  const sheetEl = useRef<HTMLDivElement>(null)
  const viewport = useRef<ViewportHandle>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const serial = useRef(0)
  const pending = useRef<Pending | null>(null)
  const namedRotation = useRef<[number, number, number, number] | null>(null)
  const openings = useRef(new Openings())
  /** The molecule, the unsaved mark and whether the water probe may come out, as they are now, for work that waited on a download. */
  const now = useRef<{ doc: Doc | null; dirty: boolean; canFeel: boolean }>({ doc: null, dirty: false, canFeel: false })
  const lastList = useRef<{ serial: number; center: [number, number, number]; assembly: string; atoms: string } | null>(null)

  const [doc, setDoc] = useState<Doc | null>(null)
  const [appearance, setAppearance] = useState<Appearance>(() => structuredClone(DEFAULT_APPEARANCE))
  const [preset, setPreset] = useState<PresetId | 'custom'>('drawing')
  const [basePreset, setBasePreset] = useState<PresetId>('drawing')
  const [recipe, setRecipe] = useState<Recipe>(() => cloneRecipe(PRESETS.drawing.recipe))
  const [sheet, setSheet] = useState<SheetOptions>(DEFAULT_SHEET)
  const [exportOptions, setExportOptions] = useState<ExportOptions>(DEFAULT_EXPORT)
  const [emphasis, setEmphasis] = useState<Emphasis>(() => structuredClone(DEFAULT_EMPHASIS))
  /** How the drawing is previewed on screen (not saved, not exported). */
  const [seeAs, setSeeAs] = useState<SeeAs>('drawn')
  const [pickingResidues, setPickingResidues] = useState(false)
  /** The highlight the residue view faces, by its index. */
  const [faced, setFaced] = useState(0)
  /** An experiment is out on the drawing (the water probe, or warming it): the view to come back to. */
  const [probe, setProbe] = useState<{ kind: 'water' | 'breath'; view: ViewState; opener: HTMLElement | null; preview?: Emphasis } | null>(null)
  /** Their code, loaded the first time each is opened. */
  const [Probe, setProbeCode] = useState<typeof import('./components/Probe').default | null>(null)
  const [Breath, setBreathCode] = useState<typeof import('./components/Breath').default | null>(null)
  /** Residues collected with the probe but not highlighted, by sphere, kept for the next time it is out on the same atoms. */
  const [collected, setCollected] = useState<{ atoms: string; spheres: number[] } | null>(null)
  const [stepBack, setStepBack] = useState<StepBack | null>(null)
  const [view, setView] = useState<ViewState>({ rotation: [0, 0, 0, 1], pan: [0, 0], scale: 10 })
  const [viewName, setViewName] = useState<ViewName>('front')
  const [frame, setFrame] = useState({ width: 900, height: 600 })
  const [dirty, setDirty] = useState(false)
  const [status, setStatus] = useState<Status>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [exporting, setExporting] = useState<number | null>(null)
  const [tab, setTab] = useState<Tab>('molecule')
  const [dialog, setDialog] = useState<null | 'help' | 'quick' | { title: string; body: string; confirm: string; run: () => void }>(() => (storage.get(QUICK_START_KEY) ? null : 'quick'))
  /** Asked when a slow opening is ready: it waits for an open dialog to close rather than taking its place. */
  const [question, setQuestion] = useState<{ title: string; body: string; confirm: string; answer: (yes: boolean) => void } | null>(null)
  const [dragging, setDragging] = useState(false)
  /** Back closes what is open over the drawing. */
  const [layers] = useState(() => new Layers(() => window.history))

  /** The user changed the drawing or its settings: unsaved, and not to be replaced by a slow opening without asking. */
  const edited = useCallback(() => {
    openings.current.edited()
    setDirty(true)
  }, [])

  const closeDialog = useCallback(() => {
    if (!dialog) {
      question?.answer(false)
      setQuestion(null)
      return
    }
    if (dialog === 'quick') storage.set(QUICK_START_KEY, '1')
    setDialog(null)
  }, [dialog, question])
  const closeNow = useRef(closeDialog)
  useLayoutEffect(() => {
    closeNow.current = closeDialog
  })
  useEffect(() => {
    const onPop = () => layers.popped()
    window.addEventListener('popstate', onPop)
    layers.start()
    return () => window.removeEventListener('popstate', onPop)
  }, [layers])
  const openLayer = dialog ? 'dialog' : question ? 'question' : null
  const dialogOpen = openLayer !== null
  useEffect(() => {
    if (!openLayer) return
    layers.add(openLayer, () => closeNow.current())
    return () => layers.remove(openLayer)
  }, [openLayer, layers])

  // Routine messages fade; warnings stay until the next action.
  useEffect(() => {
    if (!status || status.tone === 'warn') return
    // Time to read it: 5 s, and longer for a long one.
    const t = window.setTimeout(() => setStatus(null), Math.max(5000, status.text.length * 60))
    return () => clearTimeout(t)
  }, [status])

  const structure = doc?.structure ?? null
  const info = doc?.info ?? null
  const geometryKey = doc
    ? [doc.serial, appearance.showWater, appearance.showHydrogen, appearance.showLigands, appearance.showIons, appearance.showLipids, appearance.cutaway, appearance.hiddenChains.join(','), appearance.assembly, appearance.radiusScale].join('|')
    : ''
  // An experiment shows the residues it names in the colours their highlights would have.
  const drawnEmphasis = probe?.preview ?? emphasis
  const list = useMemo(() => (doc ? buildDrawList(doc.structure, appearance, undefined, drawnEmphasis) : null), [doc, appearance, drawnEmphasis])
  // Cartoons, tubes, bonds and surfaces are built in a worker, since a surface of a large assembly takes seconds.
  // The drawing shows spacefill until the build for this molecule, these atoms and this representation is in.
  const repKind = appearance.representation
  const surfaceColor = appearance.colorBy === 'element' ? 'atom' : 'residue'
  const repKey = doc && repKind !== 'spacefill' ? [geometryKey, repKind, repKind === 'molecular' || repKind === 'gaussian' ? surfaceColor : ''].join('|') : ''
  const [rep, setRep] = useState<{ key: string; geometry: RepGeometry } | null>(null)
  const [repFailed, setRepFailed] = useState('')
  const repJob = useRef('')
  // Only a new way of drawing reports its build, so opening a file keeps its own message. The report waits for the
  // build that finishes, if a change (a chain hidden) restarts it.
  const repKindBuilt = useRef<string>('spacefill')
  const repAsked = useRef(false)
  useEffect(() => {
    if (!repKey || !list || !doc) {
      if (repJob.current) stopRepresentation()
      repJob.current = ''
      if (doc) repKindBuilt.current = repKind
      repAsked.current = false
      return
    }
    if (repJob.current === repKey) return
    if (rep?.key === repKey) {
      // Back to the one already built: nothing to build or report.
      repKindBuilt.current = repKind
      repAsked.current = false
      return
    }
    repJob.current = repKey
    if (repKindBuilt.current !== repKind) repAsked.current = true
    repKindBuilt.current = repKind
    const t0 = performance.now()
    buildInWorker(doc.serial, doc.structure, list, repKind, { surfaceColor }).then(
      (geometry) => {
        if (repJob.current !== repKey) return
        setRep({ key: repKey, geometry })
        const s = (performance.now() - t0) / 1000
        if (!repAsked.current) return
        repAsked.current = false
        const from = geometry.stats.secondary === 'file' ? ' Helices and strands as the file records them.' : geometry.stats.secondary === 'bonds' ? ' The file records no helices or strands, so they are worked out from the hydrogen bonds.' : ''
        setStatus({ text: `Drawn as ${REP_NAMES[repKind].toLowerCase()}: ${geometry.stats.triangles.toLocaleString()} triangles in ${s < 1 ? `${Math.round(s * 1000)} ms` : `${s.toFixed(1)} s`}.${from}`, tone: 'info', rep: repKey })
      },
      (e: unknown) => {
        if (repJob.current !== repKey) return
        repJob.current = ''
        setRepFailed(repKey)
        setStatus({ text: `Couldn’t draw it as ${REP_NAMES[repKind].toLowerCase()}. ${e instanceof Error ? e.message : String(e)} It is drawn as spacefill.`, tone: 'warn', rep: repKey })
      },
    )
  }, [repKey, list, doc, repKind, surfaceColor, rep])
  const repBuilding = !!repKey && rep?.key !== repKey && repFailed !== repKey
  const shownRep = rep && repKey && rep.key === repKey ? rep.geometry : null
  // The water probe lies on the atoms, so they are what is drawn while it is out.
  const viewList = useMemo(() => (list && shownRep && !probe ? { ...list, rep: shownRep } : list), [list, shownRep, probe])
  const viewKey = shownRep && !probe ? repKey : geometryKey
  const shownStatus = status?.rep !== undefined && status.rep !== repKey ? null : status
  // A membrane protein is drawn the way biologists do: the membrane level, its outer side up. An assembly's copies
  // are turned by its operators, so they keep the molecule's own axes.
  const membrane = structure?.membrane && !appearance.assembly ? structure.membrane : null
  const axes = useMemo(
    () => {
      if (!list || !list.count || !structure) return null
      if (!membrane) return principalAxes(list.position, list.count)
      // The protein (or nucleic acid) sets which way is across, not the patch of bilayer round it.
      const polymer = (i: number) => structure.kind[list.atom[i]] <= KIND.nucleic
      return membraneAxes(membrane, list.position, list.count, polymer)
    },
    [list, membrane, structure],
  )
  const legend = useMemo(() => {
    if (!doc || !list) return []
    // A drawing set draws no callouts, so its legend names every highlighted residue.
    const e = sheet.layout === 'set' ? { ...emphasis, highlights: emphasis.highlights.map((h) => ({ ...h, callout: false })) } : emphasis
    return legendRows(doc.structure, doc.info, appearance, e, recipe.fill, list.colours)
  }, [doc, list, appearance, emphasis, sheet.layout, recipe.fill])
  // Exports say so when parts that touch are too close in colour (a white fill shows no colours but the highlights').
  const colourWarning = useMemo(() => {
    if (!list || recipe.fill === 'white') return ''
    const n = colourProblems(list.colours).clashes.length
    return n ? `${n} touching pair${n > 1 ? 's are' : ' is'} too close in colour: see Colours in the Molecule tab.` : ''
  }, [list, recipe.fill])
  /** The callouts for a view turned by `rotation`: where each points, and how they are drawn. */
  const calloutsFor = useCallback(
    (rotation: readonly [number, number, number, number]) => (structure && viewList ? { anchors: calloutAnchors(structure, viewList, rotation, emphasis.highlights), style: emphasis.style } : undefined),
    [structure, viewList, emphasis],
  )
  const size3 = useMemo(() => (list && axes ? extents(list, axes) : null), [list, axes])
  const copies = useMemo(() => {
    const asm = structure?.assemblies.find((x) => x.id === appearance.assembly)
    return asm ? Math.max(...asm.groups.map((g) => g.operators.length)) : 1
  }, [structure, appearance.assembly])
  const hasLigand = useMemo(() => {
    if (!list || !structure) return false
    for (let i = 0; i < list.count; i++) if (structure.kind[list.atom[i]] === KIND.ligand) return true
    return false
  }, [list, structure])

  /** The turn that brings highlight `k`'s residue to face the viewer, keeping the molecule level. */
  const residueRotation = useCallback(
    (k: number): [number, number, number, number] | null => {
      const h = emphasis.highlights[k]
      if (!h || !axes || !list || !structure) return null
      const of = highlightOfAtoms(structure, [h])
      let x = 0
      let y = 0
      let z = 0
      let n = 0
      for (let i = 0; i < list.count; i++) {
        if (of[list.atom[i]] < 0) continue
        x += list.position[i * 3]
        y += list.position[i * 3 + 1]
        z += list.position[i * 3 + 2]
        n++
      }
      return n ? faceRotation([x / n, y / n, z / n], axes) : null
    },
    [axes, list, structure, emphasis.highlights],
  )

  const rotationFor = useCallback(
    (name: ViewName): [number, number, number, number] | null => {
      if (!axes || !list || !structure) return null
      if (name === 'free') return null
      // The highlighted residue faced last (the first one, for a project opened in this view).
      if (name === 'residue') return residueRotation(emphasis.highlights[faced] ? faced : 0)
      if (name !== 'ligand') return viewRotation(axes, name)
      let x = 0
      let y = 0
      let z = 0
      let n = 0
      for (let i = 0; i < list.count; i++) {
        if (structure.kind[list.atom[i]] !== KIND.ligand) continue
        x += list.position[i * 3]
        y += list.position[i * 3 + 1]
        z += list.position[i * 3 + 2]
        n++
      }
      return n ? faceRotation([x / n, y / n, z / n], axes) : null
    },
    [axes, list, structure, emphasis.highlights, faced, residueRotation],
  )

  const showView = useCallback(
    (name: ViewName) => {
      const rotation = rotationFor(name)
      if (!rotation || !viewport.current) return
      namedRotation.current = rotation
      const v = viewport.current.fitTo(rotation)
      setView(v)
      setViewName(name)
      setSheet((s) => (s.layout === 'set' ? { ...s, layout: 'single' } : s))
      setDirty(true)
    },
    [rotationFor],
  )

  const faceHighlight = useCallback(
    (k: number) => {
      const rotation = residueRotation(k)
      if (!rotation || !viewport.current) return
      setFaced(k)
      namedRotation.current = rotation
      setView(viewport.current.fitTo(rotation))
      setViewName('residue')
      setSheet((s) => (s.layout === 'set' ? { ...s, layout: 'single' } : s))
      setDirty(true)
    },
    [residueRotation],
  )

  // Once a new molecule is drawn: its first view. When the same molecule changes what is drawn, keep it in place:
  // the spheres are centred on what is drawn, so the centre moves, and the view moves with it.
  useEffect(() => {
    if (!list || !doc || !viewport.current) return
    const prev = lastList.current
    const next = { serial: doc.serial, center: list.center, assembly: appearance.assembly, atoms: geometryKey }
    lastList.current = next
    const p = pending.current
    if (p) {
      pending.current = null
      if (p.view) {
        viewport.current.setView(p.view)
        setView(viewport.current.getView())
        setViewName(p.viewName)
        namedRotation.current = p.viewName === 'free' ? null : p.view.rotation
      } else {
        const rotation = rotationFor(p.viewName) ?? rotationFor('front')
        if (rotation) {
          namedRotation.current = rotation
          setView(viewport.current.fitTo(rotation))
          setViewName(rotationFor(p.viewName) ? p.viewName : 'front')
        }
      }
      return
    }
    const how = redrawView(prev, next)
    if (how === 'fit') {
      setView(viewport.current.fitTo(viewport.current.getView().rotation))
      return
    }
    if (prev && how === 'follow') {
      const d = [list.center[0] - prev.center[0], list.center[1] - prev.center[1], list.center[2] - prev.center[2]]
      if (Math.hypot(d[0], d[1], d[2]) > 1e-6) {
        const v = viewport.current.getView()
        const [r0, r1] = rotationRows(v.rotation)
        v.pan = [v.pan[0] - (r0[0] * d[0] + r0[1] * d[1] + r0[2] * d[2]), v.pan[1] - (r1[0] * d[0] + r1[1] * d[1] + r1[2] * d[2])]
        viewport.current.setView(v)
        setView(v)
      }
      // More shown (lipids, water): a frame that was on the stage stays on it.
      const again = prev.atoms !== next.atoms ? viewport.current.keepFramed() : null
      if (again) setView(again)
    }
  }, [list, doc, rotationFor, appearance.assembly, geometryKey])

  const probing = useRef(false)
  useLayoutEffect(() => {
    now.current = { doc, dirty, canFeel: !dialogOpen && sheet.layout === 'single' && !!list?.count }
    probing.current = probe !== null
  })
  const onViewChange = useCallback((v: ViewState, byStage = false) => {
    // Looking about with the water probe is not a change of the drawing.
    if (probing.current) return
    setView(v)
    // The window changed its size: the picture, and what is saved, stays the same.
    if (byStage) return
    setDirty(true)
    const named = namedRotation.current
    if (named && named.some((x, i) => Math.abs(x - v.rotation[i]) > 1e-6)) {
      namedRotation.current = null
      setViewName('free')
    }
  }, [])

  // Keep the stage's size for the export's shape.
  useEffect(() => {
    const t = window.setInterval(() => {
      const f = viewport.current?.frame()
      if (f && (f.width !== frame.width || f.height !== frame.height)) setFrame(f)
    }, 400)
    return () => clearInterval(t)
  }, [frame])

  /** A message about an opening, unless another was asked for since. */
  const report = useCallback((o: Opening, status: Status) => {
    if (openings.current.isLatest(o)) setStatus(status)
  }, [])

  /** Starts an opening. One still loading, or asking to be shown, gives way to it. */
  const begin = useCallback(() => {
    const o = openings.current.begin()
    setQuestion(null)
    return o
  }, [])

  /** Asks in the app's own dialog; true for yes. */
  const ask = useCallback((title: string, body: string, confirm: string) => new Promise<boolean>((answer) => setQuestion({ title, body, confirm, answer })), [])

  /** Reads a molecule file in the worker and shows it; says whether it opened. `o` is the opening it belongs to. */
  const openMolecule = useCallback(async (o: Opening, bytes: ArrayBuffer, name: string, source: Source, then: Pending, keep?: Partial<Project>): Promise<boolean> => {
    if (!openings.current.isLatest(o)) return false
    setBusy('file read')
    setStatus({ text: `Reading ${name}…`, tone: 'info' })
    try {
      const { structure: s, text } = await parseInWorker(bytes, name.replace(/\.gz$/i, ''))
      if (!openings.current.isLatest(o)) return false
      if (openings.current.hasNewWork(o) && now.current.doc && now.current.dirty) {
        setBusy(null)
        setStatus(null)
        const yes = await ask('Replace your drawing?', `${s.id || name} is ready to open. You changed the drawing while it loaded, and those changes aren’t saved.`, 'Discard and open')
        if (!openings.current.isLatest(o)) return false
        if (!yes) {
          setStatus({ text: `Kept your drawing. ${s.id || name} wasn’t opened.`, tone: 'info' })
          return false
        }
      }
      const mol = describeMolecule(s)
      setProbe(null)
      setStepBack(null)
      serial.current += 1
      pending.current = then
      const src: Source = source.kind === 'file' ? { ...source, text } : source
      setDoc({ serial: serial.current, structure: s, info: mol, source: src })
      const sample = SAMPLES.find((x) => source.kind === 'sample' && x.id === source.id)
      setAppearance((a) =>
        keep?.appearance ?? {
          ...a,
          hiddenChains: [],
          hueOverrides: {},
          picks: {},
          assembly: sample?.assembly && s.assemblies.some((x) => x.id === sample.assembly) ? sample.assembly : '',
          // A simulation's salt is part of its water: it starts hidden with it.
          showIons: !s.solventIons,
        },
      )
      // A project's way of drawing comes with it: its build doesn't report over "Opened the project".
      if (keep?.appearance) {
        repKindBuilt.current = keep.appearance.representation
        repAsked.current = false
      }
      if (keep?.recipe) {
        setRecipe(keep.recipe)
        setPreset(keep.preset ?? 'custom')
        if (keep.preset && keep.preset !== 'custom') setBasePreset(keep.preset)
      }
      if (keep?.sheet) setSheet(keep.sheet)
      if (keep?.export) setExportOptions(keep.export)
      // Highlights name residues of one molecule: a new molecule starts without them.
      setEmphasis(keep?.emphasis ?? structuredClone(DEFAULT_EMPHASIS))
      setFaced(0)
      setPickingResidues(false)
      setDirty(false)
      const solvent = s.solventIons && !keep?.appearance ? [`The ${s.solventIons.toLocaleString('en-US')} ions in the simulation’s water are hidden with it.`] : []
      const extra = [...s.warnings, ...s.notes, ...solvent].map((m) => ` ${m}`).join('')
      setStatus({
        text: `Opened ${s.id || name}: ${s.atomCount.toLocaleString()} atom${s.atomCount === 1 ? '' : 's'} in ${mol.chains.length} chain${mol.chains.length === 1 ? '' : 's'}.${extra}`,
        tone: s.warnings.length ? 'warn' : 'info',
      })
      return true
    } catch (e) {
      report(o, { text: `Couldn’t open ${name}. ${e instanceof Error ? e.message : String(e)} The drawing you had is still here.`, tone: 'warn' })
      return false
    } finally {
      if (openings.current.isLatest(o)) setBusy(null)
    }
  }, [ask, report])

  /** Runs `go` now, or after asking, when there are unsaved changes. */
  const guard = useCallback(
    (what: string, go: () => void) => {
      if (!dirty || !doc) return go()
      setDialog({ title: 'Discard your changes?', body: `${what} replaces the drawing of ${doc.structure.id || doc.info.title}, and its changes aren’t saved.`, confirm: 'Discard and open', run: go })
    },
    [dirty, doc],
  )

  const openSample = useCallback(
    (id: string) => {
      const sample = SAMPLES.find((s) => s.id === id)
      if (!sample) return
      guard(`Opening ${sample.id}`, async () => {
        const o = begin()
        try {
          const res = await fetch(sampleUrl(sample))
          if (!res.ok) throw new Error(`The sample file didn’t load (${res.status}).`)
          await openMolecule(o, await res.arrayBuffer(), sample.file, { kind: 'sample', id: sample.id, name: sample.name }, { viewName: 'front' })
        } catch (e) {
          report(o, { text: e instanceof Error ? e.message : String(e), tone: 'warn' })
        }
      })
    },
    [guard, begin, openMolecule, report],
  )

  const fetchEntry = useCallback((id: string) => downloadEntry(id), [])

  const fetchId = useCallback(
    (id: string) => {
      guard(`Fetching ${id}`, async () => {
        const o = begin()
        setBusy('download')
        setStatus({ text: `Downloading ${id} from the RCSB PDB…`, tone: 'info' })
        try {
          const bytes = await fetchEntry(id)
          await openMolecule(o, bytes, `${id}.cif`, { kind: 'rcsb', id, name: id }, { viewName: 'front' })
        } catch (e) {
          report(o, { text: e instanceof Error ? e.message : String(e), tone: 'warn' })
        } finally {
          if (openings.current.isLatest(o)) setBusy(null)
        }
      })
    },
    [guard, begin, fetchEntry, openMolecule, report],
  )

  const openProject = useCallback(
    async (o: Opening, text: string, name: string) => {
      let p: OpenedProject
      try {
        p = parseProject(text)
      } catch (e) {
        report(o, { text: `Couldn’t open ${name}. ${e instanceof Error ? e.message : String(e)}`, tone: 'warn' })
        return
      }
      let bytes: ArrayBuffer
      let fileName = p.source.name
      try {
        if (p.source.kind === 'file') bytes = new TextEncoder().encode(p.source.text).buffer as ArrayBuffer
        else if (p.source.kind === 'sample') {
          const sample = SAMPLES.find((s) => s.id === p.source.id)
          if (!sample) throw new Error(`This version of the app has no sample ${p.source.id}.`)
          const res = await fetch(sampleUrl(sample))
          if (!res.ok) throw new Error(`The sample file didn’t load (${res.status}).`)
          bytes = await res.arrayBuffer()
          fileName = sample.file
        } else {
          report(o, { text: `Downloading ${p.source.id} from the RCSB PDB…`, tone: 'info' })
          bytes = await fetchEntry(p.source.id)
          fileName = `${p.source.id}.cif`
        }
      } catch (e) {
        report(o, { text: `Couldn’t open ${name}. ${e instanceof Error ? e.message : String(e)}`, tone: 'warn' })
        return
      }
      // A project whose molecule fails to open keeps the reason on screen, and the drawing that was there.
      if (await openMolecule(o, bytes, fileName, p.source, { viewName: p.viewName, view: p.view }, p)) setStatus({ text: `Opened the project ${name}.`, tone: 'info' })
    },
    [fetchEntry, openMolecule, report],
  )

  const openFile = useCallback(
    (file: File) => {
      const isProject = /\.json$/i.test(file.name)
      guard(`Opening ${file.name}`, async () => {
        const o = begin()
        if (isProject) return openProject(o, await file.text(), file.name)
        await openMolecule(o, await file.arrayBuffer(), file.name, { kind: 'file', id: file.name.replace(/\.(pdb|ent|cif|mmcif)(\.gz)?$/i, ''), name: file.name }, { viewName: 'front' })
      })
    },
    [guard, begin, openMolecule, openProject],
  )

  // The first molecule: the PDB-101 HDAC8 picture's.
  useEffect(() => {
    const first = SAMPLES[0]
    const o = openings.current.begin()
    void (async () => {
      try {
        const res = await fetch(sampleUrl(first))
        if (!res.ok) throw new Error(`The sample file didn’t load (${res.status}).`)
        await openMolecule(o, await res.arrayBuffer(), first.file, { kind: 'sample', id: first.id, name: first.name }, { viewName: 'front' })
      } catch (e) {
        report(o, { text: e instanceof Error ? e.message : String(e), tone: 'warn' })
      }
    })()
  }, [openMolecule, report])

  // The latest appearance, so a change can be checked before it is made.
  const appearanceNow = useRef(appearance)
  useLayoutEffect(() => {
    appearanceNow.current = appearance
  }, [appearance])
  const updateAppearance = useCallback(
    (change: (a: Appearance) => Appearance) => {
      const next = change(appearanceNow.current)
      if (doc) {
        const n = countSpheres(doc.structure, doc.info, next)
        if (n > SPHERE_LIMIT) {
          setStatus({ text: `That would draw ${n.toLocaleString()} atoms, more than the ${SPHERE_LIMIT.toLocaleString()} this app can hold. Hide some chains or the water first.`, tone: 'warn' })
          return
        }
      }
      appearanceNow.current = next
      setAppearance(next)
      edited()
    },
    [doc, edited],
  )
  const updateRecipe = useCallback((change: (r: Recipe) => Recipe) => {
    setRecipe((r) => change(r))
    setPreset('custom')
    edited()
  }, [edited])
  const choosePreset = useCallback((id: PresetId) => {
    setRecipe(cloneRecipe(PRESETS[id].recipe))
    setPreset(id)
    setBasePreset(id)
    edited()
  }, [edited])
  const updateSheet = useCallback((change: (s: SheetOptions) => SheetOptions) => {
    setSheet((s) => change(s))
    edited()
  }, [edited])
  const updateExport = useCallback((change: (o: ExportOptions) => ExportOptions) => {
    setExportOptions((o) => change(o))
    edited()
  }, [edited])
  /** A use sets the export's size and file, and the marks, together. */
  const chooseExportUse = useCallback(
    (use: Purpose) => {
      const next = chooseUse(use, exportOptions, sheet)
      setExportOptions(next.options)
      setSheet(next.sheet)
      edited()
    },
    [exportOptions, sheet, edited],
  )
  const chooseExportSize = useCallback((id: string) => updateExport((o) => chooseSize(id, o)), [updateExport])

  /** The export as the stage frames it: its size, crop and marks. */
  const plan = useMemo(
    () => (viewList ? planExport({ list: viewList, recipe, view, stage: frame, sheet, options: exportOptions, legend, callouts: calloutsFor(view.rotation) }) : null),
    [viewList, recipe, view, frame, sheet, exportOptions, legend, calloutsFor],
  )
  const exportPxPerA = plan && viewList && axes ? exportScale(plan, view, sheet, viewList, axes) : 0
  const scaleText = scaleLabel(exportPxPerA, exportOptions)
  const title = info?.title ?? 'No molecule open'
  const facedLabel = structure && emphasis.highlights[faced] ? highlightLabel(structure, emphasis.highlights[faced]) : ''
  const viewTitle = sheet.layout === 'set' ? 'Drawing set' : viewName === 'residue' && facedLabel ? `Facing ${facedLabel}` : VIEW_NAME[viewName]
  const titleInfo = useMemo<TitleInfo>(() => ({ molecule: info?.title ?? '', id: structure?.id ?? '', view: viewTitle }), [info, structure, viewTitle])
  const problem = plan?.problem ?? (repBuilding ? `Wait a moment: the ${REP_NAMES[repKind].toLowerCase()} is still being built.` : null)

  /** Asks where to save first (while the click still counts as the user's), then makes the file. */
  const save = useCallback(async (make: () => Promise<{ blob: Blob; filename: string }>, suggested: string, mime: string, ext: string) => {
    const picker = (window as unknown as { showSaveFilePicker?: (o: object) => Promise<FileSystemFileHandle> }).showSaveFilePicker
    let handle: FileSystemFileHandle | null = null
    if (picker) {
      try {
        handle = await picker({ suggestedName: suggested, types: [{ description: ext.toUpperCase(), accept: { [mime]: [`.${ext}`] } }] })
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return null
        handle = null
      }
    }
    const { blob, filename } = await make()
    if (handle) {
      const w = await handle.createWritable()
      await w.write(blob)
      await w.close()
      return handle.name
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = filename
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    return filename
  }, [])

  const baseName = `${structure?.id || 'molecule'} ${sheet.layout === 'set' ? 'drawing set' : VIEW_NAME[viewName].toLowerCase()}`

  const doExport = useCallback(async () => {
    const r = viewport.current?.renderer()
    if (!r || !viewList || !axes || !doc || problem || exporting !== null) return
    setStatus(null)
    const o = exportOptions
    const { mime, ext } = fileType(o)
    let made: { width: number; height: number } | null = null
    try {
      setExporting(0)
      const savedAs = await save(
        async () => {
          // The view and stage as they are now, not as last reported: the export is what the stage shows.
          const stage = viewport.current!.frame()
          const live = viewport.current!.getView()
          const out = await exportSheet({
            renderer: r,
            list: viewList,
            axes,
            recipe,
            view: live,
            callouts: calloutsFor(live.rotation),
            stage,
            sheet,
            options: o,
            legend,
            title: titleInfo,
            name: baseName,
            onProgress: (share) => setExporting(share),
          })
          made = out.plan
          return out
        },
        `${baseName}.${ext}`,
        mime,
        ext,
      )
      const m = made as { width: number; height: number } | null
      if (savedAs && m) setStatus({ text: `Exported ${savedAs}: ${m.width.toLocaleString()} × ${m.height.toLocaleString()} px at ${o.dpi} dpi.`, tone: 'info' })
    } catch (e) {
      setStatus({ text: `The export didn’t finish. ${e instanceof Error ? e.message : String(e)}`, tone: 'warn' })
    } finally {
      setExporting(null)
      viewport.current?.redraw()
    }
  }, [viewList, axes, doc, problem, exporting, exportOptions, save, recipe, sheet, legend, titleInfo, baseName, calloutsFor])

  const saveProject = useCallback(async () => {
    if (!doc || !viewport.current) return
    const p: Project = { source: doc.source, appearance, preset, recipe, view: viewport.current.getView(), viewName, sheet, export: exportOptions, emphasis }
    const text = serializeProject(p, VERSION)
    try {
      const name = await save(async () => ({ blob: new Blob([text], { type: 'application/json' }), filename: `${doc.structure.id || 'molecule'}.molecule.json` }), `${doc.structure.id || 'molecule'}.molecule.json`, 'application/json', 'json')
      if (name) {
        setDirty(false)
        setStatus({ text: `Saved the project as ${name}.`, tone: 'info' })
      }
    } catch (e) {
      setStatus({ text: `The project wasn’t saved. ${e instanceof Error ? e.message : String(e)}`, tone: 'warn' })
    }
  }, [doc, appearance, preset, recipe, viewName, sheet, exportOptions, emphasis, save])

  const collectedNow = useRef<number[]>([])
  const onCollect = useCallback((spheres: number[]) => {
    collectedNow.current = spheres
  }, [])
  const startProbe = useCallback(async (kind: 'water' | 'breath') => {
    const asked = doc
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    try {
      if (kind === 'water') {
        const code = (await import('./components/Probe')).default
        setProbeCode(() => code)
      } else {
        const code = (await import('./components/Breath')).default
        setBreathCode(() => code)
      }
    } catch {
      // A newer version went live since this page was opened, or the connection is gone.
      setStatus({ text: 'The experiment couldn’t be loaded. Save your project, then reload the page to try again.', tone: 'warn' })
      return
    }
    // The app stayed usable while the code loaded: another molecule, a dialog or the drawing set may be there now.
    if (!viewport.current || asked !== now.current.doc || !now.current.canFeel) return
    setPickingResidues(false)
    setStatus(null)
    setProbe({ kind, view: viewport.current.getView(), opener })
  }, [doc])

  // After Keep, fitted once the drawing is itself again (a cartoon, say) and has its new callouts, so both are in the frame.
  const refit = useRef(false)
  useEffect(() => {
    if (probe || !refit.current) return
    refit.current = false
    const t = window.setTimeout(() => {
      const v = viewport.current
      if (v) setView(v.fitTo(v.getView().rotation))
    })
    return () => clearTimeout(t)
  }, [probe])

  /** The highlights with these residues added, given by a sphere of each. `named`: their chain too, where there are several. */
  const withResidues = useCallback(
    (spheres: number[], named: boolean) => {
      let next = emphasis
      if (!structure || !list || !info) return next
      const several = named && info.chains.filter((c) => c.polymer > 0).length > 1
      for (const sphere of spheres) {
        const h = highlightFor(structure, list.atom[sphere], next.highlights, [list.colours.chain[structure.chain[list.atom[sphere]]], list.colours.ligand])
        if (several && h.chain.trim()) h.label = `${highlightLabel(structure, h)} ${h.chain.trim()}`
        if (!next.highlights.some((x) => residueKey(x.chain, x.resSeq, x.insCode) === residueKey(h.chain, h.resSeq, h.insCode))) next = { ...next, highlights: [...next.highlights, h] }
      }
      return next
    },
    [emphasis, structure, list, info],
  )
  const onShow = useCallback((spheres: number[]) => setProbe((p) => (p && !p.preview ? { ...p, preview: withResidues(spheres, true) } : p)), [withResidues])

  /** Ends an experiment: back to the drawing as it was, or with the residues it touched as highlights. */
  const endProbe = useCallback(
    (keep: number[]) => {
      const v = viewport.current
      if (!probe || !v || !structure || !list) return
      setProbe(null)
      const water = probe.kind === 'water'
      const unused = keep.length || !water ? [] : collectedNow.current
      if (water) setCollected(unused.length ? { atoms: geometryKey, spheres: unused } : null)
      // Focus goes back to the button it was opened with. The page stays at the drawing: on a phone the button is far below.
      const opener = probe.opener
      window.setTimeout(() => opener?.focus({ preventScroll: true }))
      const next = withResidues(keep, !water)
      const count = next.highlights.length - emphasis.highlights.length
      if (!count) {
        v.setView(probe.view)
        setView(v.getView())
        if (keep.length) setStatus({ text: 'Those residues are highlighted already.', tone: 'info' })
        if (unused.length) setStatus({ text: `Left without highlighting. The ${unused.length === 1 ? 'residue' : `${unused.length} residues`} you collected will be there if you feel it again.`, tone: 'info' })
        return
      }
      setStepBack({ kept: next, atoms: geometryKey, count, emphasis, view: probe.view, viewName })
      setEmphasis(next)
      edited()
      // The side it was felt from, whole again.
      const rotation = v.getView().rotation
      refit.current = true
      if (rotation.some((x, i) => Math.abs(x - probe.view.rotation[i]) > 1e-6)) {
        namedRotation.current = null
        setViewName('free')
      }
      setStatus({ text: `Highlighted ${count === 1 ? 'the residue' : `the ${count} residues`} ${water ? 'you collected' : 'blurred most'}. ${window.matchMedia('(pointer: coarse)').matches ? 'Take back, under Experiment, undoes it.' : `⌘Z takes ${count === 1 ? 'it' : 'them'} back.`}`, tone: 'info' })
    },
    [probe, structure, list, emphasis, viewName, edited, geometryKey, withResidues],
  )
  const canStepBack = stepBack !== null && stepBack.kept === emphasis && stepBack.atoms === geometryKey && !probe
  const takeBack = useCallback(() => {
    if (!stepBack || !canStepBack || !viewport.current) return
    setEmphasis(stepBack.emphasis)
    viewport.current.setView(stepBack.view)
    setView(viewport.current.getView())
    setViewName(stepBack.viewName)
    namedRotation.current = stepBack.viewName === 'free' ? null : stepBack.view.rotation
    setStepBack(null)
    edited()
    setStatus({ text: 'Took the highlights back.', tone: 'info' })
  }, [stepBack, canStepBack, edited])
  const endNow = useRef(endProbe)
  useLayoutEffect(() => {
    endNow.current = endProbe
  })
  const probeOut = probe !== null
  useEffect(() => {
    if (!probeOut) return
    layers.add('probe', () => endNow.current([]))
    return () => layers.remove('probe')
  }, [probeOut, layers])

  // Shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen) return
      if (probeOut) {
        // Its own keys only; the browser's save and open dialogs stay shut, as they do in the app.
        if ((e.metaKey || e.ctrlKey) && /^[ose]$/i.test(e.key)) e.preventDefault()
        return
      }
      const t = e.target as HTMLElement
      // Keys go to fields that take them (text, numbers, sliders, lists); a ticked box keeps the shortcuts.
      const typing = t.closest('input:not([type=checkbox]):not([type=radio]), select, textarea') !== null
      const mod = e.metaKey || e.ctrlKey
      if (mod && !e.altKey) {
        const k = e.key.toLowerCase()
        if (k === 'o') {
          e.preventDefault()
          fileInput.current?.click()
        } else if (k === 's') {
          e.preventDefault()
          void saveProject()
        } else if (k === 'e') {
          e.preventDefault()
          void doExport()
        } else if (k === 'z' && !e.shiftKey && !typing && canStepBack) {
          e.preventDefault()
          takeBack()
        }
        return
      }
      if (e.key === 'Escape' && pickingResidues) {
        setPickingResidues(false)
        return
      }
      if (typing || e.altKey) return
      const v = viewport.current
      const step = (10 * Math.PI) / 180
      switch (e.key) {
        case '?':
          setDialog('help')
          break
        case '1':
          showView('front')
          break
        case '2':
          showView('side')
          break
        case '3':
          showView('top')
          break
        case '4':
          showView('axo')
          break
        case '5':
          if (hasLigand) showView('ligand')
          break
        case 's':
        case 'S':
          updateSheet((s) => ({ ...s, layout: s.layout === 'set' ? 'single' : 'set' }))
          break
        case 'f':
        case 'F':
          if (v && sheet.layout === 'single') setView(v.fitTo(v.getView().rotation))
          break
        case 'd':
        case 'D':
          updateSheet((s) => ({ ...s, dimensions: !s.dimensions }))
          break
        case 'b':
        case 'B':
          updateSheet((s) => ({ ...s, scaleBar: !s.scaleBar }))
          break
        case 'l':
        case 'L':
          updateSheet((s) => ({ ...s, legend: !s.legend }))
          break
        case 't':
        case 'T':
          updateSheet((s) => ({ ...s, titleBlock: !s.titleBlock }))
          break
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown': {
          if (!v || sheet.layout === 'set') return
          if (t.closest('[role="tablist"]')) return
          e.preventDefault()
          const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
          const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
          if (e.shiftKey) v.nudge('move', dx * 24, dy * 24)
          else v.nudge('turn', dx * step, dy * step)
          break
        }
        case '+':
        case '=':
          if (v && sheet.layout === 'single') v.nudge('zoom', Math.log(1.2), 0)
          break
        case '-':
        case '_':
          if (v && sheet.layout === 'single') v.nudge('zoom', -Math.log(1.2), 0)
          break
        default:
          return
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialogOpen, saveProject, doExport, showView, hasLigand, updateSheet, sheet.layout, pickingResidues, probeOut, canStepBack, takeBack])

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return
    const onLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [dirty])

  const updateEmphasis = useCallback((change: (e: Emphasis) => Emphasis) => {
    setEmphasis((e) => change(e))
    edited()
  }, [edited])

  /** A click on the drawing while picking: highlights the residue under it, or drops it if it was. */
  const pickResidue = useCallback(
    (sphere: number) => {
      if (!structure || !list || sphere < 0 || sphere >= list.count) return
      const i = list.atom[sphere]
      const ins = structure.insCode[i] ? String.fromCharCode(structure.insCode[i]) : ''
      const key = residueKey(structure.chains[structure.chain[i]].id, structure.resSeq[i], ins)
      updateEmphasis((e) => {
        const at = e.highlights.findIndex((h) => residueKey(h.chain, h.resSeq, h.insCode) === key)
        return { ...e, highlights: at >= 0 ? e.highlights.filter((_, k) => k !== at) : [...e.highlights, highlightFor(structure, i, e.highlights, [list.colours.chain[structure.chain[i]], list.colours.ligand])] }
      })
    },
    [structure, list, updateEmphasis],
  )

  const describe = useCallback((sphere: number) => (doc && list ? describeSphere(doc.structure, doc.info, list, sphere, copies) : null), [doc, list, copies])
  const onEngineError = useCallback((message: string) => setStatus({ text: message, tone: 'warn' }), [])

  const viewOptions = (['front', 'side', 'top', 'axo', 'ligand'] as const).map((name) => ({
    value: name,
    label: name === 'axo' ? 'Axo' : name === 'ligand' ? 'Ligand' : VIEW_NAME[name].replace('Right side', 'Side'),
    tip:
      name === 'front'
        ? 'Look along the molecule’s thinnest axis, its longest across: its widest face.'
        : name === 'side'
          ? 'The front view turned 90° about the vertical: seen from the right.'
          : name === 'top'
            ? 'The front view turned 90° about the horizontal: seen from above.'
            : name === 'axo'
              ? 'An isometric corner view, showing front, side and top at once.'
              : 'Turn the molecule so its ligands face you, as in pictures of a drug in its binding site.',
    keyHint: VIEW_NUMBER[name],
    disabled: name === 'ligand' && !hasLigand,
    disabledTip: 'No ligand is shown, so there is nothing to face.',
  }))

  return (
    <div
      className="sheet"
      ref={sheetEl}
      data-busy={busy ?? (exporting !== null ? 'export' : undefined)}
      data-dragging={dragging || undefined}
      onDragOver={(e) => {
        if ([...e.dataTransfer.types].includes('Files')) {
          e.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const f = e.dataTransfer.files[0]
        if (f) openFile(f)
      }}
    >
      <TooltipLayer />
      <ZoneStrips sheet={sheetEl} />
      <div className="frame">
        <header className="tb-head" inert={probeOut}>
          <div className="brand">
            <Logo />
            <div>
              <b>Molecule Studio</b>
              <span className="tagline">Molecules as technical drawings</span>
            </div>
          </div>
          <div className="sheet-id">
            <span className="label">Sheet</span>
            <span className="num">
              {structure?.id || '–'}
              {dirty && <span className="dirty" role="img" aria-label="Unsaved changes" data-tip="Unsaved changes. Save the project to keep them (⌘S)." />}
            </span>
            <span className="title" data-tip={title}>
              {title}
            </span>
          </div>
          <div className="actions">
            <span className={`status${shownStatus?.tone === 'warn' ? ' warn' : ''}`} role="status" aria-live="polite" data-tip={shownStatus && shownStatus.text.length > 90 ? shownStatus.text : undefined}>
              {shownStatus?.text}
            </span>
            <Button tip="Open a PDB or mmCIF file, or a saved project." keyHint="⌘O" onClick={() => fileInput.current?.click()}>
              Open…
            </Button>
            <Button tip="Save the molecule and every setting as a project file." keyHint="⌘S" disabled={!doc} disabledTip="Open a molecule first." onClick={() => void saveProject()}>
              Save
            </Button>
            <Button
              primary
              tip={plan ? `Export what the frame shows as ${exportOptions.format.toUpperCase()}, ${plan.width.toLocaleString()} × ${plan.height.toLocaleString()} px. Choose what it’s for in the Sheet tab.` : 'Export the drawing.'}
              keyHint="⌘E"
              disabled={!doc || !!problem || exporting !== null}
              disabledTip={!doc ? 'Open a molecule first.' : (problem ?? 'Exporting…')}
              onClick={() => void doExport()}
            >
              Export
            </Button>
            <Button tip="Shortcuts and help." keyHint="?" label="Help" onClick={() => setDialog('help')}>
              ?
            </Button>
          </div>
        </header>
        <div className="body">
          <section className="drawing" aria-label="Drawing">
            <Viewport
              ref={viewport}
              list={viewList}
              geometryKey={viewKey}
              recipe={recipe}
              axes={axes}
              sheet={sheet}
              options={exportOptions}
              legend={legend}
              title={titleInfo}
              describe={describe}
              callouts={calloutsFor}
              picking={pickingResidues}
              onPick={pickResidue}
              onViewChange={onViewChange}
              onOpenView={(v) => showView(v)}
              onEngineError={onEngineError}
              seeAs={seeAs}
              bare={probeOut}
            >
              {probe?.kind === 'breath' && Breath && structure?.blur && list && <Breath viewport={viewport} structure={structure} list={list} blur={structure.blur} paused={dialogOpen} onShow={onShow} onEnd={endProbe} />}
              {probe?.kind === 'water' && Probe && structure && list && <Probe viewport={viewport} structure={structure} list={list} paused={dialogOpen} start={collected?.atoms === geometryKey ? collected.spheres : NONE} onCollect={onCollect} onEnd={endProbe} />}
              {!doc && busy && <div className="note mono">{status?.text}</div>}
              {dragging && <div className="drop">Drop a PDB, mmCIF or project file to open it</div>}
            </Viewport>
            <div className="model-tb" inert={probeOut}>
              <div data-tip="The view’s number and name, as on a drawing sheet.">
                <span className="model-k">{sheet.layout === 'set' ? '1–4' : VIEW_NUMBER[viewName]}</span>
                <span>{viewTitle}</span>
              </div>
              <div
                className="model-size"
                data-tip={
                  membrane
                    ? 'Size of what is drawn: along the membrane, across it (through its thickness), and into the page.'
                    : 'Length, width and depth of what is drawn, along the molecule’s own axes.'
                }
              >
                {size3 ? `${size3.map((v) => v.toFixed(0)).join(' × ')} Å` : '–'}
              </div>
              <div className="model-controls">
                <Seg label="Views" options={viewOptions} value={sheet.layout === 'set' ? null : viewName} onChange={(v) => showView(v)} />
                <Seg
                  label="Layout"
                  options={[{ value: 'set', label: 'Set', tip: 'Top, front, side and axonometric views on one sheet.', keyHint: 'S' }]}
                  value={sheet.layout === 'set' ? 'set' : null}
                  onChange={() => updateSheet((s) => ({ ...s, layout: s.layout === 'set' ? 'single' : 'set' }))}
                />
                <Button
                  tip="Fit the molecule in the frame."
                  keyHint="F"
                  disabled={!doc || sheet.layout === 'set'}
                  disabledTip={!doc ? 'Open a molecule first.' : 'The drawing set is always fitted.'}
                  onClick={() => {
                    const v = viewport.current
                    if (v) setView(v.fitTo(v.getView().rotation))
                  }}
                >
                  Fit
                </Button>
              </div>
            </div>
          </section>
          <aside className="panel" aria-label="Controls" inert={probeOut}>
            <div className="tabs" role="tablist" aria-label="Panels">
              {(['molecule', 'look', 'sheet'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  id={`tab-${t}`}
                  aria-controls={`panel-${t}`}
                  aria-selected={tab === t}
                  tabIndex={tab === t ? 0 : -1}
                  className="btn"
                  data-tip={t === 'molecule' ? 'The molecule, its parts and colours.' : t === 'look' ? 'The drawing style: lines, shadows and colour.' : 'The views, the marks on the drawing, and export.'}
                  onClick={() => setTab(t)}
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
                    const order: Tab[] = ['molecule', 'look', 'sheet']
                    const next = order[(order.indexOf(t) + (e.key === 'ArrowRight' ? 1 : 2)) % 3]
                    setTab(next)
                    document.getElementById(`tab-${next}`)?.focus()
                  }}
                >
                  {t === 'molecule' ? 'Molecule' : t === 'look' ? 'Look' : 'Sheet'}
                </button>
              ))}
            </div>
            <div className="panel-body" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
              {tab === 'molecule' && (
                <MoleculePanel
                  structure={structure}
                  info={info}
                  appearance={appearance}
                  update={updateAppearance}
                  sourceId={doc?.source.kind === 'sample' ? doc.source.id : ''}
                  onSample={openSample}
                  onFetch={fetchId}
                  onOpenFile={() => fileInput.current?.click()}
                  building={repBuilding}
                  colours={list?.colours ?? null}
                  seeAs={seeAs}
                  onSeeAs={setSeeAs}
                />
              )}
              {tab === 'molecule' && structure && info && (
                <HighlightPanel
                  key={doc?.serial}
                  structure={structure}
                  info={info}
                  colours={list?.colours ?? null}
                  emphasis={emphasis}
                  update={updateEmphasis}
                  picking={pickingResidues}
                  onPicking={setPickingResidues}
                  onFace={faceHighlight}
                />
              )}
              {tab === 'molecule' && structure && (
                <Section title="Experiment">
                  <div className="inline">
                    <Button
                      tip="Become a probe the size of a water molecule and feel the shape by hand: it slows uphill and settles in dips. The residues you collect become highlights."
                      disabled={sheet.layout === 'set' || !list?.count}
                      disabledTip={sheet.layout === 'set' ? 'Choose one view first: the probe needs a single drawing.' : 'Nothing is drawn, so there is nothing to feel.'}
                      onClick={() => void startProbe('water')}
                    >
                      Feel it as water…
                    </Button>
                    <Button
                      tip="Breathe at the microphone, or hold a button, and the atoms of a crystal structure stir, at most as far as its file says they are blurred. The residues blurred most can become highlights."
                      disabled={sheet.layout === 'set' || !!whyStill(structure, list)}
                      disabledTip={sheet.layout === 'set' ? 'Choose one view first: it needs a single drawing.' : whyStill(structure, list)}
                      onClick={() => void startProbe('breath')}
                    >
                      Breathe on it…
                    </Button>
                    {canStepBack && (
                      <Button tip="Take away the highlights the experiment made, and go back to the view before." keyHint="⌘Z" onClick={takeBack}>
                        Take back {stepBack.count === 1 ? 'the residue' : `the ${stepBack.count} residues`}
                      </Button>
                    )}
                  </div>
                </Section>
              )}
              {tab === 'look' && <LookPanel recipe={recipe} preset={preset} basePreset={basePreset} onPreset={choosePreset} update={updateRecipe} appearance={appearance} updateAppearance={updateAppearance} />}
              {tab === 'sheet' && (
                <SheetPanel
                  sheet={sheet}
                  updateSheet={updateSheet}
                  options={exportOptions}
                  updateOptions={updateExport}
                  onUse={chooseExportUse}
                  onSize={chooseExportSize}
                  plan={plan}
                  exporting={exporting}
                  canExport={!!doc}
                  onExport={() => void doExport()}
                  onSaveProject={() => void saveProject()}
                  scaleText={scaleText}
                  colourWarning={colourWarning}
                  membrane={{
                    has: !!membrane,
                    why: structure?.membrane
                      ? 'An assembly’s copies turn by their own operators, so its views don’t keep the membrane level.'
                      : 'This file marks no membrane: it has neither OPM’s dummy atoms nor a flat bilayer of lipids.',
                  }}
                />
              )}
            </div>
            <dl className="tblock">
              <div>
                <dt>{structure?.id && !isPdbId(structure.id) ? 'File' : 'PDB ID'}</dt>
                <dd>
                  {structure?.id && doc?.source.kind !== 'file' && isPdbId(structure.id) ? (
                    <a href={`https://www.rcsb.org/structure/${structure.id}`} target="_blank" rel="noreferrer" data-tip="Open this entry at rcsb.org.">
                      {structure.id}
                    </a>
                  ) : (
                    structure?.id || '–'
                  )}
                </dd>
              </div>
              <div>
                <dt>Atoms</dt>
                <dd className="mono">{structure && list ? `${structure.atomCount.toLocaleString()} in the file · ${list.count.toLocaleString()} drawn` : '–'}</dd>
              </div>
              <div>
                <dt>Screen</dt>
                <dd className="mono">{doc ? `${view.scale.toFixed(1)} px/Å` : '–'}</dd>
              </div>
              <div>
                <dt>Style</dt>
                <dd>After D. S. Goodsell’s Illustrate</dd>
              </div>
            </dl>
          </aside>
        </div>
      </div>
      <input
        ref={fileInput}
        type="file"
        hidden
        accept=".pdb,.ent,.cif,.mmcif,.gz,.json"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) openFile(f)
        }}
      />
      {dialog === 'help' && <HelpDialog version={VERSION} onClose={closeDialog} onQuickStart={() => setDialog('quick')} />}
      {dialog === 'quick' && (
        <QuickStart onClose={closeDialog} />
      )}
      {!dialog && question && (
        <ConfirmDialog
          key="question"
          title={question.title}
          body={question.body}
          confirm={question.confirm}
          onCancel={closeDialog}
          onConfirm={() => {
            setQuestion(null)
            question.answer(true)
          }}
        />
      )}
      {dialog && typeof dialog === 'object' && (
        <ConfirmDialog
          title={dialog.title}
          body={dialog.body}
          confirm={dialog.confirm}
          onCancel={closeDialog}
          onConfirm={() => {
            const run = dialog.run
            setDialog(null)
            run()
          }}
        />
      )}
    </div>
  )
}
