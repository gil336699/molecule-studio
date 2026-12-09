// The Look tab: the drawing style, what the lines emphasise and how heavy they are, the shadows, and the colours.
import { DEEP_FOR, DETAIL_NAMES, DETAILS, PRESETS, type Detail, type Fill, type PresetId, type Recipe } from '../illustrate/recipe'
import { ROLES_STRENGTH, strengthOf, type Appearance } from '../molecule/appearance'
import { Button, Check, Section, Seg, Slider } from './controls'

interface Props {
  recipe: Recipe
  preset: PresetId | 'custom'
  basePreset: PresetId
  onPreset: (id: PresetId) => void
  update: (change: (r: Recipe) => Recipe) => void
  appearance: Appearance
  updateAppearance: (change: (a: Appearance) => Appearance) => void
}

const DETAIL_TIPS: Record<Detail, string> = {
  atoms: 'A line round every atom. For close-ups of a site, where each atom matters.',
  residues: 'A line round each amino acid or base. For a whole protein: its fold shows without the clutter.',
  chains: 'A line round each chain, with only big overlaps inked inside. For complexes, where the parts matter.',
}

const PRESET_ORDER: PresetId[] = ['drawing', 'motm', 'ink', 'flat', 'deep']

const FIT_TIP =
  'Thin the lines where the parts drawn are too small on screen to hold them (a big assembly, a far zoom, thin sticks), so the ink never fills the drawing in. The line weight above is the most they ever get; close up nothing changes.'

export function LookPanel({ recipe: r, preset, basePreset, onPreset, update, appearance: a, updateAppearance }: Props) {
  const drawing = r.lines === 'drawing'
  const set = <K extends keyof Recipe['drawing']>(k: K, v: Recipe['drawing'][K]) => update((x) => ({ ...x, drawing: { ...x.drawing, [k]: v } }))
  return (
    <>
      <Section title="Style">
        <div className="seg stacked" role="group" aria-label="Style">
          {PRESET_ORDER.map((id) => {
            const edited = preset === 'custom' && basePreset === id
            return (
              <button key={id} type="button" className="btn" aria-pressed={preset === id} data-tip={edited ? `Edited. Click to go back to its own settings. ${PRESETS[id].tip}` : PRESETS[id].tip} onClick={() => onPreset(id)}>
                {PRESETS[id].name}
                {edited && <span className="muted mono edited">edited</span>}
              </button>
            )
          })}
        </div>
        {preset === 'custom' && (
          <div className="row two">
            <span className="muted" style={{ fontSize: 'var(--step--1)' }}>
              Settings changed by hand
            </span>
            <Button small tip={`Go back to ${PRESETS[basePreset].name}’s own lines, shadows, fog, ink and fill. The colours and the way of drawing stay as they are.`} onClick={() => onPreset(basePreset)}>
              Reset {PRESETS[basePreset].name}
            </Button>
          </div>
        )}
      </Section>

      <Section title="Lines">
        {drawing ? (
          <>
            <div className="label-row">Emphasise</div>
            <Seg<Detail>
              label="What the lines emphasise"
              full
              options={DETAILS.map((d) => ({ value: d, label: DETAIL_NAMES[d], tip: DETAIL_TIPS[d] }))}
              value={r.drawing.detail}
              onChange={(d) => update((x) => ({ ...x, drawing: { ...x.drawing, detail: d, deep: DEEP_FOR[d] } }))}
            />
            <Slider
              label="Line weight"
              tip="Weight of the inside lines, in screen pixels. Exports keep the same look at any size."
              value={r.lineWeight}
              min={0.5}
              max={3}
              step={0.25}
              format={(v) => `${v.toFixed(2)} px`}
              onChange={(v) => update((x) => ({ ...x, lineWeight: v }))}
            />
            <div className="stack" style={{ marginBottom: 6 }}>
              <Check label="Fit lines to the size" tip={FIT_TIP} checked={r.lineFit !== false} onChange={(v) => update((x) => ({ ...x, lineFit: v }))} />
            </div>
            <Slider
              label={<span className="term">Outline</span>}
              tip="Weight of the outline round the whole molecule, as a multiple of the inside lines. Technical illustrators use about 2.5 (Kulkarni 2017); the usual pen pair, 0.35 mm against 0.18 mm, is about 2."
              value={Math.max(1, r.drawing.outline)}
              min={1}
              max={4}
              step={0.1}
              format={(v) => (v <= 1 ? 'same' : `× ${v.toFixed(1)}`)}
              onChange={(v) => set('outline', v)}
            />
            <Slider
              label={<span className="term">Chain lines</span>}
              tip="Weight of the lines where one chain meets another, as a multiple of the inside lines. 0 draws them like any other line."
              value={r.drawing.chains}
              min={0}
              max={3}
              step={0.1}
              format={(v) => (v <= 0 ? 'off' : `× ${v.toFixed(1)}`)}
              onChange={(v) => set('chains', v)}
            />
            <Slider
              label={<span className="term">Folds</span>}
              tip="How sharp a turn of the surface must be to get a line: lower draws more lines. 0.12 is a turn of about 28°."
              value={r.drawing.fold}
              min={0.04}
              max={0.4}
              step={0.01}
              format={(v) => `${Math.round((Math.acos(1 - v) * 180) / Math.PI)}°`}
              onChange={(v) => set('fold', v)}
            />
          </>
        ) : (
          <>
            <Slider
              label="Line weight"
              tip="Width of Illustrate’s outline kernel, in screen pixels. 1 was measured on the PDB-101 HDAC picture."
              value={r.lineWeight}
              min={0.5}
              max={3}
              step={0.25}
              format={(v) => `${v.toFixed(2)} px`}
              onChange={(v) => update((x) => ({ ...x, lineWeight: v }))}
            />
            <div className="stack" style={{ marginTop: 6 }}>
              <Check label="Contour lines" tip="Lines where the surface steps in depth: round atoms and over edges (Illustrate’s contour outlines)." checked={r.contour.on} onChange={(v) => update((x) => ({ ...x, contour: { ...x.contour, on: v } }))} />
              <Check label="Chain lines" tip="Lines where one chain meets another, and round the whole molecule (Illustrate’s subunit outlines)." checked={r.subunit.on} onChange={(v) => update((x) => ({ ...x, subunit: { ...x.subunit, on: v } }))} />
              <Check label="Outline" tip="The line round the whole molecule against the background (Illustrate’s residue outlines, which also draw it)." checked={r.residue.on} onChange={(v) => update((x) => ({ ...x, residue: { ...x.residue, on: v } }))} />
              <Check label="Fit lines to the size" tip={FIT_TIP} checked={r.lineFit !== false} onChange={(v) => update((x) => ({ ...x, lineFit: v }))} />
            </div>
          </>
        )}
      </Section>

      <Section title="Shadows">
        <Check label="Shadows in crevices" tip="Atoms nearer you shade the surface below them, as in Goodsell’s pictures (Illustrate’s conical shadows)." checked={r.shadow.on} onChange={(v) => update((x) => ({ ...x, shadow: { ...x.shadow, on: v } }))} />
        <Slider
          label="Darkest"
          tip="How dark the deepest crevices may get, as a share of the full colour. 50 % was measured on the PDB-101 HDAC picture; Illustrate’s example input goes darker."
          value={r.shadow.floor}
          min={0.1}
          max={0.95}
          step={0.05}
          disabled={!r.shadow.on}
          format={(v) => `${Math.round(v * 100)} %`}
          onChange={(v) => update((x) => ({ ...x, shadow: { ...x.shadow, floor: v } }))}
        />
        <Slider
          label="Reach"
          tip="How far round each point the shadow looks for atoms above it, in ångströms. 2.5 Å was measured on the PDB-101 HDAC picture."
          value={r.shadow.reach}
          min={1}
          max={8}
          step={0.25}
          disabled={!r.shadow.on}
          format={(v) => `${v.toFixed(2)} Å`}
          onChange={(v) => update((x) => ({ ...x, shadow: { ...x.shadow, reach: v } }))}
        />
      </Section>

      <Section title="Colour">
        <div className="label-row">Fill</div>
        <Seg<Fill>
          label="What fills the shapes"
          full
          options={[
            { value: 'colour', label: 'Colour', tip: 'The molecule’s colours under the ink, set on the Molecule tab.' },
            { value: 'white', label: 'White', tip: 'White paper with the ink alone, as in Goodsell and Olson’s black and white illustrations. Highlighted residues keep their colours.' },
          ]}
          value={r.fill}
          onChange={(f) => update((x) => ({ ...x, fill: f }))}
        />
        <Slider
          label="Strength"
          tip={
            r.fill === 'white'
              ? 'The fill is white, so only highlighted residues show colour, at their own strength.'
              : a.palette === 'roles'
                ? 'How strong the colours are (HSV saturation). Measured on 61 Molecule of the Month pictures, most illustrated by Goodsell, the main colours sit between 30 and 60 %, 50 % in the middle; the tints are made for that range. Ligands and ions are drawn 25 points stronger.'
                : 'How strong the colours are (HSV saturation). 60 % was measured on the pastels of the PDB-101 HDAC picture.'
          }
          disabled={r.fill === 'white'}
          value={a.palette === 'roles' ? strengthOf(a) : a.saturation}
          min={a.palette === 'roles' ? ROLES_STRENGTH.min : 0.15}
          max={a.palette === 'roles' ? ROLES_STRENGTH.max : 1}
          step={0.05}
          format={(v) => `${Math.round(v * 100)} %`}
          onChange={(v) => updateAppearance((x) => ({ ...x, saturation: v }))}
        />
        <Slider
          label="Carbon"
          tip="Carbon atoms a little paler than the rest, so the atoms of each residue read apart. 80 % of the strength was measured on the PDB-101 HDAC picture, and is the share in Illustrate’s example."
          value={a.carbonSaturation}
          min={0.4}
          max={1}
          step={0.05}
          format={(v) => `${Math.round(v * 100)} %`}
          onChange={(v) => updateAppearance((x) => ({ ...x, carbonSaturation: v }))}
        />
        <Check
          label="Fade toward the back"
          tip="Mix the colour toward the background with depth, so near parts stand out (depth cueing)."
          checked={r.fog.back < 1}
          onChange={(v) => update((x) => ({ ...x, fog: { ...x.fog, front: 1, back: v ? 0.6 : 1 } }))}
        />
        {r.fog.back < 1 && (
          <Slider
            label="Back"
            tip="How much colour is left at the back of the molecule."
            value={r.fog.back}
            min={0.1}
            max={0.95}
            step={0.05}
            format={(v) => `${Math.round(v * 100)} %`}
            onChange={(v) => update((x) => ({ ...x, fog: { ...x.fog, back: v } }))}
          />
        )}
        <div className="row two" data-tip="Colour of every line.">
          <label htmlFor="ink">Ink</label>
          <input id="ink" type="color" className="color" value={r.ink} onChange={(e) => update((x) => ({ ...x, ink: e.target.value }))} />
        </div>
        <div className="row two" data-tip="Colour behind the molecule, on screen and in exports. Exports can also have no background at all (Sheet tab).">
          <label htmlFor="bg">Background</label>
          <input id="bg" type="color" className="color" value={r.background} onChange={(e) => update((x) => ({ ...x, background: e.target.value, fog: { ...x.fog, color: e.target.value } }))} />
        </div>
      </Section>
    </>
  )
}
