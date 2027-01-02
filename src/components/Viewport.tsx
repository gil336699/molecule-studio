// The drawing on screen. Drag turns the molecule, Shift-drag, right-drag or two fingers move it, the wheel or a pinch
// zooms about the pointer, and a double click fits it. While it moves the engine draws a quick draft; once it
// settles it draws the full picture and the dimensions come back. In the drawing set the four views are drawn
// once, as still pictures, and clicking one opens it.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { DrawList } from '../molecule/appearance'
import { seeAsMatrix, type SeeAs } from '../molecule/colour'
import type { DrawingView } from '../molecule/axes'
import { cloneRecipe, type Recipe } from '../illustrate/recipe'
import { MoleculeRenderer, type Quality, type ViewState } from '../render/renderer'
import type { SetCell } from '../lib/drawingSet'
import { drawnBox } from '../lib/marks'
import { planesInView } from '../lib/membraneMarks'
import type { ExportOptions, SheetOptions } from '../lib/project'
import type { LegendRow } from '../app/model'
import type { CalloutStyle } from '../molecule/highlight'
import type { Anchor } from '../lib/callouts'
import { FONTS, type Item } from '../lib/scene'
import { fitView, legendSize, localDate, onStage, overlayItems, planSheet, scaleLabel, setCells as layoutCells, stageRatio, titleCells, type Rect, type SheetPlan, type TitleInfo } from '../lib/sheetLayout'
import { fromPx } from '../lib/units'
import { turn } from '../lib/turn'

export interface ViewportHandle {
  getView(): ViewState
  /** Shows a view; one set on another stage is scaled to show the same picture on this one. */
  setView(v: ViewState): void
  /** After a change of what is drawn: fits it again if its frame was on the stage and no longer is. */
  keepFramed(): void
  /** Moves the view a little, as part of a longer move: a draft now, the full picture once it settles. */
  glide(v: ViewState): void
  /** Draws the atoms at other places for a moment, or at their own again with null. */
  stir(places: Float32Array | null): void
  /** Turns to `rotation` and fits the molecule in the frame. */
  fitTo(rotation: [number, number, number, number]): ViewState
  frame(): { width: number; height: number }
  renderer(): MoleculeRenderer | null
  /** Draws again, for example after an export used the engine. */
  redraw(): void
  /** Turns, moves or zooms by keyboard. */
  nudge(kind: 'turn' | 'move' | 'zoom', dx: number, dy: number): void
}

interface Props {
  list: DrawList | null
  /** Changes when the spheres change; when only colours change, the same key recolours in place. */
  geometryKey: string
  /** A cartoon or surface is being built, and the atoms, which take more room, stand in for it. */
  building: boolean
  recipe: Recipe
  axes: number[][] | null
  sheet: SheetOptions
  /** The export: the stage frames it, and draws its marks at their size against the molecule. */
  options: ExportOptions
  legend: LegendRow[]
  title: TitleInfo
  describe: (sphere: number) => string | null
  /** Callouts for a view turned by a rotation. */
  callouts: (rotation: readonly [number, number, number, number]) => { anchors: Anchor[]; style: CalloutStyle } | undefined
  /** Clicks pick residues: a click (not a drag) on the drawing calls onPick with the sphere under it. */
  picking: boolean
  /** Leaves the frame and the marks out: the drawing is being explored, not laid out. */
  bare?: boolean
  onPick: (sphere: number) => void
  /** `byStage`: the stage changed its size, not the user the view. */
  onViewChange: (v: ViewState, byStage?: boolean) => void
  onOpenView: (view: DrawingView) => void
  onEngineError: (message: string) => void
  children?: ReactNode
  /** An on-screen preview of the colours as a colour-blind reader or a grayscale print sees them; exports don't change. */
  seeAs?: SeeAs
}

const TURN_PER_PX = 0.008
const SETTLE_MS = 180

export const Viewport = forwardRef<ViewportHandle, Props>(function Viewport(props, ref) {
  const { list, geometryKey, building, recipe, axes, sheet, options, legend, title, describe, callouts, picking, onPick, onViewChange, onOpenView, onEngineError, children, bare, seeAs = 'drawn' } = props
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const setCanvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<MoleculeRenderer | null>(null)
  const view = useRef<ViewState>({ rotation: [0, 0, 0, 1], pan: [0, 0], scale: 10 })
  const size = useRef({ width: 1, height: 1, dpr: 1 })
  /** The view as last set, by the user, a fit or a file, the stage it was set on and whether its frame was on it (once drawn): what a new stage size scales from. */
  const held = useRef<{ view: ViewState; stage: { width: number; height: number }; framed: boolean | null; fit: { sheet: SheetOptions; options: ExportOptions; legend: LegendRow[] } | null } | null>(null)
  /** The frame, as last drawn, was on the stage; and it was so just before the spheres changed. */
  const drawnFramed = useRef(false)
  const wasFramed = useRef(false)
  /** Asked once the drawing is built: whether a frame that is off the stage should be fitted on it. */
  const offStage = useRef<(() => boolean) | null>(null)
  const sched = useRef({ raf: 0, timer: 0, idle: 0, pending: null as Quality | null })
  const lastKey = useRef('')
  const listRef = useRef<DrawList | null>(null)
  const [overlay, setOverlay] = useState<{ plan: SheetPlan; items: Item[] } | null>(null)
  const [moving, setMoving] = useState(false)
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null)
  const [frame, setFrame] = useState({ width: 1, height: 1 })
  const [failed, setFailed] = useState<string | null>(null)
  const [setCells, setSetCells] = useState<{ cells: SetCell[]; picture: Rect; items: Item[]; plan: SheetPlan } | null>(null)
  const [setBusy, setSetBusy] = useState(false)
  /** Pointers down on the drawing: one turns (or moves with Shift or the right button), two move and pinch. */
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const layout = sheet.layout
  const latest = useRef({ sheet, options, legend, title, recipe, callouts, picking, onPick, building })
  const changed = useRef(onViewChange)
  useLayoutEffect(() => {
    latest.current = { sheet, options, legend, title, recipe, callouts, picking, onPick, building }
    changed.current = onViewChange
  })

  /** The export's plan for a view, from the latest options. */
  const planFor = useCallback((v: ViewState, stage = size.current as { width: number; height: number }) => {
    const l = listRef.current!
    const { sheet: s, options: o, legend: rows, recipe: r, callouts: notes } = latest.current
    const box = drawnBox(l, v.rotation)
    const c = s.layout === 'single' ? notes(v.rotation) : undefined
    const planes = planesInView(l.membrane, v.rotation)
    return { box, callouts: c, planes, plan: planSheet({ stage, view: v, box, sheet: s, options: o, recipe: r, legend: rows, callouts: c, planes }) }
  }, [])

  /** Whether the crop's frame is on the stage; the other shapes always are. */
  const framed = useCallback(() => {
    const { sheet: s, options: o } = latest.current
    return !listRef.current?.count || s.layout === 'set' || o.shape !== 'molecule' || onStage(planFor(view.current).plan.rect, size.current)
  }, [planFor])

  /** Keeps the view as set now. `fitted`: it is what Fit gives, for as long as the sheet and its legend stay these. */
  const hold = useCallback((fitted = false) => {
    const { width, height } = size.current
    const { sheet: s, options: o, legend: rows } = latest.current
    held.current = { view: copyView(view.current), stage: { width, height }, framed: null, fit: fitted ? { sheet: s, options: o, legend: rows } : null }
  }, [])

  /** The view that fits the molecule in the frame, turned by `rotation`. */
  const fittedView = useCallback((rotation: ViewState['rotation']): ViewState => {
    const l = listRef.current
    if (!l) return { rotation, pan: [0, 0], scale: view.current.scale }
    const { width, height } = size.current
    const { sheet: s, options: o, legend: rows, recipe: r, callouts: notes } = latest.current
    const fit = fitView({
      stage: { width, height },
      box: drawnBox(l, rotation),
      planes: planesInView(l.membrane, rotation),
      sheet: s,
      options: o,
      recipe: r,
      legend: rows,
      callouts: s.layout === 'single' ? notes(rotation) : undefined,
    })
    return { rotation, pan: fit.pan, scale: clampScale(fit.scale) }
  }, [])

  const updateMarks = useCallback(() => {
    const l = listRef.current
    if (!l || !l.count) return setOverlay(null)
    const { sheet: s, options: o, title: info } = latest.current
    const { box, plan, callouts: c, planes } = planFor(view.current)
    drawnFramed.current = onStage(plan.rect, size.current)
    if (held.current?.framed === null && !latest.current.building) held.current.framed = drawnFramed.current
    if (s.layout === 'set') return setOverlay({ plan, items: [] })
    const scale = view.current.scale
    const items = overlayItems({
      width: plan.rect.w,
      height: plan.rect.h,
      pictureHeight: plan.picture.h,
      unit: plan.screenUnit,
      sheet: s,
      legend: plan.legend,
      title: titleCells(info, scaleLabel(scale * plan.zoom, o), localDate()),
      stacked: plan.stacked,
      single: { box, scale, pan: plan.pan, planes },
      callouts: c,
    })
    setOverlay({ plan, items })
  }, [planFor])

  const draw = useCallback(
    (quality: Quality) => {
      const r = engine.current
      if (!r) return
      r.setView(view.current)
      try {
        r.render(quality)
      } catch (e) {
        onEngineError(e instanceof Error ? e.message : String(e))
      }
      if (quality === 'final') {
        updateMarks()
        setMoving(false)
      }
    },
    [onEngineError, updateMarks],
  )

  // Draw on the next frame, or after 50 ms when the page draws no frames (a hidden pane).
  const request = useCallback(
    (quality: Quality) => {
      const s = sched.current
      if (s.pending !== 'final') s.pending = quality
      if (s.raf || s.timer) return
      const run = () => {
        cancelAnimationFrame(s.raf)
        clearTimeout(s.timer)
        s.raf = 0
        s.timer = 0
        const q = s.pending ?? 'final'
        s.pending = null
        draw(q)
      }
      s.raf = requestAnimationFrame(run)
      s.timer = window.setTimeout(run, 50)
    },
    [draw],
  )

  /** A step of a drag, pinch or key: a draft now, the full picture once it settles. */
  const interact = useCallback(() => {
    hold()
    offStage.current = null
    setMoving(true)
    setHover(null)
    request('draft')
    const s = sched.current
    clearTimeout(s.idle)
    s.idle = window.setTimeout(() => {
      request('final')
      changed.current(copyView(view.current))
    }, SETTLE_MS)
  }, [request, hold])

  // The engine, once.
  useEffect(() => {
    const c = canvas.current!
    try {
      engine.current = new MoleculeRenderer(c)
      // An export or the drawing set held the engine; draw what the screen asked for meanwhile.
      engine.current.onIdle = () => request('final')
      // For QA scripts in development: the engine of the page.
      if (import.meta.env.DEV) (window as unknown as { __engine?: MoleculeRenderer }).__engine = engine.current
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      void Promise.resolve().then(() => setFailed(message))
      return
    }
    const lost = (event: Event) => {
      event.preventDefault()
      setFailed('The graphics card stopped drawing for this page (its WebGL context was lost). Save your project, then reload the page.')
    }
    c.addEventListener('webglcontextlost', lost)
    const s = sched.current
    return () => {
      c.removeEventListener('webglcontextlost', lost)
      cancelAnimationFrame(s.raf)
      clearTimeout(s.timer)
      clearTimeout(s.idle)
      // Forget the cancelled frame, or every later request would wait for it.
      s.raf = 0
      s.timer = 0
      s.pending = null
      engine.current?.dispose()
      engine.current = null
    }
  }, [request])

  /**
   * Reads the stage's size. Called by the resize observer and before every fit: a hidden pane runs no resize
   * observers, so a molecule that opens while the pane is hidden would otherwise be fitted to a 1 px frame.
   */
  const measure = useCallback(() => {
    const el = stage.current
    if (!el) return false
    const w = Math.max(1, Math.round(el.clientWidth))
    const h = Math.max(1, Math.round(el.clientHeight))
    const dpr = window.devicePixelRatio || 1
    const s = size.current
    if (s.width === w && s.height === h && s.dpr === dpr) return false
    size.current = { width: w, height: h, dpr }
    engine.current?.resize(w, h, dpr)
    setFrame({ width: w, height: h })
    // The same picture on the new stage. A crop that was fitted is fitted again, to use the room; a fixed frame is what
    // the file holds, so there, and for any view set by hand, the scale follows the frame. It is worked
    // out from the view as last set, so a window made smaller and larger again brings back exactly what was there.
    const was = held.current
    if (was && listRef.current) {
      const { sheet: s, options: o, legend: rows } = latest.current
      const fits = was.fit?.sheet === s && was.fit.options === o && was.fit.legend === rows
      view.current = fits && o.shape !== 'fixed' ? fittedView(was.view.rotation) : { ...copyView(was.view), scale: clampScale(was.view.scale * stageRatio(was.stage, size.current, o)) }
      // A px crop's margins don't shrink with the stage, so its frame can still run off.
      if (was.framed && !framed()) view.current = fittedView(was.view.rotation)
      changed.current(copyView(view.current), true)
    }
    // Resizing clears the canvas, so draw again, whoever measured: a move to a screen of another pixel ratio
    // changes no CSS size, so the resize observer never hears of it.
    request('final')
    return true
  }, [request, fittedView, framed])

  // Size.
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      measure()
    })
    ro.observe(stage.current!)
    return () => ro.disconnect()
  }, [measure, request])

  // The molecule: new spheres, or the same spheres recoloured.
  useEffect(() => {
    wasFramed.current = geometryKey !== lastKey.current && drawnFramed.current
    listRef.current = list
    const r = engine.current
    if (!r || !list) return
    if (geometryKey === lastKey.current) r.setColors(list.color, list.spot)
    else r.setDrawList(list)
    lastKey.current = geometryKey
    request('final')
  }, [list, geometryKey, request])

  useEffect(() => {
    engine.current?.setRecipe(recipe)
    request('final')
  }, [recipe, request])

  useEffect(() => {
    updateMarks()
  }, [sheet, options, legend, title, recipe.lineWeight, frame, callouts, updateMarks])

  // The drawing set: four still pictures at one scale, in the export's frame.
  useEffect(() => {
    if (layout !== 'set' || !list || !axes || !engine.current) {
      setSetCells(null)
      return
    }
    let cancelled = false
    const r = engine.current
    const timer = window.setTimeout(async () => {
      const { width, height, dpr } = size.current
      const { plan } = planFor(view.current)
      const p = plan.picture
      const su = plan.screenUnit
      const set = layoutCells(list, axes, p.w, p.h, su, legendSize(plan.legend))
      setSetBusy(true)
      const screenRecipe = cloneRecipe(recipe)
      // Images count lines in their own pixels; these are device pixels, so the lines keep their screen weight.
      screenRecipe.lineWeight = recipe.lineWeight * dpr
      const pictures: { cell: SetCell; img: { width: number; height: number; data: Uint8ClampedArray } }[] = []
      try {
        for (const cell of set.cells) {
          const img = await r.renderImage({
            width: Math.max(1, Math.round(cell.w * dpr)),
            height: Math.max(1, Math.round(cell.picture * dpr)),
            scale: set.scale * dpr,
            transparent: true,
            view: { rotation: cell.rotation, pan: cell.pan, scale: set.scale },
            recipe: screenRecipe,
          })
          if (cancelled) return
          pictures.push({ cell, img })
        }
      } catch (e) {
        onEngineError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!cancelled) setSetBusy(false)
      }
      if (cancelled) return
      const c = setCanvas.current!
      c.width = Math.round(width * dpr)
      c.height = Math.round(height * dpr)
      const ctx = c.getContext('2d')!
      ctx.fillStyle = recipe.background
      ctx.fillRect(0, 0, c.width, c.height)
      for (const { cell, img } of pictures) {
        const tile = new OffscreenCanvas(img.width, img.height)
        tile.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0)
        ctx.drawImage(tile, Math.round((p.x + cell.x) * dpr), Math.round((p.y + cell.y) * dpr))
      }
      const { sheet: s, options: o, title: info } = latest.current
      const items = overlayItems({
        width: plan.rect.w,
        height: plan.rect.h,
        pictureHeight: p.h,
        unit: su,
        sheet: s,
        legend: plan.legend,
        title: titleCells(info, scaleLabel(set.scale * plan.zoom, o), localDate()),
        stacked: false,
        set,
      })
      setSetCells({ cells: set.cells, picture: p, items, plan })
    }, 120)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [layout, list, geometryKey, axes, recipe, frame, sheet, options, legend, title, onEngineError, planFor])

  const fitTo = useCallback(
    (rotation: [number, number, number, number]): ViewState => {
      measure()
      view.current = fittedView(rotation)
      hold(true)
      offStage.current = null
      request('final')
      return copyView(view.current)
    },
    [measure, request, fittedView, hold],
  )

  /** Fits the drawing if its frame is off the stage and `should` says so: now, or once what is being built is drawn. */
  const settleFrame = useCallback(
    (should: () => boolean) => {
      if (latest.current.building) offStage.current = should
      else if (!framed() && should()) changed.current(fitTo(view.current.rotation), true)
    },
    [framed, fitTo],
  )
  useEffect(() => {
    const should = offStage.current
    if (building || !should) return
    offStage.current = null
    settleFrame(should)
  }, [building, list, settleFrame])

  // A new shape of frame (a crop, or a fixed shape of another aspect) refits the molecule in it.
  const shapeKey = `${options.shape}:${options.shape === 'fixed' ? (options.width / options.height).toFixed(4) : ''}:${layout}`
  const lastShape = useRef(shapeKey)
  useEffect(() => {
    if (lastShape.current === shapeKey) return
    lastShape.current = shapeKey
    if (!listRef.current || layout === 'set') return
    changed.current(fitTo(view.current.rotation))
  }, [shapeKey, layout, fitTo])

  // Highlights, legend rows and larger lettering grow a crop; once it no longer fits the stage, fit it again. Only
  // then, so zooming in to look closer is left alone, and only for a crop, whose print doesn't depend on the zoom.
  const roomKey = useRef({ geometry: '', key: '' })
  useEffect(() => {
    if (!listRef.current || !listRef.current.count || layout !== 'single' || options.shape !== 'molecule') return
    // What sizes the crop's margins: the legend's rows, the callouts' text, and the lettering against the paper's
    // width (which also fits the legend's names). A new colour alone leaves it.
    const c = callouts(view.current.rotation)
    const key = JSON.stringify([
      sheet.legend ? legend.map((r) => r.name + (r.number ?? '')) : [],
      c ? [c.style, c.anchors.map((a) => a.label)] : [],
      options.unit === 'px' ? [] : [options.lettering, options.width, options.unit],
    ])
    const last = roomKey.current
    roomKey.current = { geometry: geometryKey, key }
    // A new molecule (or new atoms shown) is fitted by its own opening: the view here may still be the last one's.
    if (last.geometry !== geometryKey || key === last.key) return
    if (!framed()) changed.current(fitTo(view.current.rotation))
  }, [legend, callouts, sheet.legend, layout, options.shape, options.unit, options.lettering, options.width, geometryKey, framed, fitTo])

  const nudge = useCallback(
    (kind: 'turn' | 'move' | 'zoom', dx: number, dy: number) => {
      const v = view.current
      if (kind === 'turn') v.rotation = turn(v.rotation, dx, dy)
      else if (kind === 'move') v.pan = [v.pan[0] - dx / v.scale, v.pan[1] + dy / v.scale]
      else v.scale = clampScale(v.scale * Math.exp(dx))
      interact()
    },
    [interact],
  )

  useImperativeHandle(
    ref,
    () => ({
      getView: () => ({ ...copyView(view.current), stage: [size.current.width, size.current.height] }),
      setView: (v) => {
        measure()
        const from = v.stage && { width: v.stage[0], height: v.stage[1] }
        view.current = { ...copyView(v), scale: clampScale(v.scale * (from ? stageRatio(from, size.current, latest.current.options) : 1)) }
        hold()
        // A drag or a step still settling belonged to the view before this one.
        clearTimeout(sched.current.idle)
        pointers.current.clear()
        setMoving(false)
        request('final')
        // A crop that was on its own stage, or that doesn't say (a project from before 0.7.0), is fitted if it runs off this one.
        settleFrame(() => !from || onStage(planFor(v, from).plan.rect, from))
      },
      keepFramed: () => {
        const was = wasFramed.current
        wasFramed.current = false
        if (was) settleFrame(() => true)
      },
      glide: (v) => {
        view.current = { ...copyView(v), scale: clampScale(v.scale) }
        hold()
        setMoving(true)
        request('draft')
        const s = sched.current
        clearTimeout(s.idle)
        s.idle = window.setTimeout(() => request('final'), SETTLE_MS)
      },
      stir: (places) => {
        engine.current?.setPlaces(places)
        request(places ? 'draft' : 'final')
      },
      fitTo,
      frame: () => {
        measure()
        return { width: size.current.width, height: size.current.height }
      },
      renderer: () => engine.current,
      redraw: () => {
        // The look on the panel, not whatever an export last set.
        engine.current?.setRecipe(latest.current.recipe)
        request('final')
      },
      nudge,
    }),
    [fitTo, hold, measure, nudge, planFor, request, settleFrame],
  )

  const dragMode = useRef<'turn' | 'move'>('turn')
  const pickFrame = useRef(0)
  const press = useRef({ x: 0, y: 0, moved: false })

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (layout === 'set') return
    e.currentTarget.setPointerCapture(e.pointerId)
    e.currentTarget.focus({ preventScroll: true })
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    dragMode.current = e.shiftKey || e.button === 2 || e.button === 1 ? 'move' : 'turn'
    press.current = { x: e.clientX, y: e.clientY, moved: false }
    setHover(null)
  }
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointers.current
    const prev = p.get(e.pointerId)
    if (!prev) {
      if (e.pointerType !== 'touch' && layout === 'single') schedulePick(e)
      return
    }
    const v = view.current
    if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 4) press.current.moved = true
    // While picking, a press that hasn't moved yet is a click to be: the molecule stays still.
    if (latest.current.picking && !press.current.moved) return
    if (p.size === 1) {
      const dx = e.clientX - prev.x
      const dy = e.clientY - prev.y
      if (dragMode.current === 'turn') v.rotation = turn(v.rotation, dx * TURN_PER_PX, dy * TURN_PER_PX)
      else v.pan = [v.pan[0] - dx / v.scale, v.pan[1] + dy / v.scale]
    } else if (p.size === 2) {
      const [a, b] = [...p.entries()]
      const other = a[0] === e.pointerId ? b[1] : a[1]
      const before = Math.hypot(prev.x - other.x, prev.y - other.y)
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y)
      const box = stage.current!.getBoundingClientRect()
      const mid = { x: (e.clientX + other.x) / 2 - box.left, y: (e.clientY + other.y) / 2 - box.top }
      zoomAbout(v, before > 0 ? after / before : 1, mid.x, mid.y)
      v.pan = [v.pan[0] - (e.clientX - prev.x) / 2 / v.scale, v.pan[1] + (e.clientY - prev.y) / 2 / v.scale]
    }
    p.set(e.pointerId, { x: e.clientX, y: e.clientY })
    interact()
  }
  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const single = pointers.current.size === 1 && pointers.current.has(e.pointerId)
    pointers.current.delete(e.pointerId)
    if (e.type !== 'pointerup' || !single || press.current.moved || !latest.current.picking || layout !== 'single') return
    const box = e.currentTarget.getBoundingClientRect()
    const i = engine.current?.pick(e.clientX - box.left, e.clientY - box.top) ?? -1
    if (i >= 0) latest.current.onPick(i)
  }
  const zoomAbout = (v: ViewState, factor: number, x: number, y: number) => {
    const { width, height } = size.current
    const wx = v.pan[0] + (x - width / 2) / v.scale
    const wy = v.pan[1] - (y - height / 2) / v.scale
    v.scale = clampScale(v.scale * factor)
    v.pan = [wx - (x - width / 2) / v.scale, wy + (y - height / 2) / v.scale]
  }
  // The wheel listener is not passive, so the page itself doesn't scroll.
  useEffect(() => {
    const c = canvas.current!
    const onWheel = (e: WheelEvent) => {
      if (latest.current.sheet.layout === 'set') return
      e.preventDefault()
      const box = c.getBoundingClientRect()
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
      zoomAbout(view.current, Math.exp(-e.deltaY * k * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - box.left, e.clientY - box.top)
      interact()
    }
    c.addEventListener('wheel', onWheel, { passive: false })
    return () => c.removeEventListener('wheel', onWheel)
  })

  const schedulePick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - box.left
    const y = e.clientY - box.top
    cancelAnimationFrame(pickFrame.current)
    pickFrame.current = requestAnimationFrame(() => {
      const r = engine.current
      if (!r || moving) return
      const i = r.pick(x, y)
      const text = i >= 0 ? describe(i) : null
      setHover(text ? { x, y, text } : null)
    })
  }

  const onDoubleClick = () => {
    if (layout === 'set') return
    const v = fitTo(view.current.rotation)
    changed.current(v)
  }

  const onSetClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!setCells) return
    const box = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - box.left
    const y = e.clientY - box.top
    const { x: px, y: py } = setCells.picture
    const cell = setCells.cells.find((c) => x >= px + c.x && x < px + c.x + c.w && y >= py + c.y && y < py + c.y + c.h)
    if (cell) onOpenView(cell.view)
  }

  return (
    <div
      className="stage"
      ref={stage}
      data-moving={moving || undefined}
      data-picking={(picking && layout === 'single') || undefined}
      data-see-as={seeAs === 'drawn' ? undefined : seeAs}
      style={seeAs === 'drawn' ? undefined : { filter: `url(#see-as-${seeAs})` }}
    >
      <svg className="see-as-filters" width="0" height="0" aria-hidden="true">
        {(['deutan', 'gray'] as const).map((v) => (
          <filter key={v} id={`see-as-${v}`}>
            <feColorMatrix type="matrix" values={seeAsMatrix(v)} />
          </filter>
        ))}
      </svg>
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="Molecule drawing. Drag to turn, Shift-drag to move, scroll to zoom, double-click to fit. Arrow keys turn it; Shift and the arrows move it; + and − zoom."
        style={{ visibility: layout === 'set' ? 'hidden' : 'visible' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      />
      <canvas
        ref={setCanvas}
        className="set-canvas"
        hidden={layout !== 'set' || !setCells}
        aria-label="Drawing set: top, axonometric, front and right side views. Click a view to open it."
        onClick={onSetClick}
      />
      {layout === 'single' && list && overlay && !bare && (
        <svg className="marks" data-hide={moving || undefined} aria-hidden="true">
          <g transform={`translate(${overlay.plan.rect.x} ${overlay.plan.rect.y})`}>
            <ItemShapes items={overlay.items} />
          </g>
        </svg>
      )}
      {layout === 'set' && setCells && (
        <svg className="marks" aria-hidden="true">
          <g transform={`translate(${setCells.plan.rect.x} ${setCells.plan.rect.y})`}>
            <ItemShapes items={setCells.items} />
          </g>
        </svg>
      )}
      {list && (overlay || setCells) && !bare && (
        <FrameMarks
          plan={layout === 'set' && setCells ? setCells.plan : overlay!.plan}
          stage={frame}
          options={options}
          hide={moving && options.shape === 'molecule' && layout === 'single'}
        />
      )}
      {hover && (
        <div className="pick" style={{ left: Math.min(hover.x + 14, frame.width - 260), top: Math.min(hover.y + 16, frame.height - 40) }}>
          {hover.text}
        </div>
      )}
      {layout === 'set' && (setBusy || !setCells) && list && <div className="hint">Drawing the four views…</div>}
      {failed && (
        <div className="note" role="alert">
          <p>{failed}</p>
        </div>
      )}
      {children}
    </div>
  )
})

/** The overlay's items as SVG, drawn as the export's painters draw them. */
function ItemShapes({ items }: { items: Item[] }) {
  return (
    <>
      {items.map((it, i) => {
        if (it.t === 'line') return <line key={i} x1={it.x1} y1={it.y1} x2={it.x2} y2={it.y2} stroke={it.color} strokeWidth={it.width} strokeDasharray={it.dash?.join(' ')} />
        if (it.t === 'rect') return <rect key={i} x={it.x} y={it.y} width={it.w} height={it.h} fill={it.fill ?? 'none'} stroke={it.stroke} strokeWidth={it.stroke ? (it.width ?? 1) : undefined} />
        if (it.t === 'circle') return <circle key={i} cx={it.cx} cy={it.cy} r={it.r} fill={it.fill ?? 'none'} stroke={it.stroke} strokeWidth={it.stroke ? (it.width ?? 1) : undefined} />
        if (it.t === 'text')
          return (
            <text
              key={i}
              x={it.x}
              y={it.y}
              style={{ fontFamily: FONTS[it.font], fontSize: it.size, fontWeight: it.weight ?? 400 }}
              fill={it.color}
              textAnchor={it.anchor}
              stroke={it.halo}
              strokeWidth={it.halo ? (it.haloWidth ?? it.size / 4) : undefined}
              strokeLinejoin={it.halo ? 'round' : undefined}
              paintOrder={it.halo ? 'stroke' : undefined}
              transform={it.rotate ? `rotate(${it.rotate} ${it.x} ${it.y})` : undefined}
            >
              {it.text}
            </text>
          )
        return null
      })}
    </>
  )
}

/**
 * The export's frame on the stage, when it is not the whole stage: what lies outside is veiled, crop marks stand at
 * the corners, and a label gives the export's size.
 */
function FrameMarks({ plan, stage, options: o, hide }: { plan: SheetPlan; stage: { width: number; height: number }; options: ExportOptions; hide: boolean }) {
  const { x, y, w, h } = plan.rect
  const whole = Math.abs(x) < 0.5 && Math.abs(y) < 0.5 && Math.abs(w - stage.width) < 1 && Math.abs(h - stage.height) < 1
  if (whole) return null
  const size =
    o.unit === 'px'
      ? `${plan.width} × ${plan.height} px`
      : `${fromPx(plan.width, o.unit, o.dpi).toFixed(o.unit === 'mm' ? 0 : 2)} × ${fromPx(plan.height, o.unit, o.dpi).toFixed(o.unit === 'mm' ? 0 : 2)} ${o.unit} · ${o.dpi} dpi`
  const gap = 4
  const len = 12
  const corners: [number, number, number, number][] = [
    [x, y, -1, -1],
    [x + w, y, 1, -1],
    [x, y + h, -1, 1],
    [x + w, y + h, 1, 1],
  ]
  return (
    <svg className="frame-marks" data-hide={hide || undefined} aria-hidden="true">
      <path className="veil" fillRule="evenodd" d={`M0 0H${stage.width}V${stage.height}H0Z M${x} ${y}H${x + w}V${y + h}H${x}Z`} />
      <rect className="edge" x={x} y={y} width={w} height={h} />
      {corners.map(([cx, cy, dx, dy], i) => (
        <g key={i} className="crop">
          <line x1={cx + dx * gap} y1={cy} x2={cx + dx * (gap + len)} y2={cy} />
          <line x1={cx} y1={cy + dy * gap} x2={cx} y2={cy + dy * (gap + len)} />
        </g>
      ))}
      {y > 18 && (
        <text className="frame-label" x={x + 8} y={y - 8}>
          {`Export ${size}`}
        </text>
      )}
    </svg>
  )
}

const copyView = (v: ViewState): ViewState => ({ rotation: [...v.rotation], pan: [...v.pan], scale: v.scale })

function clampScale(s: number) {
  return Math.min(400, Math.max(0.05, s))
}
