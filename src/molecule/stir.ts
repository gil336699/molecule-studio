// How far the atoms of a crystal structure stir about the places they are drawn at. The size of it is the file's: a
// B-factor is 8π² times the mean square displacement along any one direction, so an atom of B 30 strays 0.6 Å each
// way. It counts every blur of the crystal, disorder as well as motion. Which way an atom goes, and when, the file
// doesn't say: here, long waves run through the molecule, so neighbours go together. It is a picture, not a simulation.
import type { DrawList } from './appearance'
import { KIND, type Structure } from './structure'

/** B-factors above this are an atom that wasn't seen rather than one that moved so far. */
const HIGHEST = 300
/** Waves to an axis. With amplitude √(2/3) each, their sum has a mean square of 1. */
const WAVES = 3
const AMPLITUDE = Math.sqrt(2 / WAVES)
const N = 3 * WAVES

/** An atom's root mean square displacement along one direction, Å, from its B-factor, Å². */
export function strayOf(b: number): number {
  return b > 0 ? Math.sqrt(Math.min(b, HIGHEST) / (8 * Math.PI * Math.PI)) : 0
}

export class Stir {
  /** How far the atoms drawn are from their places at full warmth, root mean square in space, Å. */
  readonly reach: number
  private readonly rest: Float32Array
  private readonly stray: Float32Array
  /** Cosine and sine of each wave's phase at each atom, so that a moment costs no more than a few products an atom. */
  private readonly cos: Float32Array
  private readonly sin: Float32Array
  private readonly speed: number[] = []

  constructor(list: DrawList, blur: Float32Array) {
    const n = list.count
    this.rest = list.position
    this.stray = new Float32Array(n)
    this.cos = new Float32Array(n * N)
    this.sin = new Float32Array(n * N)
    const waves: { q: [number, number, number]; phase: number }[] = []
    for (let k = 0; k < N; k++) {
      // Directions spread over the sphere (a golden-angle spiral); 18 to 46 Å long, a turn in 1.4 to 3.1 s.
      const z = 1 - (2 * k + 1) / N
      const a = k * 2.39996
      const r = Math.sqrt(1 - z * z)
      const q = (2 * Math.PI) / (18 + 3.5 * ((k * 5) % N))
      waves.push({ q: [q * r * Math.cos(a), q * r * Math.sin(a), q * z], phase: k * 1.7 })
      this.speed.push((2 * Math.PI) / (1.4 + 0.21 * ((k * 4) % N)))
    }
    let sum = 0
    for (let i = 0; i < n; i++) {
      const s = strayOf(blur[list.atom[i]])
      this.stray[i] = s
      sum += s * s
      for (let k = 0; k < N; k++) {
        const { q, phase } = waves[k]
        const p = q[0] * list.position[i * 3] + q[1] * list.position[i * 3 + 1] + q[2] * list.position[i * 3 + 2] + phase
        this.cos[i * N + k] = Math.cos(p)
        this.sin[i * N + k] = Math.sin(p)
      }
    }
    this.reach = n ? Math.sqrt((3 * sum) / n) : 0
  }

  /** Where the atoms are at `t` seconds, at a warmth from 0 (as drawn) to 1 (as far as the file says), into `out`. */
  at(warmth: number, t: number, out: Float32Array): Float32Array {
    const { rest, stray, cos, sin } = this
    const c = this.speed.map((w) => Math.cos(w * t) * AMPLITUDE * warmth)
    const s = this.speed.map((w) => Math.sin(w * t) * AMPLITUDE * warmth)
    for (let i = 0, j = 0, k = 0; i < stray.length; i++) {
      for (let axis = 0; axis < 3; axis++, j++) {
        let u = 0
        for (let end = k + WAVES; k < end; k++) u += cos[k] * c[k % N] - sin[k] * s[k % N]
        out[j] = rest[j] + stray[i] * u
      }
    }
    return out
  }
}

/** The residues drawn whose atoms the crystal blurs most, widest first: one sphere of each, `n` at most. */
export function loosest(s: Structure, list: DrawList, blur: Float32Array, n: number): number[] {
  const found = new Map<number, { sphere: number; sum: number; atoms: number }>()
  for (let j = 0; j < list.count; j++) {
    const i = list.atom[j]
    // An assembly's copies are one residue of the file.
    if (s.kind[i] > KIND.nucleic || list.copy[j] > 0) continue
    const r = found.get(s.residue[i])
    if (r) {
      r.sum += blur[i]
      r.atoms++
    } else found.set(s.residue[i], { sphere: j, sum: blur[i], atoms: 1 })
  }
  return [...found.values()]
    .filter((r) => r.sum > 0)
    .sort((a, b) => b.sum / b.atoms - a.sum / a.atoms)
    .slice(0, n)
    .map((r) => r.sphere)
}

/** Why a molecule can't be stirred, or '' if it can. */
export function whyStill(s: Structure, list: DrawList | null): string {
  if (!list?.count) return 'Nothing is drawn, so there is nothing to stir.'
  if (!s.crystal) return 'This needs a crystal structure, whose file says how widely each atom is blurred. This file is from another method, or doesn’t say.'
  if (!s.blur) return 'This crystal structure’s file gives every atom the same blur (its B-factor), so it can’t say which parts are blurred most.'
  if (list.count > MOST_SPHERES) return `This draws more than ${MOST_SPHERES.toLocaleString('en-US')} atoms, too many to move at once. Show fewer chains, or one copy.`
  if (!list.atom.some((i) => s.kind[i] <= KIND.nucleic)) return 'No protein or nucleic acid is drawn. Show one to see which parts are blurred most.'
  return ''
}
/** More than this and a picture takes too long to follow a breath. */
export const MOST_SPHERES = 250_000
