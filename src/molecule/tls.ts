// The movement of whole molecules (TLS: translation, libration and screw), which some refinement programs keep apart
// from the atoms' B-factors. A file marked "likely residual" gives each atom only what is left over; the rest is here.
// The mean square displacement of an atom at r from a group's origin is the trace of T + A L Aᵀ + A S + Sᵀ Aᵀ, over
// three, where A r turns a small rotation into a shift (Schomaker and Trueblood 1968; Winn, Isupov and Murshudov 2001).

/** One group: where it turns about, its tensors by rows (T in Å², L in degrees², S in Å degrees), and its residues. */
export interface TlsGroup {
  origin: number[]
  t: number[]
  l: number[]
  s: number[]
  ranges: { chain: string; start: number; end: number }[]
}

const DEG = Math.PI / 180

/** What a group's movement adds to the B-factor of an atom at x, y, z, Å². */
export function tlsB(g: TlsGroup, x: number, y: number, z: number): number {
  const [X, Y, Z] = [x - g.origin[0], y - g.origin[1], z - g.origin[2]]
  const { t, l, s } = g
  const turn = l[0] * (Y * Y + Z * Z) + l[4] * (X * X + Z * Z) + l[8] * (X * X + Y * Y) - 2 * (l[1] * X * Y + l[2] * X * Z + l[5] * Y * Z)
  const screw = X * (s[7] - s[5]) + Y * (s[2] - s[6]) + Z * (s[3] - s[1])
  return ((8 * Math.PI ** 2) / 3) * (t[0] + t[4] + t[8] + turn * DEG * DEG + 2 * screw * DEG)
}

interface Atoms {
  count: number
  x: Float32Array
  y: Float32Array
  z: Float32Array
  chain: Uint16Array
  resSeq: Int32Array
  blur: Float32Array
}

/** Adds the groups' movement to the atoms in their ranges; says what share of the atoms `counts` picks were in one. */
export function addTls(atoms: Atoms, chainIds: readonly string[], groups: TlsGroup[], counts: (i: number) => boolean): number {
  const byChain = chainIds.map((id) => groups.flatMap((g) => g.ranges.filter((r) => r.chain === id).map((r) => ({ ...r, g }))))
  let inside = 0
  let all = 0
  for (let i = 0; i < atoms.count; i++) {
    const r = byChain[atoms.chain[i]].find((q) => atoms.resSeq[i] >= q.start && atoms.resSeq[i] <= q.end)
    if (counts(i)) {
      all++
      if (r) inside++
    }
    if (r) atoms.blur[i] = Math.max(0, atoms.blur[i] + tlsB(r.g, atoms.x[i], atoms.y[i], atoms.z[i]))
  }
  return all ? inside / all : 0
}
