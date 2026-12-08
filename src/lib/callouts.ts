// Callouts to the residues the user highlights (src/molecule/highlight.ts). Callouts follow
// technical drawing (ISO 128-2): a leader ends in a dot on the surface it points at, runs at a slant to a short
// level shoulder, and the note stands at the shoulder's end. A leader to a residue hidden behind others is dashed,
// as hidden lines are. A balloon puts a number at the leader's end and the names in the legend; a label stands on
// the residue itself.
import type { DrawList } from '../molecule/appearance'
import { highlightOfAtoms, residueName, type CalloutStyle, type Highlight } from '../molecule/highlight'
import type { Structure } from '../molecule/structure'
import { cutAway, rotationRows, type Box } from './marks'
import { measureText, SHEET, type Item } from './scene'

/** Where a callout points: a point on the residue, in Å in the view (x right, y up), and its text. */
export interface Anchor {
  x: number
  y: number
  /** The atom's radius, Å. */
  r: number
  /** The top of the residue round the anchor and its middle across, Å in the view: a label stands over them. */
  top: number
  middle: number
  /** Covered by other atoms nearer the viewer: the leader is dashed. */
  hidden: boolean
  label: string
  /** The balloon's number, from 1. */
  number: number
  hue: number
}

/**
 * The anchor of each highlight with a callout, for a view turned by `rotation`. Of the residue's atoms in the
 * drawing (in an assembly, in every copy) it takes the nearest one whose front is not covered by another atom, and
 * failing that the nearest one, marked hidden.
 */
export function calloutAnchors(s: Structure, list: DrawList, rotation: readonly [number, number, number, number], highlights: Highlight[]): Anchor[] {
  const shown = highlights.map((h, k) => ({ h, k })).filter(({ h }) => h.callout)
  if (!shown.length || !list.count) return []
  const [r0, r1, r2] = rotationRows(rotation)
  const n = list.count
  const vx = new Float32Array(n)
  const vy = new Float32Array(n)
  const vz = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const px = list.position[i * 3]
    const py = list.position[i * 3 + 1]
    const pz = list.position[i * 3 + 2]
    vx[i] = r0[0] * px + r0[1] * py + r0[2] * pz
    vy[i] = r1[0] * px + r1[1] * py + r1[2] * pz
    vz[i] = r2[0] * px + r2[1] * py + r2[2] * pz
  }
  const of = highlightOfAtoms(s, highlights)
  // What is drawn: under a cartoon, a residue is its piece of ribbon (on its CA) and its other atoms aren't there.
  const radius = list.rep?.reach ?? list.radius
  // Lipids the cutaway takes away cover nothing.
  const cut = cutAway(list, rotation)
  const anchors: Anchor[] = []
  shown.forEach(({ h, k }, order) => {
    const mine: number[] = []
    for (let i = 0; i < n; i++) if (of[list.atom[i]] === k && radius[i] > 0) mine.push(i)
    if (!mine.length) return
    // Nearest the viewer first (+z faces the viewer).
    mine.sort((a, b) => vz[b] + radius[b] - (vz[a] + radius[a]))
    const covered = (a: number) => {
      const front = vz[a] + radius[a]
      for (let i = 0; i < n; i++) {
        if (of[list.atom[i]] === k || (cut && cut[i]) || !radius[i]) continue
        const r = radius[i]
        const dx = vx[i] - vx[a]
        const dy = vy[i] - vy[a]
        const d2 = dx * dx + dy * dy
        if (d2 >= r * r) continue
        if (vz[i] + Math.sqrt(r * r - d2) > front) return true
      }
      return false
    }
    // Look at the nearest few: past those, a visible atom would be a poor pick anyway.
    const pick = mine.slice(0, 12).find((a) => !covered(a))
    const a = pick ?? mine[0]
    const first = list.atom[a]
    // The residue's own atoms near the anchor (one copy of it, in an assembly).
    let top = -Infinity
    let lo = Infinity
    let hi = -Infinity
    for (const i of mine) {
      if ((vx[i] - vx[a]) ** 2 + (vy[i] - vy[a]) ** 2 + (vz[i] - vz[a]) ** 2 > 144) continue
      top = Math.max(top, vy[i] + radius[i])
      lo = Math.min(lo, vx[i] - radius[i])
      hi = Math.max(hi, vx[i] + radius[i])
    }
    const name = residueName(s.resNames[s.resName[first]], s.resSeq[first], h.insCode)
    anchors.push({ x: vx[a], y: vy[a], r: radius[a], top, middle: (lo + hi) / 2, hidden: pick === undefined, label: h.label.trim() || name, number: order + 1, hue: h.hue })
  })
  return anchors
}

/** Sheet px between the molecule (or its height dimension) and a column of callouts. */
const GAP = 14
const SHOULDER = 10
const LINE = 18
const BALLOON = 9

function labelWidth(a: Anchor, style: CalloutStyle): number {
  return style === 'balloon' ? 2 * BALLOON : SHOULDER + 4 + measureText(a.label, 12, 'sans')
}

/** Which side of the molecule each callout goes: the side its anchor is nearer. */
function sideOf(a: Anchor, box: Box): 'left' | 'right' {
  return a.x < (box.minX + box.maxX) / 2 ? 'left' : 'right'
}

/** Sheet px a crop must keep beside the molecule for its callouts' columns. Labels need none. */
export function calloutRoom(anchors: Anchor[], box: Box, style: CalloutStyle): { left: number; right: number } {
  const room = { left: 0, right: 0 }
  if (style === 'label') return room
  for (const a of anchors) {
    const side = sideOf(a, box)
    room[side] = Math.max(room[side], GAP + labelWidth(a, style) + 4)
  }
  return room
}

/**
 * The callouts as drawing items, in the frame's px. `view` places Å on the frame; `dims` says the height dimension
 * stands to the molecule's right, so the right column stands beyond it.
 */
export function calloutItems(
  anchors: Anchor[],
  box: Box,
  view: { scale: number; pan: readonly [number, number] },
  width: number,
  height: number,
  u: number,
  style: CalloutStyle,
  dims: boolean,
  /** Sheet px left of the molecule already taken (by the membrane's planes): the left column stands beyond it. */
  leftRoom = 0,
): Item[] {
  const sx = (x: number) => width / 2 + (x - view.pan[0]) * view.scale
  const sy = (y: number) => height / 2 - (y - view.pan[1]) * view.scale
  const items: Item[] = []
  const ink = SHEET.ink
  const line = u
  if (style === 'label') {
    for (const a of anchors) {
      const x = sx(a.middle)
      const y = sy(a.top) - 5 * u
      items.push({ t: 'text', layer: 'Callouts', x, y, text: a.label, size: 12 * u, font: 'sans', weight: 600, color: ink, anchor: 'middle', halo: SHEET.mat, haloWidth: 3.5 * u })
    }
    return items
  }
  const left = sx(box.minX)
  const right = sx(box.maxX)
  const top = sy(box.maxY)
  const bottom = sy(box.minY)
  const mid = (top + bottom) / 2
  for (const side of ['left', 'right'] as const) {
    const dir = side === 'left' ? -1 : 1
    const elbow = side === 'left' ? left - (leftRoom + GAP) * u : right + ((dims ? 36 : 0) + GAP) * u
    // Each note at a slant from its anchor (about 27°, away from the middle), as leaders are drawn, then a line
    // apart from its neighbours, within the molecule's height.
    const want = (a: Anchor) => {
      const ay = sy(a.y)
      return ay + (ay < mid ? -1 : 1) * 0.5 * Math.abs(sx(a.x) - elbow)
    }
    const column = anchors.filter((a) => sideOf(a, box) === side).sort((p, q) => want(p) - want(q))
    if (!column.length) continue
    const ys = column.map((a) => Math.min(Math.max(want(a), top), bottom))
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + LINE * u)
    const over = ys[ys.length - 1] - Math.max(bottom, top + (ys.length - 1) * LINE * u)
    if (over > 0) for (let i = 0; i < ys.length; i++) ys[i] -= over
    for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], top + i * LINE * u)
    column.forEach((a, i) => {
      const ax = sx(a.x)
      const ay = sy(a.y)
      const ly = ys[i]
      const dash = a.hidden ? [4 * u, 3 * u] : undefined
      if (style === 'balloon') {
        const cx = elbow + dir * BALLOON * u
        const ang = Math.atan2(ay - ly, ax - cx)
        const ex = cx + Math.cos(ang) * BALLOON * u
        const ey = ly + Math.sin(ang) * BALLOON * u
        items.push(...leader(ax, ay, ex, ey, line, dash))
        items.push({ t: 'circle', layer: 'Callouts', cx, cy: ly, r: BALLOON * u, fill: SHEET.mat, stroke: ink, width: line })
        items.push({ t: 'text', layer: 'Callouts', x: cx, y: ly + 4 * u, text: String(a.number), size: 11 * u, font: 'sans', weight: 600, color: ink, anchor: 'middle' })
        return
      }
      const end = elbow + dir * SHOULDER * u
      items.push(...leader(ax, ay, elbow, ly, line, dash))
      items.push({ t: 'line', layer: 'Callouts', x1: elbow, y1: ly, x2: end, y2: ly, width: line, color: ink })
      items.push({ t: 'text', layer: 'Callouts', x: end + dir * 4 * u, y: ly + 4 * u, text: a.label, size: 12 * u, font: 'sans', color: ink, anchor: side === 'left' ? 'end' : 'start' })
    })
  }
  return items
}

/**
 * A leader from a surface: a white casing under the ink, so it reads over the molecule's own outlines, and the dot
 * ISO 128-2 gives a leader that ends on a surface, five line widths across.
 */
function leader(x1: number, y1: number, x2: number, y2: number, w: number, dash?: number[]): Item[] {
  return [
    { t: 'line', layer: 'Callouts', x1, y1, x2, y2, width: 3 * w, color: SHEET.mat },
    { t: 'circle', layer: 'Callouts', cx: x1, cy: y1, r: 3.5 * w, fill: SHEET.mat },
    { t: 'line', layer: 'Callouts', x1, y1, x2, y2, width: w, color: SHEET.ink, dash },
    { t: 'circle', layer: 'Callouts', cx: x1, cy: y1, r: 2.5 * w, fill: SHEET.ink },
  ]
}
