// The Molecule tab: where the molecule comes from, its parts as a schedule with colours and toggles, and what else
// is drawn (ligands, ions, water, hydrogens, the biological assembly, how colours are given).
import { useState } from 'react'
import type { Appearance, ColorBy } from '../molecule/appearance'
import { DEFAULT_HUES } from '../molecule/appearance'
import { DETERGENTS, type Structure } from '../molecule/structure'
import { assemblyCopies, hueColor, partColor, type MoleculeInfo } from '../app/model'
import { cleanPdbId, SAMPLES } from '../app/samples'
import { Button, Check, Section, Seg, type SegOption } from './controls'
import { REP_NAMES, type RepKind } from '../molecule/representation'

interface Props {
  structure: Structure | null
  info: MoleculeInfo | null
  appearance: Appearance
  update: (change: (a: Appearance) => Appearance) => void
  sourceId: string
  onSample: (id: string) => void
  onFetch: (id: string) => void
  onOpenFile: () => void
  /** A cartoon, tube, bonds or surface is being built. */
  building: boolean
}

const COLOR_BY: { value: ColorBy; label: string; tip: string }[] = [
  { value: 'molecule', label: 'Molecule', tip: 'One colour per kind of molecule: every copy of the same protein matches, as in Goodsell’s pictures.' },
  { value: 'chain', label: 'Chain', tip: 'A colour for every chain, so copies of one protein can be told apart.' },
  { value: 'single', label: 'One', tip: 'One colour for all protein and nucleic acid, with ligands and ions still picked out.' },
  { value: 'element', label: 'Element', tip: 'Carbon, nitrogen, oxygen, sulfur and phosphorus in pale colours of their own.' },
]

/** The representations, in three rows by what they draw. Tips say what each shows and when it suits. */
const DRAW_AS: { label: string; options: SegOption<RepKind>[] }[] = [
  {
    label: 'Atoms',
    options: [
      { value: 'spacefill', label: 'Spacefill', tip: 'Every atom as a sphere at Illustrate’s radii, close to van der Waals radii, as in Goodsell’s pictures: the space the molecule fills.' },
      { value: 'ballstick', label: 'Ball and stick', tip: 'Small balls for the atoms and sticks for the bonds, for a ligand, an active site or a small molecule.' },
      { value: 'sticks', label: 'Sticks', tip: 'Bonds only, as even sticks: the chemistry of a close-up, without the atoms’ bulk.' },
    ],
  },
  {
    label: 'Backbone',
    options: [
      { value: 'cartoon', label: 'Cartoon', tip: 'Helices as coiled ribbons, strands as arrows and loops as thin tubes; DNA and RNA as a backbone with their bases as slabs. Shows the fold.' },
      { value: 'tube', label: 'Tube', tip: 'One thick, even tube along the backbone, through each amino acid’s alpha carbon (a ribbon in Molecular Nodes). Shows the chain’s path.' },
      { value: 'pipes', label: 'Pipes', tip: 'Pipes and planks: each helix as a straight cylinder, strands as arrows. Shows how the helices pack, as in the helix bundles of membrane proteins.' },
    ],
  },
  {
    label: 'Surface',
    options: [
      { value: 'molecular', label: 'Molecular', tip: 'The molecular surface: where a probe the size of a water molecule (1.4 Å in radius) can’t reach. Pockets and grooves stay crisp; one surface per chain.' },
      { value: 'gaussian', label: 'Smooth', tip: 'A soft surface that keeps only the overall shape, for large assemblies drawn small.' },
    ],
  },
]

export function MoleculePanel({ structure, info, appearance: a, update, sourceId, onSample, onFetch, onOpenFile, building }: Props) {
  const [id, setId] = useState('')
  const [picking, setPicking] = useState<string | null>(null)
  const clean = cleanPdbId(id)
  const fetchTip = id && !clean ? 'A PDB ID has four characters and starts with a digit, such as 1T64.' : 'Download this entry from the RCSB Protein Data Bank as mmCIF.'
  const byChain = a.colorBy === 'chain'
  const setHue = (key: string, hue: number) => update((x) => ({ ...x, hueOverrides: { ...x.hueOverrides, [key]: hue } }))
  const toggleChains = (ids: string[], show: boolean) =>
    update((x) => ({ ...x, hiddenChains: show ? x.hiddenChains.filter((c) => !ids.includes(c)) : [...new Set([...x.hiddenChains, ...ids])] }))

  const rows =
    info && structure
      ? byChain
        ? info.entities.flatMap((e) => e.chains.map((c) => ({ key: `chain:${c.id}`, name: `${e.name}`, sub: `Chain ${c.id}`, chains: [c.id], color: partColor(structure, a, c.index), hue: a.hueOverrides[`chain:${c.id}`] })))
        : info.entities.map((e) => ({
            key: `entity:${e.index}`,
            name: e.name,
            sub: e.chains.length > 1 ? `Chains ${e.chains.map((c) => c.id).join(', ')}` : `Chain ${e.chains[0].id}`,
            chains: e.chains.map((c) => c.id),
            color: partColor(structure, a, e.chains[0].index),
            hue: a.hueOverrides[`entity:${e.index}`],
          }))
      : []
  const swatchesOn = a.colorBy === 'molecule' || a.colorBy === 'chain'

  return (
    <>
      <Section title="Molecule">
        <div className="stack">
          <label className="visually-hidden" htmlFor="sample">
            Sample molecule
          </label>
          <select
            id="sample"
            className="field"
            value={SAMPLES.some((s) => s.id === sourceId) ? sourceId : ''}
            data-tip="Molecules that come with the app, from the RCSB Protein Data Bank."
            onChange={(e) => e.target.value && onSample(e.target.value)}
          >
            <option value="">Samples…</option>
            {SAMPLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id} · {s.name}
              </option>
            ))}
          </select>
          <form
            className="inline"
            onSubmit={(e) => {
              e.preventDefault()
              if (clean) onFetch(clean)
            }}
          >
            <label className="visually-hidden" htmlFor="pdb-id">
              PDB ID
            </label>
            <input
              id="pdb-id"
              className="field"
              style={{ flex: 1, textTransform: 'uppercase' }}
              placeholder="PDB ID, such as 1AON"
              value={id}
              spellCheck={false}
              autoComplete="off"
              maxLength={12}
              data-tip="Type an entry’s ID from rcsb.org and press Return."
              onChange={(e) => setId(e.target.value)}
            />
            <button type="submit" className="btn" aria-disabled={!clean || undefined} data-tip={fetchTip}>
              Fetch
            </button>
          </form>
          <Button tip="Open a PDB or mmCIF file from your computer (.pdb, .cif, .ent, or gzipped), or a saved project. You can also drop a file on the page." keyHint="⌘O" onClick={onOpenFile}>
            Open a file…
          </Button>
        </div>
      </Section>

      {info && structure && (
        <>
          <Section title="Draw as">
            {DRAW_AS.map((row) => (
              <div key={row.label}>
                <div className="label-row">{row.label}</div>
                <Seg label={row.label} full options={row.options} value={row.options.some((o) => o.value === a.representation) ? a.representation : null} onChange={(v) => update((x) => ({ ...x, representation: v }))} />
              </div>
            ))}
            <p className="panel-hint" style={{ marginTop: 6 }} aria-live="polite">
              {building
                ? `Building the ${REP_NAMES[a.representation].toLowerCase()}…`
                : a.representation === 'spacefill' || a.representation === 'ballstick' || a.representation === 'sticks'
                  ? 'Ligands, ions and lipids are drawn the same way.'
                  : 'Ligands, ions and lipids stay as spheres beside it.'}
            </p>
          </Section>

          <Section title="Parts">
            <table className="parts">
              <tbody>
                {rows.map((r) => {
                  const shown = r.chains.some((c) => !a.hiddenChains.includes(c))
                  return (
                    <PartRow
                      key={r.key}
                      name={r.name}
                      sub={r.sub}
                      shown={shown}
                      color={r.color}
                      swatch={swatchesOn}
                      picking={picking === r.key}
                      onPick={() => setPicking(picking === r.key ? null : r.key)}
                      onToggle={(v) => toggleChains(r.chains, v)}
                      hue={r.hue}
                      saturation={a.saturation}
                      onHue={(h) => {
                        setHue(r.key, h)
                        setPicking(null)
                      }}
                    />
                  )
                })}
                {info.ligands.length > 0 && (
                  <PartRow
                    name="Ligands"
                    sub={info.ligands.slice(0, 6).join(', ') + (info.ligands.length > 6 ? '…' : '')}
                    shown={a.showLigands}
                    color={hueColor(a.ligandHue, a.saturation)}
                    swatch={a.colorBy !== 'element'}
                    picking={picking === 'ligand'}
                    onPick={() => setPicking(picking === 'ligand' ? null : 'ligand')}
                    onToggle={(v) => update((x) => ({ ...x, showLigands: v }))}
                    hue={a.ligandHue}
                    saturation={a.saturation}
                    onHue={(h) => {
                      update((x) => ({ ...x, ligandHue: h }))
                      setPicking(null)
                    }}
                  />
                )}
                {info.lipids.length > 0 && (
                  <PartRow
                    name={info.lipids.every((c) => DETERGENTS.has(c)) ? 'Detergents' : 'Lipids'}
                    sub={info.lipids.slice(0, 6).join(', ') + (info.lipids.length > 6 ? '…' : '')}
                    shown={a.showLipids}
                    color={hueColor(a.lipidHue, a.lipidSaturation)}
                    swatch={a.colorBy !== 'element'}
                    picking={picking === 'lipid'}
                    onPick={() => setPicking(picking === 'lipid' ? null : 'lipid')}
                    onToggle={(v) => update((x) => ({ ...x, showLipids: v }))}
                    hue={a.lipidHue}
                    saturation={a.lipidSaturation}
                    onHue={(h) => {
                      update((x) => ({ ...x, lipidHue: h }))
                      setPicking(null)
                    }}
                  />
                )}
                {info.ions.length > 0 && (
                  <PartRow
                    name="Ions"
                    sub={info.ions.join(', ')}
                    shown={a.showIons}
                    color={hueColor(a.ionHue, 0.85)}
                    swatch={a.colorBy !== 'element'}
                    picking={picking === 'ion'}
                    onPick={() => setPicking(picking === 'ion' ? null : 'ion')}
                    onToggle={(v) => update((x) => ({ ...x, showIons: v }))}
                    hue={a.ionHue}
                    saturation={0.85}
                    onHue={(h) => {
                      update((x) => ({ ...x, ionHue: h }))
                      setPicking(null)
                    }}
                  />
                )}
                {info.water > 0 && (
                  <PartRow name="Water" sub={`${info.water.toLocaleString()} atoms`} shown={a.showWater} color="#b8cce6" swatch={false} onToggle={(v) => update((x) => ({ ...x, showWater: v }))} />
                )}
              </tbody>
            </table>
            <div className="row two">
              <Check
                label={info.hydrogens ? 'Hydrogen atoms' : 'Hydrogen atoms (none in this file)'}
                tip={info.hydrogens ? 'Draw the hydrogens the file lists. Goodsell’s pictures leave them out.' : 'This file lists no hydrogen atoms, as most X-ray structures don’t.'}
                checked={a.showHydrogen && info.hydrogens > 0}
                disabled={!info.hydrogens}
                onChange={(v) => update((x) => ({ ...x, showHydrogen: v }))}
              />
            </div>
            {structure.membrane?.planes === 'phosphate' && info.lipids.length > 0 && (
              <div className="row two">
                <Check
                  label={a.showLipids ? 'Bilayer cutaway' : 'Bilayer cutaway (lipids hidden)'}
                  tip={
                    a.showLipids
                      ? 'Cut away the lipids in front of the protein’s middle, as a cutaway drawing does, so the protein shows in its membrane. Whole lipids go, so there are no cut faces. The cut turns with the view.'
                      : 'Show the lipids to cut them.'
                  }
                  checked={a.cutaway && a.showLipids}
                  disabled={!a.showLipids}
                  onChange={(v) => update((x) => ({ ...x, cutaway: v }))}
                />
              </div>
            )}
          </Section>

          <Section title="Colours">
            <Seg label="Colour by" full options={COLOR_BY.map((c) => ({ ...c }))} value={a.colorBy} onChange={(v) => update((x) => ({ ...x, colorBy: v }))} />
            {a.colorBy === 'single' && (
              <div className="hues" style={{ paddingLeft: 0, marginTop: 8 }}>
                {DEFAULT_HUES.map((h) => (
                  <button
                    key={h}
                    type="button"
                    className="hue"
                    aria-label={`Hue ${h}`}
                    aria-pressed={a.singleHue === h}
                    data-tip={`Draw everything in this colour (hue ${h}°).`}
                    style={{ background: hueColor(h, a.saturation) }}
                    onClick={() => update((x) => ({ ...x, singleHue: h }))}
                  />
                ))}
              </div>
            )}
            {Object.keys(a.hueOverrides).length > 0 && (
              <div className="row two">
                <span className="muted" style={{ fontSize: 'var(--step--1)' }}>
                  {Object.keys(a.hueOverrides).length} colour{Object.keys(a.hueOverrides).length > 1 ? 's' : ''} chosen by hand
                </span>
                <Button small tip="Go back to the standard colours for every part." onClick={() => update((x) => ({ ...x, hueOverrides: {} }))}>
                  Reset colours
                </Button>
              </div>
            )}
          </Section>

          {structure.assemblies.length > 0 && (
            <Section title="Biological assembly">
              <label className="visually-hidden" htmlFor="assembly">
                Biological assembly
              </label>
              <select
                id="assembly"
                className="field"
                style={{ width: '100%' }}
                value={a.assembly}
                data-tip="The file holds the model as deposited (for a crystal, its asymmetric unit), which may be part of the working molecule or more than one copy of it. An assembly builds the form the authors or software judge to be functional, from the file’s assembly operators."
                onChange={(e) => update((x) => ({ ...x, assembly: e.target.value }))}
              >
                <option value="">As deposited in the file</option>
                {structure.assemblies.map((asm) => {
                  const n = assemblyCopies(asm)
                  return (
                    <option key={asm.id} value={asm.id}>
                      Assembly {asm.id}
                      {n > 1 ? ` · ${n} copies` : ''}
                    </option>
                  )
                })}
              </select>
            </Section>
          )}
        </>
      )}
    </>
  )
}

function PartRow(p: {
  name: string
  sub: string
  shown: boolean
  color: string
  swatch: boolean
  picking?: boolean
  hue?: number
  saturation?: number
  onPick?: () => void
  onToggle: (v: boolean) => void
  onHue?: (h: number) => void
}) {
  return (
    <>
      <tr>
        <td style={{ width: 30 }}>
          <label className="check" data-tip={p.shown ? `Hide ${p.name.toLowerCase()}.` : `Show ${p.name.toLowerCase()}.`}>
            <input type="checkbox" aria-label={`Show ${p.name}`} checked={p.shown} onChange={(e) => p.onToggle(e.target.checked)} />
          </label>
        </td>
        <td style={{ width: 30 }}>
          {p.swatch && p.onPick ? (
            <button
              type="button"
              className="swatch-btn"
              aria-label={`Colour of ${p.name}`}
              aria-expanded={p.picking}
              data-tip="Choose this part’s colour."
              style={{ background: p.color }}
              onClick={p.onPick}
            />
          ) : (
            <span className="swatch" style={{ background: p.color }} />
          )}
        </td>
        <td className="name">
          {p.name}
          <div className="muted mono" style={{ fontSize: 'var(--step-note)' }}>
            {p.sub}
          </div>
        </td>
      </tr>
      {p.picking && p.onHue && (
        <tr>
          <td colSpan={3} style={{ borderTop: 0 }}>
            <div className="hues">
              {[...DEFAULT_HUES, 120].map((h) => (
                <button
                  key={h}
                  type="button"
                  className="hue"
                  aria-label={`Hue ${h}`}
                  aria-pressed={p.hue === h}
                  data-tip={`Hue ${h}°.`}
                  style={{ background: hueColor(h, p.saturation ?? 0.6) }}
                  onClick={() => p.onHue!(h)}
                />
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}
