import { describe, expect, it } from 'vitest'
import { LONGEST_PULL, PROBE_RADIUS, ProbeGround } from './probe'

const still = [0, 0, 0, 1] as const
const ground = (atoms: [number, number, number, number][]) =>
  new ProbeGround({ count: atoms.length, position: new Float32Array(atoms.flatMap((a) => a.slice(0, 3))), radius: new Float32Array(atoms.map((a) => a[3])) }, still)
const run = (g: ProbeGround, p: [number, number], hand: [number, number], frames = 300) => {
  for (let i = 0; i < frames; i++) p = g.step(p, hand)
  return p
}
// Two rows of atoms along y with a groove between them at x = 0.
const rows = ground([-8, -5, -2, 1, 4, 7].flatMap((y) => [-2.6, 2.6].map((x) => [x, y, 0, 1.6] as [number, number, number, number])))

describe('the water probe', () => {
  it('lies on an atom at the sum of the two radii, and nowhere beside it', () => {
    const g = ground([[0, 0, 5, 1.6]])
    expect(g.height(0, 0)).toBeCloseTo(5 + 1.6 + PROBE_RADIUS, 5)
    expect(g.height(3.1, 0)).toBeNull()
    expect(g.touched(0, 0)).toEqual([0])
  })
  it('never sinks into an atom, wherever it is pulled', () => {
    const at: [number, number, number, number][] = Array.from({ length: 80 }, (_, i) => [((i * 37) % 23) - 11, ((i * 53) % 19) - 9, ((i * 29) % 13) - 6, 1.5 + (i % 4) * 0.1])
    const g = ground(at)
    let p = g.landing([0, 0])!
    for (let i = 0; i < 400; i++) {
      p = g.step(p, [12 * Math.cos(i / 30), 10 * Math.sin(i / 17)])
      const h = g.height(...p)!
      for (const [x, y, z, r] of at) expect(Math.hypot(p[0] - x, p[1] - y, h - z) - r - PROBE_RADIUS).toBeGreaterThan(-1e-3)
    }
  })
  it('settles in a groove by itself, and touches both sides', () => {
    const p = run(rows, [0.9, 0], [0.9, 0])
    expect(Math.abs(p[0])).toBeLessThan(0.35)
    const sides = rows.touched(...p).map((i) => i % 2)
    expect(sides).toContain(0)
    expect(sides).toContain(1)
  })
  it('holds against a light pull across the groove, and gives way to a hard one', () => {
    expect(Math.abs(run(rows, [0, 0], [1, 0])[0])).toBeLessThan(0.6)
    expect(run(rows, [0, 0], [6, 0])[0]).toBeGreaterThan(2)
  })
  it('runs freely along the groove with the same light pull', () => {
    // Atoms a bond apart: the walls are close to even.
    const g = ground(Array.from({ length: 16 }, (_, k) => -12 + k * 1.5).flatMap((y) => [-2.6, 2.6].map((x) => [x, y, 0, 1.6] as [number, number, number, number])))
    let p: [number, number] = [0, -8]
    for (let i = 0; i < 400; i++) p = g.step(p, [p[0] + 1, p[1] + 1])
    expect(p[1]).toBeGreaterThan(0)
    expect(Math.abs(p[0])).toBeLessThan(0.6)
  })
  it('stays on the molecule when pulled past its edge', () => {
    const p = run(rows, [0, 0], [60, 0])
    expect(rows.height(...p)).not.toBeNull()
    expect(p[0]).toBeGreaterThan(3)
  })
  it('can always be pulled out: the longest pull beats the steepest slope', () => {
    // A single atom at the bottom of a shaft of taller ones.
    const shaft = ground([[0, 0, -6, 1.6], ...Array.from({ length: 10 }, (_, k): [number, number, number, number] => [4 * Math.cos((k * Math.PI) / 5), 4 * Math.sin((k * Math.PI) / 5), 0, 1.6])])
    expect(Math.hypot(...run(shaft, [0, 0], [LONGEST_PULL + 3, 0]))).toBeGreaterThan(3)
  })
  it('finds the nearest clump of chosen atoms, such as the ligand in front', () => {
    const g = ground([[0, 0, 0, 1.6], [10, 0, 5, 1.6], [12, 0, 4, 1.6], [-30, 0, 2, 1.6]])
    expect(g.nearest((i) => i > 0)).toEqual([11, 0])
    expect(g.nearest(() => false)).toBeNull()
  })
  it('lands on the nearest atom from outside', () => {
    expect(ground([[20, 0, 0, 1.6]]).landing([10, 0])![0]).toBeGreaterThan(16.9)
    // A long filament turned end-on: the probe was far out along it.
    expect(ground([[0, 0, 0, 1.6]]).landing([180, 0])).not.toBeNull()
  })
})
