// The Sheet tab. First what the export is for (a paper figure, an abstract or slide, a design asset, a drawing
// sheet) and its size, with the export button; then the layout and the marks on the drawing; then every detail of
// the size and the file. The stage frames the export as it will be.
import { useState, type ReactNode } from 'react'
import { SIZES, sizeOf, USES } from '../lib/exportPresets'
import type { ExportOptions, Purpose, Shape, SheetOptions } from '../lib/project'
import type { SheetPlan } from '../lib/sheetLayout'
import { typedNumber } from '../lib/typedNumber'
import { fromPx, groupThousands, UNITS, type Unit } from '../lib/units'
import { Button, Check, Section, Seg } from './controls'

interface Props {
  sheet: SheetOptions
  updateSheet: (change: (s: SheetOptions) => SheetOptions) => void
  options: ExportOptions
  updateOptions: (change: (o: ExportOptions) => ExportOptions) => void
  onUse: (use: Purpose) => void
  onSize: (id: string) => void
  plan: SheetPlan | null
  exporting: number | null
  canExport: boolean
  onExport: () => void
  onSaveProject: () => void
  scaleText: string
  /** Whether the molecule has a membrane to mark, and if not, why. */
  membrane: { has: boolean; why: string }
  /** Parts that touch and are too close in colour, said before an export; empty if none. */
  colourWarning: string
}

const LINE_WEIGHTS: { value: string; label: string }[] = [
  { value: 'view', label: 'As on screen' },
  { value: '0.1', label: '0.10 mm' },
  { value: '0.13', label: '0.13 mm' },
  { value: '0.18', label: '0.18 mm' },
  { value: '0.25', label: '0.25 mm' },
  { value: '0.35', label: '0.35 mm' },
]

const FORMAT_NAME = { png: 'PNG', tiff: 'TIFF', svg: 'SVG' } as const

/** A length in a unit, as the panel shows it. */
function inUnit(px: number, unit: Unit, dpi: number) {
  return unit === 'px' ? `${Math.round(px)} px` : `${fromPx(px, unit, dpi).toFixed(unit === 'mm' ? 0 : 2)} ${unit}`
}

/** A value typed in `from`, in `to`: the same print. */
function convert(value: number, from: Unit, to: Unit, dpi: number) {
  const px = from === 'px' ? value : from === 'in' ? value * dpi : (value / 25.4) * dpi
  return to === 'px' ? Math.round(px) : +fromPx(px, to, dpi).toFixed(to === 'mm' ? 1 : 2)
}

function NumberRow({ id, label, tip, value, min, max = Infinity, step, onChange, children }: { id: string; label: string; tip: string; value: number; min: number; max?: number; step: number; onChange: (v: number) => void; children: ReactNode }) {
  // What is being typed, which may not be a number the box can take yet ("3" on the way to "300"). The last good
  // number stays in use meanwhile, and comes back if the box is left like that.
  const [draft, setDraft] = useState<string | null>(null)
  const wrong = draft !== null && typedNumber(draft, min, max) === null
  return (
    <div className="row" data-tip={tip}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="field"
        type="number"
        inputMode="decimal"
        min={min}
        max={Number.isFinite(max) ? max : undefined}
        step={step}
        value={draft ?? value}
        aria-invalid={wrong || undefined}
        onChange={(e) => {
          setDraft(e.target.value)
          const v = typedNumber(e.target.value, min, max)
          if (v !== null) onChange(v)
        }}
        onBlur={() => setDraft(null)}
      />
      {children}
    </div>
  )
}

export function SheetPanel({ sheet: s, updateSheet, options: o, updateOptions, onUse, onSize, plan, exporting, canExport, onExport, onSaveProject, scaleText, membrane, colourWarning }: Props) {
  const toggle = (k: 'dimensions' | 'membrane' | 'scaleBar' | 'legend' | 'titleBlock') => (v: boolean) => updateSheet((x) => ({ ...x, [k]: v }))
  const setUnit = (unit: Unit) =>
    updateOptions((x) => (x.unit === unit ? x : { ...x, unit, width: convert(x.width, x.unit, unit, x.dpi), height: convert(x.height, x.unit, unit, x.dpi) }))
  const preset = sizeOf(o)
  const sizes = SIZES.filter((p) => p.use === o.purpose)
  const problem = plan?.problem
  const on = [s.dimensions && 'dimensions', s.scaleBar && 'scale bar', s.legend && 'legend', s.titleBlock && 'title block'].filter(Boolean).join(', ')
  const summary = plan
    ? [FORMAT_NAME[o.format], o.unit === 'px' ? null : `${inUnit(plan.width, o.unit, o.dpi).split(' ')[0]} × ${inUnit(plan.height, o.unit, o.dpi)}`, `${groupThousands(plan.width)} × ${groupThousands(plan.height)} px`, `${o.dpi} dpi`]
        .filter(Boolean)
        .join(' · ')
    : '–'
  const lengthMin = o.unit === 'px' ? 16 : 1
  const lengthStep = o.unit === 'px' ? 1 : 0.1
  return (
    <>
      <Section title="Export for">
        <div className="seg stacked" role="group" aria-label="What the export is for">
          {USES.map((u) => (
            <button key={u.id} type="button" className="btn" aria-pressed={o.purpose === u.id} data-tip={u.tip} onClick={() => onUse(u.id)}>
              {u.label}
            </button>
          ))}
        </div>
        <div className="row" data-tip="The size, from what this use asks for. The frame on the drawing shows it; Size and file, below, sets any other.">
          <label htmlFor="ex-size">Size</label>
          <select id="ex-size" className="field" value={preset?.id ?? ''} onChange={(e) => e.target.value && onSize(e.target.value)}>
            {!preset && <option value="">Your own size</option>}
            {sizes.map((p) => (
              <option key={p.id} value={p.id} title={p.tip}>
                {p.label}
              </option>
            ))}
          </select>
          <span />
        </div>
        <p className="summary mono" aria-live="polite">
          {summary}
        </p>
        {problem && (
          <p className="status warn" role="alert">
            {problem}
          </p>
        )}
        {!problem && plan?.notice && (
          <p className="status warn" role="status">
            {plan.notice}
          </p>
        )}
        {!problem && colourWarning && (
          <p className="status warn" role="status">
            {colourWarning}
          </p>
        )}
        {exporting !== null && (
          <div className="progress" role="progressbar" aria-label="Export" aria-valuenow={Math.round(exporting * 100)} aria-valuemin={0} aria-valuemax={100} style={{ marginTop: 8 }}>
            <i style={{ width: `${Math.round(exporting * 100)}%` }} />
          </div>
        )}
        <div className="inline" style={{ marginTop: 10 }}>
          <Button
            primary
            tip={`Save what the frame shows as ${FORMAT_NAME[o.format]}, with ${on || 'the molecule only'}.`}
            keyHint="⌘E"
            disabled={!canExport || !!problem || exporting !== null}
            disabledTip={exporting !== null ? 'Exporting…' : !canExport ? 'Open a molecule first.' : (problem ?? '')}
            onClick={onExport}
          >
            Export {FORMAT_NAME[o.format]}
          </Button>
          <Button tip="Save the molecule and every setting as a project file, to open again later." keyHint="⌘S" disabled={!canExport} disabledTip="Open a molecule first." onClick={onSaveProject}>
            Save project
          </Button>
        </div>
      </Section>

      <Section title="Layout">
        <Seg
          label="Layout"
          full
          options={[
            { value: 'single', label: 'One view', tip: 'The view you turn and zoom.', keyHint: 'S' },
            { value: 'set', label: 'Drawing set', tip: 'Top, front, right side and axonometric views on one sheet, at one scale, laid out as on an engineering drawing.', keyHint: 'S' },
          ]}
          value={s.layout}
          onChange={(v) => updateSheet((x) => ({ ...x, layout: v }))}
        />
      </Section>

      <Section title="On the drawing">
        <div className="stack">
          <Check label="Dimensions" tip="The molecule’s width and height in the view, as redline dimensions." checked={s.dimensions} onChange={toggle('dimensions')} />
          <Check
            label={membrane.has ? 'Membrane planes' : 'Membrane planes (no membrane)'}
            tip={
              membrane.has
                ? 'The membrane’s two faces as phantom lines, labelled outside and inside, with its thickness. Drawn when the membrane is level in the view, as in Front and Side.'
                : membrane.why
            }
            checked={s.membrane && membrane.has}
            disabled={!membrane.has}
            onChange={toggle('membrane')}
          />
          <Check label="Scale bar" tip="A bar of solid and open blocks of a round length." checked={s.scaleBar} onChange={toggle('scaleBar')} />
          <Check label="Legend" tip="What each colour is." checked={s.legend} onChange={toggle('legend')} />
          <Check label="Title block" tip="The molecule, its PDB ID, the view, the scale and the date, ruled across the bottom of the sheet." checked={s.titleBlock} onChange={toggle('titleBlock')} />
        </div>
        <div className="row two">
          <span className="label">Lengths in</span>
          <Seg
            label="Lengths in"
            options={[
              { value: 'A', label: 'Å', tip: 'Ångströms: 1 Å is a tenth of a nanometre. A carbon–carbon bond is about 1.5 Å.' },
              { value: 'nm', label: 'nm', tip: 'Nanometres: 1 nm is 10 Å.' },
            ]}
            value={s.lengthUnit}
            onChange={(v) => updateSheet((x) => ({ ...x, lengthUnit: v }))}
          />
        </div>
      </Section>

      <Section title="Size and file">
        <div className="row two">
          <span className="label">Format</span>
          <Seg
            label="Format"
            options={[
              { value: 'png', label: 'PNG', tip: 'One picture, with its resolution saved in it. Opens anywhere: slides, documents, the web.' },
              { value: 'tiff', label: 'TIFF', tip: 'One picture, compressed without loss, with its resolution saved in it: the format journals ask for.' },
              { value: 'svg', label: 'SVG', tip: 'Dimensions, scale bar, legend and title block as vector lines and text on their own layers, over the molecule picture, for Illustrator, Affinity or Inkscape.' },
            ]}
            value={o.format}
            onChange={(v) => updateOptions((x) => ({ ...x, format: v }))}
          />
        </div>
        <div className="label-row">Frame</div>
        <Seg<Shape>
          label="Frame"
          full
          options={[
            {
              value: 'molecule',
              label: 'Fit molecule',
              tip: 'Cropped close round the molecule and its marks; the height follows.',
              disabled: s.layout === 'set',
              disabledTip: 'The drawing set fills its frame. Choose Fixed size or Whole view.',
            },
            { value: 'fixed', label: 'Fixed size', tip: 'A set width and height. Move and zoom the molecule in the frame; F fits it.' },
            { value: 'view', label: 'Whole view', tip: 'The whole drawing as on screen; the height follows its shape.' },
          ]}
          value={s.layout === 'set' && o.shape === 'molecule' ? 'view' : o.shape}
          onChange={(v) => updateOptions((x) => ({ ...x, shape: v }))}
        />
        <NumberRow id="ex-w" label="Width" tip="Width of the export." value={o.width} min={lengthMin} step={lengthStep} onChange={(v) => updateOptions((x) => ({ ...x, width: v }))}>
          <Seg
            label="Unit"
            options={UNITS.map((u) => ({ value: u, label: u, tip: u === 'px' ? 'Pixels, for screens and slides.' : u === 'mm' ? 'Millimetres on paper, at the resolution below.' : 'Inches on paper, at the resolution below.' }))}
            value={o.unit}
            onChange={setUnit}
          />
        </NumberRow>
        {o.shape === 'fixed' ? (
          <NumberRow id="ex-h" label="Height" tip="Height of the export." value={o.height} min={lengthMin} step={lengthStep} onChange={(v) => updateOptions((x) => ({ ...x, height: v }))}>
            <span className="value">{o.unit}</span>
          </NumberRow>
        ) : (
          <div className="row two">
            <span className="label">Height</span>
            <span className="value">{plan ? inUnit(plan.height, o.unit, o.dpi) : '–'}</span>
          </div>
        )}
        <NumberRow
          id="ex-dpi"
          label="Resolution"
          tip={o.unit === 'px' ? 'Saved in the file, so layout programs place it at a size; it doesn’t change the pixels.' : 'Dots per inch of the print. Journals ask for 300 to 600, or more for line art. From 36 to 2400.'}
          value={o.dpi}
          min={36}
          max={2400}
          step={1}
          onChange={(v) => updateOptions((x) => ({ ...x, dpi: v }))}
        >
          <span className="value">dpi</span>
        </NumberRow>
        <div className="row" data-tip={o.unit === 'px' ? 'Lettering for screens grows with the picture, as on screen. Set the size in mm or in to choose it in points.' : 'Size of the lettering on the printed page. Journals ask for 5 to 8 pt; the marks grow and shrink with it.'}>
          <label htmlFor="ex-pt">Lettering</label>
          <select id="ex-pt" className="field" value={o.lettering} disabled={o.unit === 'px'} onChange={(e) => updateOptions((x) => ({ ...x, lettering: Number(e.target.value) }))}>
            {[...new Set([5, 6, 7, 8, 9, 10, 12, o.lettering])].sort((a, b) => a - b).map((pt) => (
              <option key={pt} value={pt}>
                {pt} pt
              </option>
            ))}
          </select>
          <span />
        </div>
        <div className="row two">
          <span className="label">Scale</span>
          <span className="value">{scaleText}</span>
        </div>
        <div className="row" data-tip="Weight of the inside lines in the export. As on screen keeps the drawing’s look at any size; a weight in mm sets it for print. The outline and chain lines keep their multiples.">
          <label htmlFor="ex-lw">Lines</label>
          <select
            id="ex-lw"
            className="field"
            value={o.lineWeight === 'view' ? 'view' : String(o.lineWeight)}
            onChange={(e) => updateOptions((x) => ({ ...x, lineWeight: e.target.value === 'view' ? 'view' : Number(e.target.value) }))}
          >
            {LINE_WEIGHTS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
            {o.lineWeight !== 'view' && !LINE_WEIGHTS.some((l) => l.value === String(o.lineWeight)) && <option value={String(o.lineWeight)}>{o.lineWeight} mm</option>}
          </select>
          <span />
        </div>
        <div className="stack">
          <Check label="No background" tip="Leave the background out, for placing the drawing over other work. The title block and legend keep their paper." checked={o.transparent} onChange={(v) => updateOptions((x) => ({ ...x, transparent: v }))} />
          <Check
            label="Molecule in layers"
            tip={o.format === 'svg' ? 'The molecule as four pictures on their own layers: flat colour, shadow, depth fade and lines. Stacked, they give the drawing; apart, each can be recoloured or hidden.' : 'Layers are for SVG. Choose SVG above.'}
            checked={o.layers && o.format === 'svg'}
            disabled={o.format !== 'svg'}
            onChange={(v) => updateOptions((x) => ({ ...x, layers: v }))}
          />
        </div>
      </Section>
    </>
  )
}
