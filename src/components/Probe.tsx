// Experiment: be a water molecule. The pointer pulls a probe of 1.4 Å over the drawing as if by a thread; it
// slows uphill and settles in dips, so the shape is felt by hand. A click or tap
// collects the residues it touches, and they become highlights. Loaded when it is opened.
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { DrawList } from '../molecule/appearance'
import { residueName } from '../molecule/highlight'
import { LONGEST_PULL, PROBE_RADIUS, ProbeGround } from '../molecule/probe'
import { KIND, type Structure } from '../molecule/structure'
import type { ViewportHandle } from './Viewport'
import { Button } from './controls'
import './probe.css'

type Point = [number, number]

interface Props {
  viewport: RefObject<ViewportHandle | null>
  structure: Structure
  list: DrawList
  /** A dialog is open over the drawing: its keys are its own. */
  paused: boolean
  /** What was collected the last time, one sphere of each residue. */
  start: number[]
  /** What is collected so far, each time it changes, so that leaving loses none of it. */
  onCollect: (spheres: number[]) => void
  /** Ends it: with one sphere of each residue to highlight, or with none. */
  onEnd: (keep: number[]) => void
}

/** Screen pixels to an Å, at least: the probe is then 45 px across. */
const CLOSE = 16
/** A press that moves less than this, px, is a click. */
const STILL = 5
/** Å the hand moves for a press of an arrow key. */
const NUDGE = 1

export default function Probe({ viewport, structure, list, paused, start: before, onCollect, onEnd }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const drop = useRef<SVGCircleElement>(null)
  const thread = useRef<SVGLineElement>(null)
  const [touching, setTouching] = useState<number[]>([])
  const [moved, setMoved] = useState(false)
  /** One sphere of each residue collected so far. */
  const [collected, setCollected] = useState<number[]>(before)
  /** For a screen reader: what is touched once the probe rests, and what was collected. */
  const [spoken, setSpoken] = useState('')
  const first = useRef(before)
  const act = useRef({ leave: () => {}, turn: () => {}, paused })

  const nameOf = useCallback(
    (sphere: number) => {
      const i = list.atom[sphere]
      const ins = structure.insCode[i] ? String.fromCharCode(structure.insCode[i]) : ''
      const chain = structure.chains[structure.chain[i]].id.trim()
      return `${residueName(structure.resNames[structure.resName[i]], structure.resSeq[i], ins)}${chain ? ` ${chain}` : ''}`
    },
    [list, structure],
  )
  const names = useMemo(() => [...new Set(touching.map(nameOf))], [touching, nameOf])
  const kept = useMemo(() => collected.map(nameOf), [collected, nameOf])
  /** Only residues of a protein or nucleic acid are collected: a ligand or an ion has its own colour and legend row. */
  const isResidue = useCallback((sphere: number) => structure.kind[list.atom[sphere]] <= KIND.nucleic, [structure, list])

  useEffect(() => onCollect(collected), [collected, onCollect])
  useEffect(() => {
    act.current = { leave: () => onEnd([]), turn: () => viewport.current?.nudge('turn', Math.PI / 4, 0), paused }
  })

  useEffect(() => {
    const vp = viewport.current
    const stage = root.current?.parentElement
    if (!vp || !stage) return
    stage.scrollIntoView({ block: 'nearest' })
    let view = vp.getView()
    let ground = new ProbeGround(list, view.rotation)
    let turned = view.rotation.join()
    /** The turn last seen and when it was first seen: a new side is felt once the turning stops. */
    let side = turned
    let since = 0
    // It starts where a drug or cofactor lies, if one is drawn: the one nearest the viewer. Else in the middle of the view.
    const start = ground.nearest((i) => structure.kind[list.atom[i]] === KIND.ligand) ?? view.pan
    let p: Point = ground.landing(start) ?? ground.landing(ground.middle) ?? [0, 0]
    view = { ...view, pan: p, scale: Math.max(CLOSE, view.scale) }
    vp.glide(view)
    /** Where the hand is: a place on the screen for a mouse, a place on the molecule for a finger or keys. */
    let mouse: Point | null = null
    let hand: Point = p
    let finger: { id: number; at: Point; from: Point } | null = null
    let pressed = false
    let press: Point | null = null
    let frames = 0
    let shown = ''
    /** The place last read out. */
    let told = ''
    let held = first.current
    let quiet = 0
    let raf = 0

    const size = () => ({ w: stage.clientWidth, h: stage.clientHeight })
    const toView = (q: Point): Point => {
      const { w, h } = size()
      return [view.pan[0] + (q[0] - w / 2) / view.scale, view.pan[1] - (q[1] - h / 2) / view.scale]
    }
    const toScreen = (q: Point): Point => {
      const { w, h } = size()
      return [w / 2 + (q[0] - view.pan[0]) * view.scale, h / 2 - (q[1] - view.pan[1]) * view.scale]
    }
    const onScreen = (e: PointerEvent): Point => {
      const b = stage.getBoundingClientRect()
      return [e.clientX - b.left, e.clientY - b.top]
    }

    const touchedNames = (t: number[]) => (t.length ? `You touch ${[...new Set(t.map(nameOf))].join(', ')}.` : '')
    const name = () => {
      const t = ground.touched(...p)
      if (t.join() !== shown) {
        shown = t.join()
        setTouching(t)
      }
      return t
    }
    /** Collects what is touched here and now, which is what the bar names. */
    const collect = () => {
      const t = name().filter(isResidue)
      setMoved(true)
      // As with picking residues: what is there already is dropped by another click, once nothing new is touched.
      const have = new Set(held.map(nameOf))
      const add = t.filter((j) => !have.has(nameOf(j)) && have.add(nameOf(j)))
      const here = new Set(t.map(nameOf))
      held = add.length ? [...held, ...add] : held.filter((j) => !here.has(nameOf(j)))
      setCollected(held)
      setSpoken(t.length ? `${add.length ? 'Collected' : 'Dropped'} ${[...here].join(', ')}.` : 'No residue here.')
      told = shown
    }

    const frame = () => {
      view = vp.getView()
      const now = view.rotation.join()
      if (now !== side) {
        side = now
        since = performance.now()
      }
      if (now !== turned && !pressed && performance.now() - since < 90) quiet = 0
      else if (now !== turned && !pressed) {
        // Turned: the same place on the screen, over another side of the molecule.
        turned = now
        ground = new ProbeGround(list, view.rotation)
        p = ground.landing(p) ?? ground.landing(ground.middle) ?? p
        hand = p
        quiet = 0
      }
      if (mouse) hand = toView(mouse)
      const before = p
      p = ground.step(p, hand)
      // The drawing follows a probe that nears its edge. The bar covers the foot of the stage.
      const { w, h } = size()
      const s = toScreen(p)
      const foot = h - (root.current?.querySelector('.probe-bar')?.clientHeight ?? 0)
      const over = (v: number, lo: number, hi: number) => (v < lo ? v - lo : v > hi ? v - hi : 0)
      const ox = over(s[0], w * 0.2, w * 0.8)
      const oy = over(s[1], foot * 0.2, foot * 0.8)
      if (!pressed && Math.hypot(ox, oy) > 1) {
        view = { ...view, pan: [view.pan[0] + (ox * 0.08) / view.scale, view.pan[1] - (oy * 0.08) / view.scale] }
        vp.glide(view)
        quiet = 0
      }
      quiet = Math.hypot(p[0] - before[0], p[1] - before[1]) > 0.02 ? 0 : quiet + 1
      const [x, y] = toScreen(p)
      drop.current?.setAttribute('cx', x.toFixed(1))
      drop.current?.setAttribute('cy', y.toFixed(1))
      drop.current?.setAttribute('r', (PROBE_RADIUS * view.scale).toFixed(1))
      // The thread shows the pull: from the hand to the edge of the probe.
      const [hx, hy] = toScreen(hand)
      const d = Math.hypot(hx - x, hy - y)
      const edge = PROBE_RADIUS * view.scale
      const line = thread.current
      if (line) {
        line.style.visibility = d > edge + 2 && !pressed ? 'visible' : 'hidden'
        line.setAttribute('x1', (x + ((hx - x) / (d || 1)) * edge).toFixed(1))
        line.setAttribute('y1', (y + ((hy - y) / (d || 1)) * edge).toFixed(1))
        line.setAttribute('x2', hx.toFixed(1))
        line.setAttribute('y2', hy.toFixed(1))
      }
      // The names are always those of the place it is at; read out only once it rests.
      if (++frames % 5 === 0 || quiet === 6) name()
      if (quiet === 6 && shown !== told) {
        told = shown
        setSpoken(touchedNames(ground.touched(...p)))
      }
      // Asleep once settled; the hand or the view wakes it.
      raf = quiet > 60 ? 0 : requestAnimationFrame(frame)
    }
    const wake = () => {
      quiet = Math.min(quiet, 5)
      if (!raf) raf = requestAnimationFrame(frame)
    }
    wake()

    // The stage hears these before the drawing does. A mouse that only moves is the hand; pressed, it turns the
    // molecule as always. One finger or a pen is the hand, wherever it is put down, so it never covers the probe.
    const own = (e: Event) => root.current?.contains(e.target as Node)
    const down = (e: PointerEvent) => {
      if (own(e)) return
      if (e.pointerType === 'mouse') {
        pressed = e.button === 0 || e.button === 2
        press = e.button === 0 ? onScreen(e) : null
        return
      }
      e.stopPropagation()
      if (finger) return
      mouse = null
      hand = p
      finger = { id: e.pointerId, at: onScreen(e), from: p }
      press = finger.at
    }
    const move = (e: PointerEvent) => {
      const at = onScreen(e)
      if (press && Math.hypot(at[0] - press[0], at[1] - press[1]) > STILL) press = null
      if (e.pointerType === 'touch' || finger?.id === e.pointerId) {
        if (finger?.id !== e.pointerId) return
        e.stopPropagation()
        const q = at
        hand = [finger.from[0] + (q[0] - finger.at[0]) / view.scale, finger.from[1] - (q[1] - finger.at[1]) / view.scale]
      } else {
        if (own(e)) return
        mouse = at
        if (!e.buttons) {
          pressed = false
          e.stopPropagation()
        }
      }
      setMoved(true)
      wake()
    }
    const up = (e: PointerEvent) => {
      if (e.type === 'pointerup' && press && !own(e)) collect()
      press = null
      if (e.pointerType === 'mouse') pressed = false
      else if (finger?.id === e.pointerId) {
        e.stopPropagation()
        finger = null
        hand = p
      }
      wake()
    }
    const stop = (e: Event) => {
      if (!own(e)) e.stopPropagation()
    }
    const wheel = () => wake()
    const keys = (e: KeyboardEvent) => {
      if (act.current.paused || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') {
        e.preventDefault()
        act.current.leave()
        return
      }
      if (e.key === 'Enter' && !(e.target as HTMLElement).closest('button')) {
        e.preventDefault()
        collect()
        return
      }
      const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
      const dy = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0
      if (!dx && !dy) return
      e.preventDefault()
      if (e.shiftKey) vp.nudge('turn', (dx * Math.PI) / 18, (-dy * Math.PI) / 18)
      else {
        if (mouse) hand = p
        mouse = null
        // Each press pulls a little harder, to the thread's length: a groove gives way after a few.
        hand = [hand[0] + dx * NUDGE, hand[1] + dy * NUDGE]
        const d = Math.hypot(hand[0] - p[0], hand[1] - p[1])
        if (d > LONGEST_PULL) hand = [p[0] + ((hand[0] - p[0]) * LONGEST_PULL) / d, p[1] + ((hand[1] - p[1]) * LONGEST_PULL) / d]
      }
      setMoved(true)
      wake()
    }
    const capture = { capture: true }
    stage.addEventListener('pointerdown', down, capture)
    stage.addEventListener('pointermove', move, capture)
    stage.addEventListener('pointerup', up, capture)
    stage.addEventListener('pointercancel', up, capture)
    stage.addEventListener('dblclick', stop, capture)
    stage.addEventListener('wheel', wheel, { capture: true, passive: true })
    window.addEventListener('keydown', keys, capture)
    const resized = new ResizeObserver(wake)
    resized.observe(stage)
    const turnedByButton = () => wake()
    stage.addEventListener('click', turnedByButton)
    return () => {
      cancelAnimationFrame(raf)
      resized.disconnect()
      stage.removeEventListener('click', turnedByButton)
      stage.removeEventListener('pointerdown', down, capture)
      stage.removeEventListener('pointermove', move, capture)
      stage.removeEventListener('pointerup', up, capture)
      stage.removeEventListener('pointercancel', up, capture)
      stage.removeEventListener('dblclick', stop, capture)
      stage.removeEventListener('wheel', wheel, capture)
      window.removeEventListener('keydown', keys, capture)
    }
  }, [list, structure, viewport, nameOf, isResidue])

  const n = collected.length
  const only = moved && touching.length > 0 && !touching.some(isResidue)
  return (
    <div className="probe" ref={root}>
      <svg aria-hidden="true">
        <line ref={thread} className="thread" />
        <circle ref={drop} className="drop-ball" />
      </svg>
      <div className="probe-bar" role="group" aria-label="Water molecule">
        <div className="probe-says">
          {moved ? (
            <p>
              <span className="muted">You touch</span> <b>{names.join(', ') || '–'}</b>
            </p>
          ) : (
            <p>You are a ball the size of a water molecule. Move or drag over the drawing: climbing slows you, dips hold you.</p>
          )}
          <p className="muted">{n ? `Collected: ${kept.join(', ')}` : only ? 'That is no residue but a ligand, an ion or the like. Move on to a residue to collect it.' : 'Click or tap the drawing to collect the residues you touch.'}</p>
          <p className="visually-hidden" aria-live="polite">
            {spoken}
          </p>
        </div>
        <div className="inline">
          <Button tip="Turn the molecule 45°, to feel another side. Dragging with the mouse turns it too." keyHint="⇧ ← →" onClick={() => act.current.turn()}>
            Turn
          </Button>
          <Button
            primary
            tip="End here, and highlight the residues you collected, each with its callout."
            disabled={!n}
            disabledTip="Collect a residue first: click or tap the drawing, or press Return."
            onClick={() => onEnd(collected)}
          >
            {n ? `Highlight ${n}` : 'Highlight'}
          </Button>
          <Button tip="Go back to the drawing as it was. What you collected is there the next time." keyHint="Esc" onClick={() => act.current.leave()}>
            Leave
          </Button>
        </div>
      </div>
    </div>
  )
}
