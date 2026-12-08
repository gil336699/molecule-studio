// Zone marks as on an ISO 5457 drawing sheet, from gil336699.github.io (src/lib/zones.ts, MIT, the same author).
// Fields are 50 mm long, counted outward from the centring marks in the middle of each edge; what is left over goes
// to the corner fields. Numbers run along the top and bottom, capital letters (without I and O) down the sides.

export const FIELD_MM = 50
/** The browser's nominal millimetre: 96 CSS px per inch. */
export const NOMINAL_PX_PER_MM = 96 / 25.4

export function fieldEdges(length: number, field = FIELD_MM): number[] {
  if (!(length > 0) || !(field > 0)) return []
  const half = length / 2
  const perHalf = Math.max(1, Math.round(half / field))
  const edges = [0]
  for (let k = perHalf - 1; k >= 1; k--) edges.push(half - k * field)
  edges.push(half)
  for (let k = 1; k < perHalf; k++) edges.push(half + k * field)
  edges.push(length)
  return edges
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

export function zoneLetter(index: number): string {
  const n = LETTERS.length
  return (LETTERS[index % n] ?? 'A').repeat(Math.floor(index / n) + 1)
}
