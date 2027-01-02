// Experiment: warm a crystal with your breath. A crystal structure is drawn still, but its file says how widely each
// atom is blurred; breathe at the microphone, or hold the button, and the atoms stir that far, then come to rest again.
// The residues blurred most are named, and can become highlights. Loaded when it is opened.
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { drawnBox, rotationRows } from '../lib/marks'
import { BreathMeter, listen, warm, type Microphone } from '../lib/breath'
import type { DrawList } from '../molecule/appearance'
import { residueName } from '../molecule/highlight'
import { loosest, Stir } from '../molecule/stir'
import { KIND, type Structure } from '../molecule/structure'
import type { ViewportHandle } from './Viewport'
import { Button } from './controls'
import './probe.css'

interface Props {
  viewport: RefObject<ViewportHandle | null>
  structure: Structure
  list: DrawList
  blur: Float32Array
  /** A dialog is open over the drawing: its keys are its own. */
  paused: boolean
  /** They have been seen stirring, and are named: one sphere of each, to show in their highlights' colours. */
  onShow: (spheres: number[]) => void
  /** Ends it: with one sphere of each residue to highlight, or with none. */
  onEnd: (keep: number[]) => void
}

/** Residues named as the loosest. */
const NAMED = 5
/** Screen pixels to an Å, at least: most atoms stir by less than an Å, which smaller drawings wouldn't show. */
const CLOSE = 6
/** This warm, it has been seen stirring, and the loosest are named. */
const SEEN = 0.5

export default function Breath({ viewport, structure, list: first, blur, paused, onShow, onEnd }: Props) {
  // The list comes again recoloured once the residues are shown. Its atoms and places stay, and those are all it is for.
  const [list] = useState(first)
  const root = useRef<HTMLDivElement>(null)
  const gauge = useRef<HTMLDivElement>(null)
  const value = useRef<HTMLSpanElement>(null)
  const holding = useRef(false)
  /** A tap, or a press by a keyboard or a screen reader, warms it for a moment: until when, ms. */
  const pulse = useRef(0)
  const pressed = useRef(0)
  const mic = useRef<Microphone | null>(null)
  const gone = useRef(false)
  const wake = useRef(() => {})
  const act = useRef({ leave: () => {}, show: () => {}, paused })
  const [ear, setEar] = useState<'off' | 'asking' | 'on' | 'refused'>('off')
  const [seen, setSeen] = useState(false)

  const loose = useMemo(() => loosest(structure, list, blur, NAMED), [structure, list, blur])
  const names = useMemo(() => {
    const several = new Set(Array.from(list.atom, (i) => (structure.kind[i] <= KIND.nucleic ? structure.chain[i] : -1)).filter((c) => c >= 0)).size > 1
    return loose.map((sphere) => {
        const i = list.atom[sphere]
        const ins = structure.insCode[i] ? String.fromCharCode(structure.insCode[i]) : ''
        const chain = structure.chains[structure.chain[i]].id.trim()
        return `${residueName(structure.resNames[structure.resName[i]], structure.resSeq[i], ins)}${several && chain ? `\u00a0${chain}` : ''}`
      })
  }, [loose, list, structure])

  useEffect(() => {
    act.current = { leave: () => onEnd([]), show: () => onShow(loose), paused }
  })

  const hush = useCallback(() => {
    mic.current?.stop()
    mic.current = null
  }, [])
  const ask = useCallback(async () => {
    setEar('asking')
    try {
      const m = await listen()
      // Left, or put in the background, while the browser asked.
      if (gone.current || document.hidden) {
        m.stop()
        if (!gone.current) setEar('off')
        return
      }
      mic.current = m
      setEar('on')
      wake.current()
    } catch {
      if (!gone.current) setEar('refused')
    }
  }, [])

  useEffect(() => {
    const vp = viewport.current
    if (!vp) return
    gone.current = false
    const stage = root.current?.parentElement
    stage?.scrollIntoView({ block: 'nearest' })
    // The bar covers the foot of the stage: the molecule moves up if it reaches there. One drawn too small to see it
    // stir is brought closer, at what is blurred most.
    if (stage) {
      const view = vp.getView()
      const w = stage.clientWidth
      // With room for another line, when the names come.
      const free = stage.clientHeight - 20 - (root.current?.querySelector('.probe-bar')?.clientHeight ?? 0)
      const box = drawnBox(list, view.rotation)
      const top = stage.clientHeight / 2 - (box.maxY - view.pan[1]) * view.scale
      const foot = stage.clientHeight / 2 - (box.minY - view.pan[1]) * view.scale
      const scale = Math.max(view.scale, CLOSE)
      const lift = (stage.clientHeight - free) / 2
      if (scale > view.scale && loose.length) {
        const [right, up] = rotationRows(view.rotation)
        const along = (row: readonly number[]) => row[0] * list.position[loose[0] * 3] + row[1] * list.position[loose[0] * 3 + 1] + row[2] * list.position[loose[0] * 3 + 2]
        // Near the edge of the molecule, the view stays full of it.
        const keep = (v: number, lo: number, hi: number, half: number) => (hi - lo < 2 * half ? (lo + hi) / 2 : Math.min(hi - half, Math.max(lo + half, v)))
        vp.glide({ ...view, scale, pan: [keep(along(right), box.minX, box.maxX, w / 2 / scale), keep(along(up), box.minY, box.maxY, free / 2 / scale) - lift / scale] })
      } else if (foot > free) vp.glide({ ...view, pan: [view.pan[0], view.pan[1] - Math.min(foot - free + 12, Math.max(lift, top - 12)) / view.scale] })
    }
    const stir = new Stir(list, blur)
    const place = new Float32Array(list.count * 3)
    // With reduced motion nothing sways: the atoms leave their places as it warms, and go back as it cools.
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
    let meter = new BreathMeter()
    let heard: Microphone | null = null
    let warmth = 0
    let t = 0
    let last = 0
    let raf = 0
    let frames = 0
    let shown = false

    const frame = (now: number) => {
      const dt = Math.min(0.1, last ? (now - last) / 1000 : 0.016)
      last = now
      if (mic.current !== heard) {
        heard = mic.current
        meter = new BreathMeter()
      }
      const breath = act.current.paused ? 0 : Math.max(holding.current || now < pulse.current ? 1 : 0, heard ? meter.read(heard.level(), dt) : 0)
      const was = warmth
      warmth = warm(warmth, breath, dt)
      if (!calm.matches) t += dt
      if (warmth > 0) vp.stir(stir.at(warmth, t, place))
      else if (was > 0) vp.stir(null)
      if (gauge.current) gauge.current.style.transform = `scaleX(${warmth.toFixed(3)})`
      if (frames++ % 6 === 0 || !warmth) if (value.current) value.current.textContent = `${(stir.reach * warmth).toFixed(2)} Å`
      if (warmth > SEEN && !shown) {
        shown = true
        setSeen(true)
        act.current.show()
      }
      // Asleep at rest, unless it listens.
      raf = warmth > 0 || breath > 0 || heard ? requestAnimationFrame(frame) : 0
      if (!raf) last = 0
    }
    wake.current = () => {
      if (!raf) raf = requestAnimationFrame(frame)
    }

    const keys = (e: KeyboardEvent) => {
      if (act.current.paused || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') {
        e.preventDefault()
        act.current.leave()
      } else if (e.key === ' ' && !(e.target as HTMLElement).closest('button:not(.warmer)')) {
        e.preventDefault()
        holding.current = true
        wake.current()
      } else if (/^Arrow/.test(e.key)) {
        e.preventDefault()
        const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
        const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
        vp.nudge('turn', (dx * Math.PI) / 18, (dy * Math.PI) / 18)
      }
    }
    const release = (e: Event) => {
      if (!(e instanceof KeyboardEvent) || e.key === ' ') holding.current = false
    }
    // Out of sight, it doesn't listen: the microphone is let go, and asked for again by its button.
    const hidden = () => {
      holding.current = false
      if (!document.hidden || !mic.current) return
      hush()
      setEar('off')
    }
    window.addEventListener('keydown', keys, { capture: true })
    window.addEventListener('keyup', release)
    window.addEventListener('blur', release)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      gone.current = true
      cancelAnimationFrame(raf)
      wake.current = () => {}
      holding.current = false
      hush()
      vp.stir(null)
      window.removeEventListener('keydown', keys, { capture: true })
      window.removeEventListener('keyup', release)
      window.removeEventListener('blur', release)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [viewport, list, blur, loose, hush])

  const { kelvin = null, partial = false } = structure.crystal ?? {}
  const cold = kelvin ? `was measured at ${Math.round(kelvin - 273.15).toString().replace('-', '−')} °C, and its file` : 'is drawn still, but its file'
  const how = ear === 'on' ? 'Breathe out at the microphone, slowly.' : ear === 'refused' ? 'The microphone isn’t available, so hold the button, or Space, instead.' : 'Use your breath, or hold the button.'
  return (
    <div className="probe" ref={root}>
      <div className="probe-bar" role="group" aria-label="Breathe on the crystal">
        <div className="gauge" ref={gauge} aria-hidden="true" />
        <div className="probe-says">
          <p>
            {seen ? (
              <>
                <span className="muted">Most blurred residues drawn:</span> <b>{names.join(', ')}</b>
              </>
            ) : (
              <>
                This crystal {cold} says how widely each atom is blurred. {how}
              </>
            )}
          </p>
          <p className="muted">
            Atoms stir{' '}
            <span className="reach" ref={value}>
              0.00 Å
            </span>
            . {seen ? 'Blur can be motion or disorder.' : 'At most, as far as the file’s blur. Your breath sets no temperature.'}
            {partial && ' This file leaves out part of the blur (whole molecules moving), so the real one is wider.'}
            {seen && ear === 'refused' && ` ${how}`}
          </p>
          <p className="visually-hidden" aria-live="polite">
            {seen ? `Most blurred residues drawn: ${names.join(', ')}.` : ear === 'on' ? 'Listening.' : ear === 'refused' ? how : ''}
          </p>
        </div>
        <div className="inline">
          {ear !== 'on' && ear !== 'refused' && (
            <Button
              primary={!seen}
              tip="Use the microphone to hear how hard you breathe. Your browser asks first. Only the loudness is used, here on your device: nothing is recorded or sent."
              disabled={ear === 'asking'}
              disabledTip="Your browser is asking whether the page may use the microphone."
              onClick={() => void ask()}
            >
              Use my breath
            </Button>
          )}
          <button
            type="button"
            className="btn warmer"
            data-tip="Warm it without a microphone: hold this button, or the Space bar."
            onPointerDown={(e) => {
              if (e.button) return
              holding.current = true
              pressed.current = performance.now()
              wake.current()
            }}
            onClick={(e) => {
              if (e.detail && performance.now() - pressed.current > 300) return
              pulse.current = performance.now() + 900
              wake.current()
            }}
            onContextMenu={(e) => e.preventDefault()}
          >
            Hold to warm
          </button>
          <Button
            primary={seen}
            tip="End here, and highlight these residues, each with its callout. A wide blur can be motion, disorder, or a part the crystallographers could hardly see."
            disabled={!seen || !loose.length}
            disabledTip="Warm it first, to see what stirs."
            onClick={() => onEnd(loose)}
          >
            {seen ? `Highlight ${loose.length}` : 'Highlight'}
          </Button>
          <Button tip="Go back to the drawing as it was." keyHint="Esc" onClick={() => onEnd([])}>
            Leave
          </Button>
        </div>
      </div>
    </div>
  )
}
