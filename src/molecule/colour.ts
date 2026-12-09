// Colour science for the colour system: how far apart two colours look, in normal vision, to readers with red-green
// colour blindness, and in a grayscale print.
//
// Differences are in OKLab (Ottosson 2020), where 0.02 is about one just noticeable difference (CSS Color 4).
// Colour blindness is simulated at full severity after Machado, Oliveira and Fernandes 2009, on linear RGB.

export type RGB = [number, number, number]
export type Vision = 'normal' | 'deutan' | 'protan'

export function hsvToRgb(h: number, s: number, v: number): RGB {
  const hh = (((h % 360) + 360) % 360) / 60
  const c = v * s
  const x = c * (1 - Math.abs((hh % 2) - 1))
  const m = v - c
  const [r, g, b] = hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x]
  return [r + m, g + m, b + m]
}

/** Hue in degrees, as HSV gives it (0 for greys). */
export function hueOf([r, g, b]: RGB): number {
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  if (mx === mn) return 0
  const h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4
  return (h * 60 + 360) % 360
}

export const toHex = (rgb: RGB) => '#' + rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055)

function oklabOfLinear([r, g, b]: RGB): RGB {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}

/** OKLab of an sRGB colour (channels 0 to 1). */
export const oklab = (rgb: RGB): RGB => oklabOfLinear(rgb.map(toLinear) as RGB)

/** Machado, Oliveira and Fernandes 2009, severity 1: deuteranopia and protanopia, on linear RGB. */
export const MACHADO: Record<Exclude<Vision, 'normal'>, number[][]> = {
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
}

/** The colour as a reader with that vision sees it. */
export function simulate(rgb: RGB, vision: Vision): RGB {
  if (vision === 'normal') return rgb
  const l = rgb.map(toLinear)
  return MACHADO[vision].map((row) => toSrgb(Math.min(1, Math.max(0, row[0] * l[0] + row[1] * l[1] + row[2] * l[2])))) as RGB
}

export interface Difference {
  normal: number
  /** The smaller of the deuteranopia and protanopia differences. */
  colourBlind: number
  /** Lightness alone: what is left in a grayscale print. */
  gray: number
}

const dist = (p: RGB, q: RGB) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])

/**
 * A colour's OKLab as seen in normal vision and with deuteranopia and protanopia, kept by colour: the colour system
 * compares a few dozen colours tens of thousands of times when it solves a large complex.
 */
const seen = new Map<number, [RGB, RGB, RGB]>()
function seenOf(c: RGB): [RGB, RGB, RGB] {
  // Channels to 1/10000 (a hundredth of a step of 8-bit colour), 0 to 10000 each, packed in one number.
  const key = (Math.round(c[0] * 1e4) * 10001 + Math.round(c[1] * 1e4)) * 10001 + Math.round(c[2] * 1e4)
  let v = seen.get(key)
  if (!v) {
    if (seen.size > 4096) seen.clear()
    v = [oklab(c), oklab(simulate(c, 'deutan')), oklab(simulate(c, 'protan'))]
    seen.set(key, v)
  }
  return v
}

export function difference(a: RGB, b: RGB): Difference {
  const [pa, da, qa] = seenOf(a)
  const [pb, db, qb] = seenOf(b)
  return { normal: dist(pa, pb), colourBlind: Math.min(dist(da, db), dist(qa, qb)), gray: Math.abs(pa[0] - pb[0]) }
}

/** How the drawing is previewed on screen: as drawn, as a reader with deuteranopia sees it, or in grayscale. */
export type SeeAs = 'drawn' | 'deutan' | 'gray'

/**
 * An SVG feColorMatrix for a preview, in linear RGB (the filter's default colour space), where Machado's matrices
 * apply. Grayscale is the relative luminance (Rec. 709 weights), as a grayscale print keeps it.
 */
export function seeAsMatrix(v: Exclude<SeeAs, 'drawn'>): string {
  const rows = v === 'gray' ? [0, 1, 2].map(() => [0.2126, 0.7152, 0.0722]) : MACHADO.deutan
  return [...rows.map((r) => [...r, 0, 0]), [0, 0, 0, 1, 0]].map((r) => r.join(' ')).join('  ')
}
