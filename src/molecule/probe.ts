// A water molecule moved over the drawing by hand. It lies on the atoms as seen from the viewer's side, and a hand
// pulls it as if by a thread: it runs down slopes by itself, and settles in a groove until it is pulled hard enough
// to climb out. The hand feels the molecule's shape as the lag of the probe (pseudo-haptics: Lécuyer, Burkhardt and
// Etienne 2004). The probe is the molecular surface's own: a sphere 1.4 Å in radius (Richards 1977; Connolly 1983).
import { cutAway, rotationRows, type Spheres } from '../lib/marks'

export const PROBE_RADIUS = 1.4
/** An atom counts as touched within this gap, Å: the probe never settles to the last digit. */
const TOUCH = 0.35
/** Half the span over which a slope is measured, Å; it rounds the sharp crease between two atoms. */
const SPAN = 0.2
/** How hard slopes push against the hand: a slope of 1 holds against a pull of this many Å. */
const WEIGHT = 1.8
const STEEPEST = 2.5
/** The thread is no longer than this, so any groove can be left (WEIGHT × STEEPEST is less). */
export const LONGEST_PULL = 7
const CELL = 3.5

type Point = [number, number]

export class ProbeGround {
  private readonly x: Float32Array
  private readonly y: Float32Array
  private readonly z: Float32Array
  /** Atom radius plus the probe's: how far the probe's middle stays from the atom's. */
  private readonly reach: Float32Array
  private readonly cells = new Map<number, number[]>()
  /** The atoms' middle in the view, Å. */
  readonly middle: Point

  /** The drawn spheres of `l`, turned into the view. */
  constructor(l: Spheres, rotation: readonly [number, number, number, number]) {
    const rows = rotationRows(rotation)
    const n = l.count
    const at = (r: number[]) => {
      const out = new Float32Array(n)
      for (let i = 0; i < n; i++) out[i] = r[0] * l.position[i * 3] + r[1] * l.position[i * 3 + 1] + r[2] * l.position[i * 3 + 2]
      return out
    }
    this.x = at(rows[0])
    this.y = at(rows[1])
    this.z = at(rows[2])
    this.reach = l.radius.slice(0, n).map((r) => r + PROBE_RADIUS)
    const gone = cutAway(l, rotation)
    let sx = 0
    let sy = 0
    for (let i = 0; i < n; i++) {
      sx += this.x[i]
      sy += this.y[i]
      if (gone?.[i]) continue
      const r = this.reach[i]
      for (let a = Math.floor((this.x[i] - r) / CELL); a <= Math.floor((this.x[i] + r) / CELL); a++)
        for (let b = Math.floor((this.y[i] - r) / CELL); b <= Math.floor((this.y[i] + r) / CELL); b++) {
          const k = key(a, b)
          const c = this.cells.get(k)
          if (c) c.push(i)
          else this.cells.set(k, [i])
        }
    }
    this.middle = [sx / Math.max(1, n), sy / Math.max(1, n)]
  }

  /** The middle, in the view, of the clump of chosen spheres nearest the viewer; null if none is chosen. */
  nearest(chosen: (sphere: number) => boolean): Point | null {
    let top = -1
    const all: number[] = []
    for (let i = 0; i < this.z.length; i++) {
      if (!chosen(i)) continue
      all.push(i)
      if (top < 0 || this.z[i] > this.z[top]) top = i
    }
    if (top < 0) return null
    const clump = all.filter((i) => Math.hypot(this.x[i] - this.x[top], this.y[i] - this.y[top], this.z[i] - this.z[top]) < 12)
    return [clump.reduce((s, i) => s + this.x[i], 0) / clump.length, clump.reduce((s, i) => s + this.y[i], 0) / clump.length]
  }

  private near(x: number, y: number): number[] {
    return this.cells.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) ?? []
  }

  /** How near the viewer the probe's middle lies at a point of the view, or null beside the molecule. */
  height(x: number, y: number): number | null {
    let best = -Infinity
    for (const i of this.near(x, y)) {
      const d2 = this.reach[i] ** 2 - (x - this.x[i]) ** 2 - (y - this.y[i]) ** 2
      if (d2 >= 0) best = Math.max(best, this.z[i] + Math.sqrt(d2))
    }
    return best === -Infinity ? null : best
  }

  /** The spheres the probe touches there. */
  touched(x: number, y: number): number[] {
    const h = this.height(x, y)
    if (h === null) return []
    return this.near(x, y).filter((i) => Math.hypot(x - this.x[i], y - this.y[i], h - this.z[i]) - this.reach[i] < TOUCH)
  }

  /** The point nearest `p` where the probe lies on something, looking outward in rings; null if there is none near. */
  landing(p: Point): Point | null {
    for (let r = 0; r < 240; r += 1.5) {
      const n = r ? Math.ceil(r * 4) : 1
      for (let k = 0; k < n; k++) {
        const q: Point = [p[0] + r * Math.cos((k / n) * 2 * Math.PI), p[1] + r * Math.sin((k / n) * 2 * Math.PI)]
        if (this.height(...q) !== null) return q
      }
    }
    return null
  }

  /** Moves the probe for one frame, pulled toward `hand`. At the molecule's edge it stays on. */
  step(p: Point, hand: Point): Point {
    let [x, y] = p
    for (let k = 0; k < 8; k++) {
      let fx = hand[0] - x
      let fy = hand[1] - y
      const pull = Math.hypot(fx, fy)
      if (pull > LONGEST_PULL) {
        fx *= LONGEST_PULL / pull
        fy *= LONGEST_PULL / pull
      }
      const here = this.height(x, y)
      if (here === null) return [x, y]
      const h = (a: number, b: number) => this.height(a, b) ?? here
      let gx = (h(x + SPAN, y) - h(x - SPAN, y)) / (2 * SPAN)
      let gy = (h(x, y + SPAN) - h(x, y - SPAN)) / (2 * SPAN)
      const g = Math.hypot(gx, gy)
      if (g > STEEPEST) {
        gx *= STEEPEST / g
        gy *= STEEPEST / g
      }
      const dx = (fx - WEIGHT * gx) * 0.03
      const dy = (fy - WEIGHT * gy) * 0.03
      if (this.height(x + dx, y + dy) !== null) {
        x += dx
        y += dy
      } else if (this.height(x + dx, y) !== null) x += dx
      else if (this.height(x, y + dy) !== null) y += dy
      else break
    }
    return [x, y]
  }
}

const key = (a: number, b: number) => a * 100003 + b
