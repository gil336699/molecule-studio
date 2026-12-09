// The look, as a recipe of numbers. It follows David Goodsell's Illustrate (github.com/ccsb-scripps/Illustrate,
// Apache-2.0) term for term, but lengths that Illustrate counts in pixels (the shadow's rcone and grid) are stored in
// ångströms here, so the picture keeps its look when the view zooms. Illustrate's pixel scale for the conversion is
// REFERENCE_SCALE. The contour range Illustrate reads in ångströms and scales to pixels itself (illustrate.f).

/**
 * Pixels per ångström at which the reference picture (PDB-101's HDAC8/6/7 plate) was drawn before it was
 * halved for display. Measured 7 Dec 2026: Illustrate at 20 px/Å, halved, matched the plate's share of
 * outline pixels (5.0 % against 5.5 %); at 10 px/Å it drew twice as many (10.2 %).
 */
export const REFERENCE_SCALE = 20

export interface Recipe {
  /**
   * Which ink. 'drawing' is the line recipe of gil336699.github.io's 3D viewer: thin, even lines at steps in depth
   * (the Laplacian of depth) and at folds (a sudden change of facing), as in a technical drawing. 'illustrate' is
   * Illustrate's graded outlines, as in the Molecule of the Month pictures.
   */
  lines: 'drawing' | 'illustrate'
  ink: string
  /**
   * What fills the shapes: the molecule's colours, or white paper with the ink alone, as in Goodsell and Olson's
   * black and white illustrations (J Mol Graph 1992, 10:235), which draw outlines, contours and hatched shading.
   * Highlighted residues keep their colours either way.
   */
  fill: Fill
  /** The drawing lines. */
  drawing: {
    /** Depth step that inks a line, in Å (the Laplacian over one pixel's neighbours). */
    depth: number
    /** Fold that inks a line, as 1 - cos of the angle between neighbouring facings: 0.12 is about 28 degrees. */
    fold: number
    /**
     * Weight of the outside outline round the molecule, as a multiple of the other lines; 0 or 1 keeps one weight.
     * Technical illustrators make it about 2.5 times the inside lines (Kulkarni 2017; the usual pen pair, 0.35 mm
     * against 0.18 mm, is about 2),
     * and draw it outside the object, with round corners.
     */
    outline: number
    /** Weight of the lines between chains, as a multiple of the other lines; 0 draws them as folds. */
    chains: number
    /**
     * What the lines emphasise: a line round every atom (close-ups), round each residue (a whole protein) or round
     * each chain (a complex). Gil, 7 Dec 2026: all three are good; it depends on what the picture should show.
     */
    detail: Detail
    /** Inside one residue or chain, only depth steps larger than this are inked, in Å (overlaps, not folds). */
    deep: number
  }
  /** Lines where the surface steps in depth (Illustrate "contour outlines"). */
  contour: {
    on: boolean
    /** Summed depth steps at which a line starts to show (grey) and turns fully black. */
    low: number
    high: number
    /** Depth steps below `depthMin` count nothing, steps from `depthMax` up count fully. Å. */
    depthMin: number
    depthMax: number
  }
  /** Lines between chains, and round the whole molecule (Illustrate "subunit outlines"). */
  subunit: { on: boolean; low: number; high: number }
  /** Lines between residues whose numbers differ by more than `gap` (Illustrate "residue outlines"). */
  residue: { on: boolean; low: number; high: number; gap: number }
  /**
   * Weight of the inside lines in screen pixels (or image pixels in an export). 1 also draws Illustrate's
   * 5 x 5 pixel kernel on the image supersampled 2x, as in the reference.
   */
  lineWeight: number
  /**
   * Thin the lines where the parts drawn are too small to hold them (a big assembly, a far zoom, sticks), so the
   * ink never fills a drawing in; see render/lineWeights. Off keeps every weight as set.
   */
  lineFit: boolean
  /** Soft shadows cast down into crevices by atoms nearer the viewer (Illustrate "conical shadows"). */
  shadow: {
    on: boolean
    /** Darkening from each neighbour that casts a shadow (Illustrate pcone, 0.0023 for its 316-sample grid). */
    strength: number
    /** Steepness of the shadow cone: a neighbour r Å away shades only if it is more than cone x r Å higher. */
    cone: number
    /** How far round each point neighbours are looked at. Å. Illustrate: 50 px. */
    reach: number
    /** Steps lower than this cast no shadow, which removes tiny shadows between touching atoms. Å. */
    minRise: number
    /** The darkest a shadow may get, as a share of the full colour (Illustrate pshadowmax). */
    floor: number
  }
  /** Depth cueing: colour mixed toward the fog colour with depth. 1 = no fog. */
  fog: { front: number; back: number; color: string }
  background: string
}

export type Fill = 'colour' | 'white'
export const FILLS: Fill[] = ['colour', 'white']
export type Detail = 'atoms' | 'residues' | 'chains'
export const DETAILS: Detail[] = ['atoms', 'residues', 'chains']
export const DETAIL_NAMES: Record<Detail, string> = { atoms: 'Every atom', residues: 'Each residue', chains: 'Each chain' }
/** Overlap lines inside a residue or chain start at these depth gaps (wedge 2, cells E and D). */
export const DEEP_FOR: Record<Detail, number> = { atoms: 1.5, residues: 1.5, chains: 2.5 }

export type PresetId = 'drawing' | 'motm' | 'ink' | 'flat' | 'deep'

const GOODSELL_SHADOW: Recipe['shadow'] = {
  on: true,
  strength: 0.0023,
  cone: 2,
  reach: 50 / REFERENCE_SCALE,
  minRise: 1 / REFERENCE_SCALE,
  floor: 0.5,
}
const ILLUSTRATE_LINES = {
  contour: { on: true, low: 3, high: 10, depthMin: 0, depthMax: 5 },
  subunit: { on: true, low: 3, high: 10 },
  residue: { on: true, low: 3, high: 8, gap: 6000 },
}
const DRAWING: Recipe['drawing'] = { depth: 0.5, fold: 0.12, outline: 2.5, chains: 1.6, detail: 'residues', deep: 1.5 }
/** Illustrate's own outlines carry their weight in their grey ramps, so the extra weights stay off with them. */
const ONE_WEIGHT = { ...DRAWING, outline: 0, chains: 0 }
const NO_FOG = { front: 1, back: 1, color: '#ffffff' }

export const PRESETS: Record<PresetId, { name: string; tip: string; recipe: Recipe }> = {
  drawing: {
    name: 'Technical drawing',
    tip: 'Thin, even ink at every fold and outline, over Goodsell’s flat colours and soft crevice shadows.',
    recipe: { lines: 'drawing', ink: '#111111', fill: 'colour', drawing: DRAWING, ...ILLUSTRATE_LINES, lineWeight: 1, lineFit: true, shadow: GOODSELL_SHADOW, fog: NO_FOG, background: '#ffffff' },
  },
  motm: {
    name: 'Molecule of the Month',
    tip: 'Illustrate’s graded outlines, flat colours and soft crevice shadows, with settings measured on the PDB-101 HDAC picture.',
    recipe: { lines: 'illustrate', ink: '#000000', fill: 'colour', drawing: ONE_WEIGHT, ...ILLUSTRATE_LINES, lineWeight: 1, lineFit: true, shadow: GOODSELL_SHADOW, fog: NO_FOG, background: '#ffffff' },
  },
  ink: {
    name: 'Black and white',
    tip: 'Black ink alone on white: outlines round every atom and no colour, after Goodsell and Olson 1992 (without their hatched shading). Highlighted residues keep their colours.',
    recipe: {
      lines: 'illustrate',
      ink: '#000000',
      fill: 'white',
      drawing: ONE_WEIGHT,
      ...ILLUSTRATE_LINES,
      contour: { on: true, low: 3, high: 10, depthMin: 0, depthMax: 1 },
      lineWeight: 1,
      lineFit: true,
      shadow: { ...GOODSELL_SHADOW, on: false },
      fog: NO_FOG,
      background: '#ffffff',
    },
  },
  flat: {
    name: 'Flat silhouette',
    tip: 'Colour and one outline round the molecule only, for icons and small sizes.',
    recipe: {
      lines: 'illustrate',
      ink: '#000000',
      fill: 'colour',
      drawing: ONE_WEIGHT,
      ...ILLUSTRATE_LINES,
      // Only the silhouette: the residue outlines' gap draws the outside edge; no lines between chains.
      subunit: { ...ILLUSTRATE_LINES.subunit, on: false },
      contour: { on: true, low: 3, high: 10, depthMin: 0, depthMax: 1000 },
      lineWeight: 1,
      lineFit: true,
      shadow: { ...GOODSELL_SHADOW, on: false },
      fog: NO_FOG,
      background: '#ffffff',
    },
  },
  deep: {
    name: 'Deep shadows and fog',
    tip: 'Darker crevices and atoms that fade toward the back, for big complexes.',
    recipe: {
      lines: 'drawing',
      ink: '#111111',
      fill: 'colour',
      drawing: DRAWING,
      ...ILLUSTRATE_LINES,
      lineWeight: 1,
      lineFit: true,
      shadow: { ...GOODSELL_SHADOW, reach: 4, floor: 0.25 },
      fog: { front: 1, back: 0.55, color: '#ffffff' },
      background: '#ffffff',
    },
  },
}

export function cloneRecipe(r: Recipe): Recipe {
  return JSON.parse(JSON.stringify(r)) as Recipe
}

/** Illustrate samples shadows on a 5-pixel grid out to 50 pixels: 316 points, center left out. */
export const SHADOW_GRID = (() => {
  const points: [number, number][] = []
  for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) if ((i || j) && i * i + j * j <= 100) points.push([i, j])
  return points
})()

/** "#rrggbb" to 0..1 channels. */
export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  const v = m ? parseInt(m[1], 16) : 0xffffff
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]
}
