// Residues the user picks out, drawn in a colour of their own and named by a callout (src/lib/callouts.ts draws
// those). A highlight names its residue as the file does: author chain, residue number and insertion code.
import { difference, hsvToRgb, type RGB } from './colour'
import { RULES } from './palette'
import type { Structure } from './structure'

export interface Highlight {
  /** The author chain id, residue number and insertion code, as the file writes them. */
  chain: string
  resSeq: number
  insCode: string
  /** The callout's text; empty for the residue's own name and number, such as "Tyr306". */
  label: string
  /** Hue in degrees. */
  hue: number
  callout: boolean
}

export type CalloutStyle = 'note' | 'balloon' | 'label'

export interface Emphasis {
  highlights: Highlight[]
  /** Pale every other atom, so the highlighted residues stand out. */
  mute: boolean
  style: CalloutStyle
}

export const DEFAULT_EMPHASIS: Emphasis = { highlights: [], mute: false, style: 'note' }

/**
 * Hues offered for highlights, in order: a red that stands apart from the pastel chains, then others. Each is at
 * least 25° from the ions' gold (48) and the ligands' green (120), which are as strong, so neither is mistaken for one.
 */
export const HIGHLIGHT_HUES = [2, 300, 190, 22, 265, 85]
/** Saturation of highlighted atoms: stronger than the chains' pastels, so they read at a glance. */
export const HIGHLIGHT_SATURATION = 0.85
/** Saturation of muted atoms, as a share of their own. */
export const MUTED = 0.3

export function residueKey(chain: string, resSeq: number, insCode: string): string {
  return `${chain}|${resSeq}|${insCode}`
}

const AMINO_ACIDS = new Set(['ALA', 'ARG', 'ASN', 'ASP', 'CYS', 'GLN', 'GLU', 'GLY', 'HIS', 'ILE', 'LEU', 'LYS', 'MET', 'PHE', 'PRO', 'SER', 'THR', 'TRP', 'TYR', 'VAL', 'SEC', 'PYL'])

/**
 * A residue's name and number as a scientist writes it: an amino acid in title case ("TYR", 306 → "Tyr306"), a
 * deoxynucleotide with a small d ("DA", 5 → "dA5"), and anything else as the file writes it ("G", "SEP", "PSU").
 */
export function residueName(resName: string, resSeq: number, insCode: string): string {
  const n = AMINO_ACIDS.has(resName) ? resName[0] + resName.slice(1).toLowerCase() : /^D[ACGTUI]$/.test(resName) ? `d${resName[1]}` : resName
  return `${n}${resSeq}${insCode}`
}

/** The highlight of each atom of the structure: its index in the list, or -1. */
export function highlightOfAtoms(s: Structure, highlights: Highlight[]): Int16Array {
  const out = new Int16Array(s.atomCount).fill(-1)
  if (!highlights.length) return out
  const index = new Map(highlights.map((h, k) => [residueKey(h.chain, h.resSeq, h.insCode), k]))
  for (let i = 0; i < s.atomCount; i++) {
    const ins = s.insCode[i] ? String.fromCharCode(s.insCode[i]) : ''
    const k = index.get(residueKey(s.chains[s.chain[i]].id, s.resSeq[i], ins))
    if (k !== undefined) out[i] = k
  }
  return out
}

/** Finds a residue by chain and number; the first atom of it, or -1. */
export function findResidue(s: Structure, chain: string, resSeq: number, insCode = ''): number {
  const code = insCode ? insCode.charCodeAt(0) : 0
  for (let i = 0; i < s.atomCount; i++) if (s.resSeq[i] === resSeq && s.insCode[i] === code && s.chains[s.chain[i]].id === chain) return i
  return -1
}

/** The highlight for the residue of atom `i`, with a hue not yet used. */
export function highlightFor(s: Structure, i: number, used: Highlight[], avoid: RGB[] = []): Highlight {
  const taken = new Set(used.map((h) => h.hue))
  const free = HIGHLIGHT_HUES.filter((h) => !taken.has(h))
  // A highlight has to stand out from what it sits on (its chain's colour, the ligands'), as an accent does.
  const apart = (h: number) => apartFrom(h, avoid)
  const hue = free.find((h) => apart(h) >= RULES.accent) ?? free.sort((x, y) => apart(y) - apart(x))[0] ?? HIGHLIGHT_HUES[used.length % HIGHLIGHT_HUES.length]
  return { chain: s.chains[s.chain[i]].id, resSeq: s.resSeq[i], insCode: s.insCode[i] ? String.fromCharCode(s.insCode[i]) : '', label: '', hue, callout: true }
}

/**
 * How far a highlight hue stands from the colours under it: the worse of normal and colour-blind vision, the
 * colour-blind one's lower rule allowed for, as in palette. Infinity with nothing to avoid.
 */
export function apartFrom(hue: number, avoid: RGB[]): number {
  return Math.min(
    Infinity,
    ...avoid.map((c) => {
      const d = difference(hsvToRgb(hue, HIGHLIGHT_SATURATION, 1), c)
      return Math.min(d.normal, d.colourBlind + 0.03)
    }),
  )
}

/** The next highlight hue after `hue` that stands apart from `avoid`, or simply the next if none does. */
export function nextHighlightHue(hue: number, avoid: RGB[]): number {
  const at = HIGHLIGHT_HUES.indexOf(hue)
  const order = HIGHLIGHT_HUES.map((_, k) => HIGHLIGHT_HUES[(at + 1 + k) % HIGHLIGHT_HUES.length]).filter((h) => h !== hue)
  return order.find((h) => apartFrom(h, avoid) >= RULES.accent) ?? order[0]
}

/** The highlight's text: its own label, else the residue's name and number. */
export function highlightLabel(s: Structure, h: Highlight): string {
  if (h.label.trim()) return h.label.trim()
  const i = findResidue(s, h.chain, h.resSeq, h.insCode)
  return i >= 0 ? residueName(s.resNames[s.resName[i]], h.resSeq, h.insCode) : `${h.chain} ${h.resSeq}${h.insCode}`
}
