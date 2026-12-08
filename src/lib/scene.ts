// A flat list of things to draw on the exported sheet, in output pixels, with one painter for PNG (Canvas 2D) and
// one for SVG, so the two formats hold the same drawing. Each item names its layer; the SVG keeps them as named
// groups, which Illustrator, Inkscape and Affinity open as layers.

export type Layer = 'Background' | 'Molecule' | 'Colour' | 'Shadow' | 'Depth fade' | 'Lines' | 'Membrane' | 'Dimensions' | 'Callouts' | 'Scale bar' | 'View titles' | 'Legend' | 'Title block'
/** Bottom to top. Colour, Shadow, Depth fade and Lines are the molecule taken apart, for designers. */
export const LAYERS: Layer[] = ['Background', 'Molecule', 'Colour', 'Shadow', 'Depth fade', 'Lines', 'Membrane', 'Dimensions', 'Callouts', 'View titles', 'Scale bar', 'Legend', 'Title block']

export interface Picture {
  width: number
  height: number
  data: Uint8ClampedArray
}

export type Item =
  | { t: 'image'; layer: Layer; x: number; y: number; w: number; h: number; picture: Picture }
  | { t: 'line'; layer: Layer; x1: number; y1: number; x2: number; y2: number; width: number; color: string; dash?: number[] }
  | { t: 'rect'; layer: Layer; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; width?: number }
  | { t: 'circle'; layer: Layer; cx: number; cy: number; r: number; fill?: string; stroke?: string; width?: number }
  | {
      t: 'text'
      layer: Layer
      x: number
      y: number
      text: string
      size: number
      font: 'mono' | 'sans'
      weight?: number
      color: string
      anchor: 'start' | 'middle' | 'end'
      rotate?: number
      /** A ring of this colour round the letters, so they read over the molecule. */
      halo?: string
      haloWidth?: number
    }

export const FONTS = {
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  sans: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif',
}

/** The sheet's colours. The mat is white in light and dark mode, so the molecule's colours stay true. */
export const SHEET = { ink: '#111111', ink2: '#5c5c5c', red: '#b3261e', mat: '#ffffff', hair: '#d6d6d6' }

let measurer: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null
/** Width of a text in px, measured with the canvas the PNG is drawn on (SVG viewers come within a few per cent). */
export function measureText(text: string, size: number, font: 'mono' | 'sans', weight = 400): number {
  if (!measurer) {
    // Tests run without a canvas, and use the estimate below.
    measurer = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1).getContext('2d') : typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
  }
  if (!measurer) return text.length * size * 0.6
  measurer.font = `${weight} ${size}px ${FONTS[font]}`
  return measurer.measureText(text).width
}

export function paintCanvas(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, items: Item[]) {
  for (const layer of LAYERS) {
    for (const it of items) {
      if (it.layer !== layer) continue
      ctx.save()
      if (it.t === 'image') {
        const c = new OffscreenCanvas(it.picture.width, it.picture.height)
        c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(it.picture.data), it.picture.width, it.picture.height), 0, 0)
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(c, it.x, it.y, it.w, it.h)
      } else if (it.t === 'line') {
        ctx.strokeStyle = it.color
        ctx.lineWidth = it.width
        ctx.lineCap = 'butt'
        if (it.dash) ctx.setLineDash(it.dash)
        ctx.beginPath()
        ctx.moveTo(it.x1, it.y1)
        ctx.lineTo(it.x2, it.y2)
        ctx.stroke()
      } else if (it.t === 'rect') {
        if (it.fill) {
          ctx.fillStyle = it.fill
          ctx.fillRect(it.x, it.y, it.w, it.h)
        }
        if (it.stroke) {
          ctx.strokeStyle = it.stroke
          ctx.lineWidth = it.width ?? 1
          ctx.strokeRect(it.x, it.y, it.w, it.h)
        }
      } else if (it.t === 'circle') {
        ctx.beginPath()
        ctx.arc(it.cx, it.cy, it.r, 0, Math.PI * 2)
        if (it.fill) {
          ctx.fillStyle = it.fill
          ctx.fill()
        }
        if (it.stroke) {
          ctx.strokeStyle = it.stroke
          ctx.lineWidth = it.width ?? 1
          ctx.stroke()
        }
      } else {
        ctx.fillStyle = it.color
        ctx.font = `${it.weight ?? 400} ${it.size}px ${FONTS[it.font]}`
        ctx.textAlign = it.anchor === 'middle' ? 'center' : it.anchor === 'end' ? 'right' : 'left'
        ctx.textBaseline = 'alphabetic'
        ctx.translate(it.x, it.y)
        if (it.rotate) ctx.rotate((it.rotate * Math.PI) / 180)
        if (it.halo) {
          ctx.strokeStyle = it.halo
          ctx.lineWidth = it.haloWidth ?? it.size / 4
          ctx.lineJoin = 'round'
          ctx.strokeText(it.text, 0, 0)
        }
        ctx.fillText(it.text, 0, 0)
      }
      ctx.restore()
    }
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const n = (v: number) => +v.toFixed(2)

/**
 * The sheet as SVG. Pictures are embedded as PNG data URLs, from `pngOf`. `size` gives the printed width and height
 * ("180mm"), so layout programs open the file at its real size; the drawing itself is in pixels (the viewBox).
 */
export async function paintSvg(
  items: Item[],
  width: number,
  height: number,
  title: string,
  pngOf: (p: Picture) => Promise<string>,
  size?: { w: string; h: string },
): Promise<string> {
  const groups: string[] = []
  for (const layer of LAYERS) {
    const parts: string[] = []
    for (const it of items) {
      if (it.layer !== layer) continue
      if (it.t === 'image') {
        // Both forms of the link: older Illustrator and Affinity read only xlink:href.
        const url = await pngOf(it.picture)
        parts.push(`<image x="${n(it.x)}" y="${n(it.y)}" width="${n(it.w)}" height="${n(it.h)}" preserveAspectRatio="none" href="${url}" xlink:href="${url}"/>`)
      } else if (it.t === 'line') {
        const dash = it.dash ? ` stroke-dasharray="${it.dash.map(n).join(' ')}"` : ''
        parts.push(`<line x1="${n(it.x1)}" y1="${n(it.y1)}" x2="${n(it.x2)}" y2="${n(it.y2)}" stroke="${it.color}" stroke-width="${n(it.width)}"${dash}/>`)
      } else if (it.t === 'rect') {
        parts.push(
          `<rect x="${n(it.x)}" y="${n(it.y)}" width="${n(it.w)}" height="${n(it.h)}" fill="${it.fill ?? 'none'}"${it.stroke ? ` stroke="${it.stroke}" stroke-width="${n(it.width ?? 1)}"` : ''}/>`,
        )
      } else if (it.t === 'circle') {
        parts.push(
          `<circle cx="${n(it.cx)}" cy="${n(it.cy)}" r="${n(it.r)}" fill="${it.fill ?? 'none'}"${it.stroke ? ` stroke="${it.stroke}" stroke-width="${n(it.width ?? 1)}"` : ''}/>`,
        )
      } else {
        const rot = it.rotate ? ` transform="rotate(${it.rotate} ${n(it.x)} ${n(it.y)})"` : ''
        // The halo is a stroke under the fill (paint-order), which Illustrator and Affinity read as an outline.
        const halo = it.halo ? ` stroke="${it.halo}" stroke-width="${n(it.haloWidth ?? it.size / 4)}" stroke-linejoin="round" paint-order="stroke"` : ''
        parts.push(
          `<text x="${n(it.x)}" y="${n(it.y)}" font-family='${FONTS[it.font]}' font-size="${n(it.size)}"${it.weight && it.weight !== 400 ? ` font-weight="${it.weight}"` : ''} fill="${it.color}" text-anchor="${it.anchor}"${halo}${rot}>${esc(it.text)}</text>`,
        )
      }
    }
    if (parts.length) {
      const id = layer.replace(/\s+/g, '_')
      groups.push(`<g id="${id}" inkscape:groupmode="layer" inkscape:label="${layer}">\n${parts.join('\n')}\n</g>`)
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${size?.w ?? `${width}px`}" height="${size?.h ?? `${height}px`}" viewBox="0 0 ${width} ${height}">
<title>${esc(title)}</title>
${groups.join('\n')}
</svg>
`
}
