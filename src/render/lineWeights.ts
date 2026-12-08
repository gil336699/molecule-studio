// How heavy the lines are at the scale a molecule is drawn: plain arithmetic, kept apart from the renderer so it can
// be tested.
import type { Recipe } from '../illustrate/recipe'
import type { DrawList } from '../molecule/appearance'
import { REP_FEATURE } from '../molecule/representation'

export interface LineFit {
  /** 'fixed': the weights as set, at any scale. 'fit': as set, but never wider than a share of the thinnest part drawn. */
  mode: 'fixed' | 'fit'
  /** 'fit': the inside lines' most, as a share of the thinnest part's width on the image. */
  inside: number
  /** 'fit': the outside outline's and chain lines' most, the same way. */
  outline: number
}

/** The shares picked from the line weight wedges of 8 Dec 2026 (crambin to GroEL, spacefill to sticks). */
export const LINE_FIT: LineFit = { mode: 'fit', inside: 0.12, outline: 0.3 }

/**
 * Line weights in pixels of the image being drawn. A pen that suits a molecule drawn large swamps one drawn small:
 * at GroEL's size in a figure a stick is 3 px wide and a 2.5x outline 4 px each side of it. So, as a technical
 * illustrator drops detail the scale can't hold, 'fit' keeps the weights as set until a line would be wider than
 * `inside` (or `outline`) times the thinnest part's width; then it thins, and below half a pixel the inside lines
 * fade instead (`inside` < 1), while the outline round the whole keeps at least `lineStep`, the drawing's edge.
 *
 * `lineStep` is one screen pixel in pixels of the image (exports draw at several times the screen's size);
 * `featurePx` is the thinnest part's width in pixels of the image.
 */
export function lineWeights(r: Recipe, lineStep: number, featurePx: number, fit: LineFit) {
  let step = Math.max(0.5, r.lineWeight * lineStep)
  const outlineRatio = r.drawing.outline > 1 ? r.drawing.outline : 0
  let outline = outlineRatio ? (2 * outlineRatio - 1) * step : 0
  let chain = r.drawing.chains > 0 ? Math.min(3.5, r.drawing.chains * step) : 0
  let inside = 1
  if (fit.mode === 'fit') {
    // Illustrate's kernel looks two steps each way, the drawing's one, so at one weight its lines are twice as wide.
    const most = (fit.inside * featurePx) / (r.lines === 'illustrate' ? 2 : 1)
    if (step > most) {
      inside = Math.min(1, most / 0.5)
      step = Math.max(0.5, most)
    }
    const edge = fit.outline * featurePx
    outline = Math.max(Math.min(outline, edge), Math.min(outline, lineStep))
    chain = Math.min(chain, edge)
  }
  return { step, outline, chain, inside }
}

/** The thinnest part a draw list shows, Å: its representation's, or for spacefill its smallest atom's width. */
export function featureOf(list: Pick<DrawList, 'count' | 'radius' | 'rep'>): number {
  if (list.rep && list.rep.kind !== 'spacefill') return REP_FEATURE[list.rep.kind]
  let r = Infinity
  for (let i = 0; i < list.count; i++) if (list.radius[i] >= 1 && list.radius[i] < r) r = list.radius[i]
  return Number.isFinite(r) ? 2 * r : 3
}
