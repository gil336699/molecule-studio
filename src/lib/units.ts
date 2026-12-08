// Sizes on paper and on screen. An export is set in px, mm or in; px and dpi turn into each other here.

export type Unit = 'px' | 'mm' | 'in'
export const UNITS: Unit[] = ['mm', 'in', 'px']
export const MM_PER_IN = 25.4
/** One ångström in millimetres. */
export const MM_PER_ANGSTROM = 1e-7

export function toPx(value: number, unit: Unit, dpi: number): number {
  if (unit === 'px') return value
  if (unit === 'in') return value * dpi
  return (value / MM_PER_IN) * dpi
}

export function fromPx(px: number, unit: Unit, dpi: number): number {
  if (unit === 'px') return px
  if (unit === 'in') return px / dpi
  return (px / dpi) * MM_PER_IN
}

/** Largest side, and largest area, a browser canvas can encode as PNG in Chrome, Safari and Firefox. */
export const MAX_SIDE = 16384
export const MAX_AREA = 16384 * 16384 / 2

/**
 * The drawing's scale as on an engineering drawing, image to object, for a print at `pxPerA` pixels per ångström
 * and `dpi`: 1 Å drawn as 2 mm is 20 000 000 : 1.
 */
export function drawingScale(pxPerA: number, dpi: number): number {
  const mmPerA = (pxPerA / dpi) * MM_PER_IN
  return mmPerA / MM_PER_ANGSTROM
}

/** "20 000 000 : 1", rounded to 2 significant figures, with thin spaces between thousands as on drawings. */
export function formatScale(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return '–'
  const digits = Math.floor(Math.log10(ratio))
  const rounded = Math.round(ratio / 10 ** (digits - 1)) * 10 ** (digits - 1)
  return `${groupThousands(Math.round(rounded))} : 1`
}

export function groupThousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

/** A length in Å as people write it: "52.3 Å", or nm from 100 Å up when asked. */
export function formatLength(angstrom: number, unit: 'A' | 'nm' = 'A'): string {
  if (unit === 'nm') {
    const nm = angstrom / 10
    return `${nm >= 100 ? nm.toFixed(0) : nm.toFixed(1)} nm`
  }
  return `${angstrom >= 1000 ? angstrom.toFixed(0) : angstrom.toFixed(1)} Å`
}

/** A round length for a scale bar: 1, 2 or 5 x 10^n that is no longer than `max`. */
export function niceLength(max: number): number {
  if (!(max > 0)) return 1
  const p = 10 ** Math.floor(Math.log10(max))
  for (const m of [5, 2, 1]) if (m * p <= max) return m * p
  return p
}
