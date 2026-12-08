// What an export is for, and the sizes each use asks for. Choosing a use sets the size, the file and the marks to
// suit; choosing a size sets the shape, width, height, resolution and file. Every value can still be changed after.
//
// Sources, checked 2026-12-07:
// - Elsevier, graphical abstracts: at least 1328 x 531 px (w x h) at 300 dpi or more, shown in a 500 x 200 px box; TIFF, EPS, PDF
//   or MS Office files. https://www.elsevier.com/researcher/author/tools-and-resources/graphical-abstract
// - Cell Press, graphical abstracts: 1200 x 1200 px at 300 dpi; TIFF, PDF or JPG.
//   https://www.cell.com/pb/assets/raw/shared/figureguidelines/GA_guide.pdf
// - Elsevier, artwork: 300 dpi for halftones, 500 dpi for combination art (pictures with lines and lettering),
//   1000 dpi for line art; TIFF or JPEG. https://www.elsevier.com/about/policies-and-standards/author/artwork-and-media-instructions/artwork-types
// Column widths differ by journal, from about 85 to 90 mm for one column and 170 to 190 mm for two.
import type { ExportOptions, Purpose, SheetOptions } from './project'

export interface UseInfo {
  id: Purpose
  label: string
  tip: string
  /** The marks this use sets: every one, so a use looks the same whichever was chosen before. */
  marks: Partial<SheetOptions>
}

export const USES: UseInfo[] = [
  {
    id: 'paper',
    label: 'Paper figure',
    tip: 'A figure for a journal: cropped close round the molecule at a column width, 600 dpi TIFF on white, with a scale bar and legend. Elsevier asks for at least 500 dpi for pictures with lines and lettering.',
    marks: { dimensions: true, scaleBar: true, legend: true, titleBlock: false },
  },
  {
    id: 'abstract',
    label: 'Abstract or slide',
    tip: 'A graphical abstract or a slide: a fixed shape in pixels. Frame the molecule in the box on the drawing; F fits it.',
    marks: { dimensions: false, scaleBar: false, legend: false, titleBlock: false },
  },
  {
    id: 'asset',
    label: 'Design asset',
    tip: 'For illustration and layout work: the molecule alone, cut out on a clear background, large; or an SVG with its colour, shadow, depth fade and lines on separate layers.',
    marks: { dimensions: false, scaleBar: false, legend: false, titleBlock: false },
  },
  {
    id: 'sheet',
    label: 'Drawing sheet',
    tip: 'A technical drawing to print or pin up: A4 or A3 landscape, with dimensions, scale bar, legend and the title block.',
    marks: { dimensions: true, scaleBar: true, legend: true, titleBlock: true },
  },
]

export interface SizePreset {
  id: string
  use: Purpose
  label: string
  tip: string
  options: Pick<ExportOptions, 'shape' | 'unit' | 'width' | 'height' | 'dpi' | 'format' | 'transparent' | 'layers'> & { lettering?: number }
}

// Lettering of 7 pt: inside the 5 to 8 pt that journals ask for at the printed size.
const print = { unit: 'mm', dpi: 600, format: 'tiff', transparent: false, layers: false, lettering: 7 } as const

export const SIZES: SizePreset[] = [
  { id: 'col1', use: 'paper', label: 'One column, 85 mm', tip: 'About one journal column wide. Journals differ: check your journal’s guide.', options: { ...print, shape: 'molecule', width: 85, height: 60 } },
  { id: 'col15', use: 'paper', label: 'One and a half columns, 120 mm', tip: 'About one and a half journal columns wide.', options: { ...print, shape: 'molecule', width: 120, height: 85 } },
  { id: 'col2', use: 'paper', label: 'Two columns, 180 mm', tip: 'About the full width of a journal page.', options: { ...print, shape: 'molecule', width: 180, height: 120 } },
  {
    id: 'elsevier',
    use: 'abstract',
    label: 'Elsevier abstract, 1328 × 531 px',
    tip: 'Elsevier’s graphical abstract: at least 1328 × 531 px at 300 dpi, as TIFF.',
    options: { shape: 'fixed', unit: 'px', width: 1328, height: 531, dpi: 300, format: 'tiff', transparent: false, layers: false },
  },
  {
    id: 'cell',
    use: 'abstract',
    label: 'Cell Press abstract, 1200 × 1200 px',
    tip: 'Cell Press’s graphical abstract: 1200 × 1200 px at 300 dpi, as TIFF.',
    options: { shape: 'fixed', unit: 'px', width: 1200, height: 1200, dpi: 300, format: 'tiff', transparent: false, layers: false },
  },
  {
    id: 'slide',
    use: 'abstract',
    label: 'Slide 16:9, 1920 × 1080 px',
    tip: 'A full slide in PowerPoint, Keynote or Google Slides, as PNG.',
    options: { shape: 'fixed', unit: 'px', width: 1920, height: 1080, dpi: 144, format: 'png', transparent: false, layers: false },
  },
  {
    id: 'cut2k',
    use: 'asset',
    label: 'Cut-out, 2000 px wide',
    tip: 'The molecule alone as PNG on a clear background, for slides and layouts.',
    options: { shape: 'molecule', unit: 'px', width: 2000, height: 2000, dpi: 300, format: 'png', transparent: true, layers: false },
  },
  {
    id: 'cut6k',
    use: 'asset',
    label: 'Cut-out, 6000 px wide',
    tip: 'The molecule alone as PNG on a clear background, large enough for a poster or a print at 20 inches and 300 dpi.',
    options: { shape: 'molecule', unit: 'px', width: 6000, height: 6000, dpi: 300, format: 'png', transparent: true, layers: false },
  },
  {
    id: 'layers',
    use: 'asset',
    label: 'Layered SVG, 4000 px wide',
    tip: 'An SVG for Illustrator, Affinity or Inkscape: the molecule’s colour, shadow, depth fade and lines as four pictures on their own layers, which stack back into the drawing.',
    options: { shape: 'molecule', unit: 'px', width: 4000, height: 4000, dpi: 300, format: 'svg', transparent: true, layers: true },
  },
  {
    id: 'a4',
    use: 'sheet',
    label: 'A4 landscape, 297 × 210 mm',
    tip: 'ISO A4 landscape at 300 dpi.',
    options: { shape: 'fixed', unit: 'mm', width: 297, height: 210, dpi: 300, format: 'png', transparent: false, layers: false, lettering: 9 },
  },
  {
    id: 'a3',
    use: 'sheet',
    label: 'A3 landscape, 420 × 297 mm',
    tip: 'ISO A3 landscape at 300 dpi.',
    options: { shape: 'fixed', unit: 'mm', width: 420, height: 297, dpi: 300, format: 'png', transparent: false, layers: false, lettering: 10 },
  },
]

/** The size preset these options are at, if any: the same shape and size (the file may differ). */
export function sizeOf(o: ExportOptions): SizePreset | null {
  return (
    SIZES.find(
      (p) =>
        p.use === o.purpose &&
        p.options.shape === o.shape &&
        p.options.unit === o.unit &&
        Math.abs(p.options.width - o.width) < 1e-6 &&
        (o.shape !== 'fixed' || Math.abs(p.options.height - o.height) < 1e-6),
    ) ?? null
  )
}

/** Options and marks for a use, at its first size. */
export function chooseUse(use: Purpose, o: ExportOptions, sheet: SheetOptions): { options: ExportOptions; sheet: SheetOptions } {
  const info = USES.find((u) => u.id === use)!
  const first = SIZES.find((p) => p.use === use)!
  return { options: { ...o, ...first.options, purpose: use }, sheet: { ...sheet, ...info.marks } }
}

export function chooseSize(id: string, o: ExportOptions): ExportOptions {
  const p = SIZES.find((s) => s.id === id)
  return p ? { ...o, ...p.options, purpose: p.use } : o
}
