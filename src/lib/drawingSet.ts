// The drawing set: top, front, right side and axonometric views of the molecule on one sheet, at one scale, laid
// out in third-angle projection as on an engineering drawing. The top view sits over the front view and shares its
// left-right axis; the side view sits to the right and shares its up-down axis, so features line up across views.
import { viewRotation, type DrawingView } from '../molecule/axes'
import type { Membrane } from '../molecule/membrane'
import { drawnBox, fitBox, type Box, type Spheres } from './marks'
import { planesInView, type Planes } from './membraneMarks'

export interface SetCell {
  view: DrawingView
  number: number
  title: string
  /** The cell on the sheet, in output px. The picture fills it above the title band. */
  x: number
  y: number
  w: number
  h: number
  /** Height of the picture: the cell less its title band. */
  picture: number
  rotation: [number, number, number, number]
  pan: [number, number]
  box: Box
  /** The membrane's planes, when the view sees it level and edge-on. */
  planes: Planes | null
}

export const SET_TITLES: Record<DrawingView, string> = { top: 'Top', axo: 'Axonometric', front: 'Front', side: 'Right side' }

/**
 * Cells of the set in a frame of `width` x `height` output px; `u` is one sheet pixel in output px. `reserve` is
 * height kept free at the top of the top-right cell, in output px, for the legend: that view is fitted below it.
 */
export function layoutSet(
  list: Spheres & { membrane?: Membrane | null },
  axes: number[][],
  width: number,
  height: number,
  u: number,
  reserve = 0,
): { cells: SetCell[]; scale: number } {
  const order: DrawingView[] = ['top', 'axo', 'front', 'side']
  const titleBand = 30 * u
  const w = width / 2
  const h = height / 2
  const cells = order.map((view, k) => {
    const rotation = viewRotation(axes, view)
    const box = drawnBox(list, rotation)
    return {
      view,
      number: k + 1,
      title: SET_TITLES[view],
      x: (k % 2) * w,
      y: Math.floor(k / 2) * h,
      w,
      h,
      // At least a pixel, so a frame too small for the set draws nothing rather than failing.
      picture: Math.max(1, h - titleBand),
      rotation,
      pan: [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2] as [number, number],
      box,
      planes: planesInView(list.membrane, rotation),
    }
  })
  // One scale for all four: the one that fits the largest view, with room for its dimensions.
  const room = (c: SetCell) => (c.number === 2 ? Math.max(1, c.picture - reserve) : c.picture)
  const scale = Math.min(...cells.map((c) => fitBox(c.box, c.w, room(c), 0.62).scale))
  const front = cells.find((c) => c.view === 'front')!
  for (const c of cells) {
    if (c.view === 'top') c.pan = [front.pan[0], c.pan[1]]
    if (c.view === 'side') c.pan = [c.pan[0], front.pan[1]]
    // The top-right view, centred in what the legend leaves: the view's centre moves up by half the reserve.
    if (c.number === 2 && reserve > 0) c.pan = [c.pan[0], c.pan[1] + Math.min(reserve, c.picture - 1) / 2 / scale]
  }
  return { cells, scale }
}
