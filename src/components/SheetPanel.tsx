// The Sheet tab: one view or the drawing set, the marks on the drawing, and the export at a real size.
import type { ExportOptions, SheetOptions } from '../lib/project'
import type { SheetSize } from '../lib/exportSheet'
import { fromPx, groupThousands, UNITS, type Unit } from '../lib/units'
import { Button, Check, Section, Seg } from './controls'

interface Props {
  sheet: SheetOptions
  updateSheet: (change: (s: SheetOptions) => SheetOptions) => void
  options: ExportOptions
  updateOptions: (change: (o: ExportOptions) => ExportOptions) => void
  size: SheetSize | null
  exporting: number | null
  canExport: boolean
  onExport: () => void
  onSaveProject: () => void
  scaleText: string
}

const LINE_WEIGHTS: { value: string; label: string }[] = [
  { value: 'view', label: 'As on screen' },
  { value: '0.1', label: '0.10 mm' },
  { value: '0.13', label: '0.13 mm' },
  { value: '0.18', label: '0.18 mm' },
  { value: '0.25', label: '0.25 mm' },
  { value: '0.35', label: '0.35 mm' },
]

const UNIT_NAMES: Record<Unit, string> = { mm: 'mm', in: 'in', px: 'px' }

export function SheetPanel({ sheet: s, updateSheet, options: o, updateOptions, size, exporting, canExport, onExport, onSaveProject, scaleText }: Props) {
  const toggle = (k: 'dimensions' | 'scaleBar' | 'legend' | 'titleBlock') => (v: boolean) => updateSheet((x) => ({ ...x, [k]: v }))
  const setUnit = (unit: Unit) =>
    updateOptions((x) => {
      if (x.unit === unit) return x
      // Keep the same print: convert the width into the new unit.
      const px = x.unit === 'px' ? x.width : x.unit === 'in' ? x.width * x.dpi : (x.width / 25.4) * x.dpi
      const width = unit === 'px' ? Math.round(px) : +fromPx(px, unit, x.dpi).toFixed(unit === 'mm' ? 1 : 2)
      return { ...x, unit, width }
    })
  const heightText = size ? (o.unit === 'px' ? `${size.height} px` : `${fromPx(size.height, o.unit, o.dpi).toFixed(o.unit === 'mm' ? 1 : 2)} ${o.unit}`) : '–'
  const problem = size?.problem
  return (
    <>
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
          <Check label="Scale bar" tip="A bar of solid and open blocks of a round length." checked={s.scaleBar} onChange={toggle('scaleBar')} />
          <Check label="Legend" tip="What each colour is." checked={s.legend} onChange={toggle('legend')} />
          <Check label="Title block" tip="The molecule, its PDB ID, the view, the scale and the date, ruled across the bottom of exports." checked={s.titleBlock} onChange={toggle('titleBlock')} />
        </div>
        <div className="row two">
          <span className="label">Lengths in</span>
          <Seg
            label="Lengths in"
            options={[
              { value: 'A', label: 'Å', tip: 'Ångströms: 1 Å is a tenth of a nanometre, about the size of an atom.' },
              { value: 'nm', label: 'nm', tip: 'Nanometres: 1 nm is 10 Å.' },
            ]}
            value={s.lengthUnit}
            onChange={(v) => updateSheet((x) => ({ ...x, lengthUnit: v }))}
          />
        </div>
      </Section>

      <Section title="Export">
        <div className="row two">
          <span className="label">Format</span>
          <Seg
            label="Format"
            options={[
              { value: 'png', label: 'PNG', tip: 'One picture, with its print size saved in it.' },
              { value: 'svg', label: 'SVG', tip: 'Dimensions, scale bar, legend and title block as vector lines and text on their own layers, over the molecule picture.' },
            ]}
            value={o.format}
            onChange={(v) => updateOptions((x) => ({ ...x, format: v }))}
          />
        </div>
        <div className="row" data-tip="Width of the export. The height follows the shape of the drawing on screen.">
          <label htmlFor="ex-w">Width</label>
          <input
            id="ex-w"
            className="field"
            type="number"
            min={o.unit === 'px' ? 16 : 1}
            step={o.unit === 'px' ? 1 : 0.1}
            value={o.width}
            onChange={(e) => {
              const v = Number(e.target.value)
              if (v > 0) updateOptions((x) => ({ ...x, width: v }))
            }}
          />
          <Seg label="Unit" options={UNITS.map((u) => ({ value: u, label: UNIT_NAMES[u], tip: u === 'px' ? 'Pixels, for screens and slides.' : u === 'mm' ? 'Millimetres on paper, at the dpi below.' : 'Inches on paper, at the dpi below.' }))} value={o.unit} onChange={setUnit} />
        </div>
        {o.unit !== 'px' && (
          <div className="row" data-tip="Dots per inch of the print. Journals ask for 300 to 600.">
            <label htmlFor="ex-dpi">Resolution</label>
            <input
              id="ex-dpi"
              className="field"
              type="number"
              min={36}
              max={2400}
              step={1}
              value={o.dpi}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (v >= 36 && v <= 2400) updateOptions((x) => ({ ...x, dpi: v }))
              }}
            />
            <span className="value">dpi</span>
          </div>
        )}
        <div className="row two">
          <span className="label">Height</span>
          <span className="value">{heightText}</span>
        </div>
        {size && o.unit !== 'px' && (
          <div className="row two">
            <span className="label">Pixels</span>
            <span className="value">
              {groupThousands(size.width)} × {groupThousands(size.height)}
            </span>
          </div>
        )}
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
        <Check label="No background" tip="Leave the background out, for placing the drawing over other work. The title block keeps its paper." checked={o.transparent} onChange={(v) => updateOptions((x) => ({ ...x, transparent: v }))} />
        {problem && (
          <p className="status warn" role="alert" style={{ marginTop: 6 }}>
            {problem}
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
            tip={`Save the drawing as ${o.format.toUpperCase()}, with what is on: ${[s.dimensions && 'dimensions', s.scaleBar && 'scale bar', s.legend && 'legend', s.titleBlock && 'title block'].filter(Boolean).join(', ') || 'the molecule only'}.`}
            keyHint="⌘E"
            disabled={!canExport || !!problem || exporting !== null}
            disabledTip={exporting !== null ? 'Exporting…' : !canExport ? 'Open a molecule first.' : (problem ?? '')}
            onClick={onExport}
          >
            Export {o.format.toUpperCase()}
          </Button>
          <Button tip="Save the molecule and every setting as a project file, to open again later." keyHint="⌘S" disabled={!canExport} disabledTip="Open a molecule first." onClick={onSaveProject}>
            Save project
          </Button>
        </div>
      </Section>
    </>
  )
}
