// The drawing on screen. Drag turns the molecule, Shift-drag, right-drag or two fingers move it, the wheel or a pinch
// zooms about the pointer, and a double click fits it. While it moves the engine draws a quick draft; once it
// settles it draws the full picture and the dimensions come back. In the drawing set the four views are drawn
// once, as still pictures, and clicking one opens it.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { DrawList } from '../molecule/appearance'
import type { DrawingView } from '../molecule/axes'
import { cloneRecipe, type Recipe } from '../illustrate/recipe'
import { MoleculeRenderer, type Quality, type ViewState } from '../render/renderer'
import { layoutSet, type SetCell } from '../lib/drawingSet'
import { fitBox, sheetMarks, viewBox, type Mark } from '../lib/marks'
import type { SheetOptions } from '../lib/project'
import type { LegendRow } from '../lib/exportSheet'
import { turn } from '../lib/turn'

export interface ViewportHandle {
  getView(): ViewState
  setView(v: ViewState): void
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
  recipe: Recipe
  axes: number[][] | null
  sheet: SheetOptions
  legend: LegendRow[]
  describe: (sphere: number) => string | null
  onViewChange: (v: ViewState) => void
  onOpenView: (view: DrawingView) => void
  onEngineError: (message: string) => void
  children?: ReactNode
}

const TURN_PER_PX = 0.008
const SETTLE_MS = 180

export const Viewport = forwardRef<ViewportHandle, Props>(function Viewport(props, ref) {
  const { list, geometryKey, recipe, axes, sheet, legend, describe, onViewChange, onOpenView, onEngineError, children } = props
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const setCanvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<MoleculeRenderer | null>(null)
  const view = useRef<ViewState>({ rotation: [0, 0, 0, 1], pan: [0, 0], scale: 10 })
  const size = useRef({ width: 1, height: 1, dpr: 1 })
  const sched = useRef({ raf: 0, timer: 0, idle: 0, pending: null as Quality | null })
  const lastKey = useRef('')
  const listRef = useRef<DrawList | null>(null)
  const [marks, setMarks] = useState<Mark[]>([])
  const [moving, setMoving] = useState(false)
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null)
  const [frame, setFrame] = useState({ width: 1, height: 1 })
  const [failed, setFailed] = useState<string | null>(null)
  const [setCells, setSetCells] = useState<{ cells: SetCell[]; scale: number; marks: Mark[][]; bar: Mark[] } | null>(null)
  const [setBusy, setSetBusy] = useState(false)
  const layout = sheet.layout
  const sheetRef = useRef(sheet)
  const changed = useRef(onViewChange)
  useLayoutEffect(() => {
    sheetRef.current = sheet
    changed.current = onViewChange
  })

  const updateMarks = useCallback(() => {
    const l = listRef.current
    const s = sheetRef.current
    if (!l || !l.count) return setMarks([])
    const box = viewBox(l.position, l.radius, l.count, view.current.rotation)
    setMarks(sheetMarks(box, view.current, size.current.width, size.current.height, { dimensions: s.dimensions, scaleBar: s.scaleBar, lengthUnit: s.lengthUnit, unit: 1 }))
  }, [])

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
    setMoving(true)
    setHover(null)
    request('draft')
    const s = sched.current
    clearTimeout(s.idle)
    s.idle = window.setTimeout(() => {
      request('final')
      changed.current({ ...view.current, rotation: [...view.current.rotation], pan: [...view.current.pan] })
    }, SETTLE_MS)
  }, [request])

  // The engine, once.
  useEffect(() => {
    const c = canvas.current!
    try {
      engine.current = new MoleculeRenderer(c)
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
  }, [])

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
    return true
  }, [])

  // Size.
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      if (measure()) request('final')
    })
    ro.observe(stage.current!)
    return () => ro.disconnect()
  }, [measure, request])

  // The molecule: new spheres, or the same spheres recoloured.
  useEffect(() => {
    listRef.current = list
    const r = engine.current
    if (!r || !list) return
    if (geometryKey === lastKey.current) r.setColors(list.color)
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
  }, [sheet.dimensions, sheet.scaleBar, sheet.lengthUnit, frame, updateMarks])

  // The drawing set: four still pictures at one scale.
  useEffect(() => {
    if (layout !== 'set' || !list || !axes || !engine.current) {
      setSetCells(null)
      return
    }
    let cancelled = false
    const r = engine.current
    const timer = window.setTimeout(async () => {
      const { width, height, dpr } = size.current
      const set = layoutSet(list.position, list.radius, list.count, axes, width, height, 1)
      setSetBusy(true)
      const saved = r.getView()
      const screenRecipe = cloneRecipe(recipe)
      // Images count lines in their own pixels; these are device pixels, so the lines keep their screen weight.
      screenRecipe.lineWeight = recipe.lineWeight * dpr
      r.setRecipe(screenRecipe)
      const pictures: { cell: SetCell; img: { width: number; height: number; data: Uint8ClampedArray } }[] = []
      try {
        for (const cell of set.cells) {
          r.setView({ rotation: cell.rotation, pan: cell.pan, scale: set.scale })
          const img = await r.renderImage({ width: Math.round(cell.w * dpr), height: Math.round(cell.picture * dpr), scale: set.scale * dpr, transparent: false })
          if (cancelled) return
          pictures.push({ cell, img })
        }
      } catch (e) {
        onEngineError(e instanceof Error ? e.message : String(e))
      } finally {
        r.setView(saved)
        r.setRecipe(recipe)
        if (!cancelled) setSetBusy(false)
      }
      if (cancelled) return
      const c = setCanvas.current!
      c.width = Math.round(width * dpr)
      c.height = Math.round(height * dpr)
      const ctx = c.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, c.width, c.height)
      for (const { cell, img } of pictures) ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), Math.round(cell.x * dpr), Math.round(cell.y * dpr))
      const s = sheetRef.current
      setSetCells({
        cells: set.cells,
        scale: set.scale,
        marks: set.cells.map((cell) =>
          sheetMarks(cell.box, { scale: set.scale, pan: cell.pan }, cell.w, cell.picture, { dimensions: s.dimensions, scaleBar: false, lengthUnit: s.lengthUnit, unit: 1 }),
        ),
        bar: sheetMarks({ minX: 0, maxX: 0, minY: 0, maxY: 0 }, { scale: set.scale, pan: [0, 0] }, width, height, { dimensions: false, scaleBar: s.scaleBar, lengthUnit: s.lengthUnit, unit: 1 }),
      })
      // The engine's own picture was drawn over by the set; draw it again for when the set closes.
      request('final')
    }, 120)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [layout, list, geometryKey, axes, recipe, frame, sheet.dimensions, sheet.scaleBar, sheet.lengthUnit, onEngineError, request])

  const fitTo = useCallback(
    (rotation: [number, number, number, number]): ViewState => {
      measure()
      const l = listRef.current
      const { width, height } = size.current
      if (!l) {
        view.current = { rotation, pan: [0, 0], scale: view.current.scale }
      } else {
        const fit = fitBox(viewBox(l.position, l.radius, l.count, rotation), width, height, 0.72)
        view.current = { rotation, pan: fit.pan, scale: fit.scale }
      }
      request('final')
      return { ...view.current }
    },
    [measure, request],
  )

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
      getView: () => ({ rotation: [...view.current.rotation], pan: [...view.current.pan], scale: view.current.scale }),
      setView: (v) => {
        view.current = { rotation: [...v.rotation], pan: [...v.pan], scale: v.scale }
        request('final')
      },
      fitTo,
      frame: () => {
        measure()
        return { width: size.current.width, height: size.current.height }
      },
      renderer: () => engine.current,
      redraw: () => request('final'),
      nudge,
    }),
    [fitTo, measure, nudge, request],
  )

  // Pointers: one turns (or moves with Shift or the right button), two move and pinch.
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const dragMode = useRef<'turn' | 'move'>('turn')
  const pickFrame = useRef(0)

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (layout === 'set') return
    e.currentTarget.setPointerCapture(e.pointerId)
    e.currentTarget.focus({ preventScroll: true })
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    dragMode.current = e.shiftKey || e.button === 2 || e.button === 1 ? 'move' : 'turn'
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
    pointers.current.delete(e.pointerId)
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
      if (sheetRef.current.layout === 'set') return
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
    const cell = setCells.cells.find((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h)
    if (cell) onOpenView(cell.view)
  }

  return (
    <div className="stage" ref={stage} data-moving={moving || undefined}>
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
      {layout === 'single' && list && (
        <svg className="marks" data-hide={moving || undefined} aria-hidden="true">
          <MarkShapes marks={marks} />
        </svg>
      )}
      {layout === 'set' && setCells && (
        <svg className="marks" aria-hidden="true">
          <line className="cell-rule" x1={frame.width / 2} y1={0} x2={frame.width / 2} y2={frame.height} />
          <line className="cell-rule" x1={0} y1={frame.height / 2} x2={frame.width} y2={frame.height / 2} />
          {setCells.cells.map((c, k) => (
            <g key={c.view} transform={`translate(${c.x} ${c.y})`}>
              <MarkShapes marks={setCells.marks[k]} />
              <ViewTitle number={c.number} title={c.title} x={14} y={c.h - 11} />
            </g>
          ))}
          <MarkShapes marks={setCells.bar} />
        </svg>
      )}
      {sheet.legend && legend.length > 0 && (
        <table className={`legend${layout === 'set' ? ' top-right' : ''}`} aria-label="Legend">
          <tbody>
            {legend.map((row) => (
              <tr key={row.name}>
                <td>
                  <span className="swatches">
                    {row.colors.slice(0, 14).map((c, i) => (
                      <span key={i} className="swatch" style={{ background: c }} />
                    ))}
                  </span>{' '}
                  {row.name}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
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

function MarkShapes({ marks }: { marks: Mark[] }) {
  return (
    <>
      {marks.map((m, i) => {
        if (m.kind === 'line') return <line key={i} className={m.role} x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} />
        if (m.kind === 'rect') return <rect key={i} className={m.role} x={m.x} y={m.y} width={m.w} height={m.h} />
        return (
          <text key={i} className={m.role} x={m.x} y={m.y} textAnchor={m.anchor} transform={m.rotate ? `rotate(${m.rotate} ${m.x} ${m.y})` : undefined}>
            {m.text}
          </text>
        )
      })}
    </>
  )
}

function ViewTitle({ number, title, x, y }: { number: number; title: string; x: number; y: number }) {
  const cx = x + 8
  const cy = y - 4
  return (
    <g className="view-title">
      <circle cx={cx} cy={cy} r={8} />
      <text className="vt-n" x={cx} y={cy + 4} textAnchor="middle">
        {number}
      </text>
      <text className="vt-name" x={cx + 15} y={y}>
        {title}
      </text>
    </g>
  )
}

function clampScale(s: number) {
  return Math.min(400, Math.max(0.05, s))
}
