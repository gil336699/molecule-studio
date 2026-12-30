// The Molecule tab: where the molecule comes from, its parts as a schedule with colours and toggles, and what else
// is drawn (ligands, ions, water, hydrogens, the biological assembly, how colours are given).
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import { accentStrength, colourProblems, DEFAULT_HUES, fixPicks, strengthOf, trialPick, type Appearance, type ColorBy, type Colours, type PaletteKind } from '../molecule/appearance'
import type { SeeAs } from '../molecule/colour'
import { FAMILIES, pickerTints, tenthsKey, tone, type Check as ColourCheck, type Tenths } from '../molecule/palette'
import { DETERGENTS, type Structure } from '../molecule/structure'
import { assemblyLabel, hex, hueColor, partColor, type MoleculeInfo } from '../app/model'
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
  /** The colours drawn, with their checks; null before the first drawing. */
  colours: Colours | null
  seeAs: SeeAs
  onSeeAs: (v: SeeAs) => void
}

const PALETTES: SegOption<PaletteKind>[] = [
  {
    value: 'roles',
    label: 'Roles',
    tip: 'Goodsell’s roles: the largest protein blue, DNA orange, RNA red, its partners each in a family of their own, copies in tints of one family. Parts that touch are kept apart, also for colour-blind readers.',
  },
  { value: 'classic', label: 'File order', tip: 'The 12 hues of earlier versions, given in the file’s order. Parts that touch may come out alike.' },
]

const SEE_AS: SegOption<SeeAs>[] = [
  { value: 'drawn', label: 'As drawn', tip: 'The drawing’s own colours.' },
  {
    value: 'deutan',
    label: 'Red–green',
    tip: 'As a reader with deuteranopia, the complete form of the most common red–green colour blindness, sees it (simulated after Machado and others 2009). Only on screen: exports keep the colours.',
  },
  { value: 'gray', label: 'Gray', tip: 'As a grayscale print shows it: lightness only. Only on screen: exports keep the colours.' },
]

/** Why a check fails, for a tip: who can't tell the two apart. */
function whoFails(k: ColourCheck): string {
  const normal = k.fails.includes('normal')
  const blind = k.fails.includes('colour-blind')
  return normal && blind ? 'for every reader' : normal ? 'in normal vision' : 'for red–green colour-blind readers'
}

const COLOR_BY: { value: ColorBy; label: string; tip: string }[] = [
  { value: 'molecule', label: 'Molecule', tip: 'One colour per kind of molecule: every copy of the same protein matches, as in Goodsell’s pictures.' },
  { value: 'chain', label: 'Chain', tip: 'A colour for every chain, so copies of one protein can be told apart.' },
  { value: 'single', label: 'One', tip: 'One colour for all protein and nucleic acid, with ligands and ions still picked out.' },
  { value: 'element', label: 'Element', tip: 'Carbon, nitrogen, oxygen, sulfur and phosphorus in pale colours of their own; every other element, metals included, in pale grey, named in the legend. Colour by molecule when a metal is the subject.' },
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
      { value: 'pipes', label: 'Pipes', tip: 'Pipes and planks, after Chimera’s style of that name: each helix as a straight cylinder, strands as arrows rather than flat planks. Shows how the helices pack, as in the helix bundles of membrane proteins.' },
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

export function MoleculePanel({ structure, info, appearance: a, update, sourceId, onSample, onFetch, onOpenFile, building, colours, seeAs, onSeeAs }: Props) {
  const [id, setId] = useState('')
  const [picking, setPicking] = useState<string | null>(null)
  const clean = cleanPdbId(id)
  const fetchTip = id && !clean ? 'A PDB ID is four characters starting with a digit from 1 to 9, such as 1T64, or the extended form, such as pdb_00001t64.' : 'Download this entry from the RCSB Protein Data Bank as mmCIF.'
  const byChain = a.colorBy === 'chain'
  const setHue = (key: string, hue: number) => update((x) => ({ ...x, hueOverrides: { ...x.hueOverrides, [key]: hue } }))
  const toggleChains = (ids: string[], show: boolean) =>
    update((x) => ({ ...x, hiddenChains: show ? x.hiddenChains.filter((c) => !ids.includes(c)) : [...new Set([...x.hiddenChains, ...ids])] }))

  const roles = colours?.palette === 'roles'
  const problems = colours ? colourProblems(colours) : { clashes: [], gray: [] }
  /** A part's name as the panel writes it, from the molecule it is a copy of. */
  const partName = (pi: number) => {
    const p = colours!.scene.parts[pi]
    const e = info?.entities.find((x) => x.index === p.group)
    if (!e) return p.name
    return p.key.startsWith('chain:') ? `${e.base}, chain ${p.key.slice(6)}` : e.name
  }
  /** What a failing check says on the part (or ligand) row it marks. */
  const explain = (k: ColourCheck, self: number) =>
    k.what === 'ligand' ? `Too close to ${self < 0 ? partName(k.a) : 'the ligands'} where they touch, ${whoFails(k)}.` : `Too close to ${partName(k.a === self ? k.b : k.a)} where they touch, ${whoFails(k)}.`
  const setPick = (key: string, t: Tenths | null) =>
    update((x) => {
      const picks = { ...x.picks }
      if (t) picks[key] = tenthsKey(t)
      else delete picks[key]
      return { ...x, picks }
    })

  const rows =
    info && structure
      ? (byChain
          ? info.entities.flatMap((e) => e.chains.map((c) => ({ key: `chain:${c.id}`, name: e.base, sub: `Chain ${c.id}`, chains: [c] })))
          : info.entities.map((e) => ({ key: `entity:${e.index}`, name: e.base, sub: e.chains.length > 1 ? `Chains ${e.chains.map((c) => c.id).join(', ')}` : `Chain ${e.chains[0].id}`, chains: e.chains }))
        ).map((r) => {
          // The part this row is drawn as: none when all its chains are hidden.
          const drawn = r.chains.find((c) => (colours?.partOfChain[c.index] ?? -1) >= 0)
          const pi = drawn && colours ? colours.partOfChain[drawn.index] : -1
          const color = colours && (pi >= 0 || !roles) ? partColor(colours, (drawn ?? r.chains[0]).index) : 'transparent'
          const name = roles && pi >= 0 ? colours!.names[pi] : ''
          const clashes = pi >= 0 ? problems.clashes.filter((k) => k.what === 'parts' && (k.a === pi || k.b === pi)) : []
          return { ...r, chains: r.chains.map((c) => c.id), pi, color, tint: name, clashes, hue: a.hueOverrides[r.key] }
        })
      : []
  const swatchesOn = a.colorBy === 'molecule' || a.colorBy === 'chain'
  const ligandClashes = problems.clashes.filter((k) => k.what === 'ligand')
  const handPicked = Object.keys(a.picks).length + Object.keys(a.hueOverrides).length

  /** The picker under a part's row: tints in the roles system, else the 12 hues of the file-order colours. */
  const pickerFor = (key: string, hue: number | undefined, onHue: (h: number) => void, saturation: number, accent = false): ReactNode =>
    roles && colours ? (
      <TintPicker
        strength={accent ? accentStrength(a) : strengthOf(a)}
        appearance={a}
        colours={colours}
        pickKey={key}
        explain={(k) => explain(k, key === 'ligand' ? -1 : colours.scene.parts.findIndex((p) => p.key === key))}
        onPick={(t) => {
          setPick(key, t)
          setPicking(null)
        }}
      />
    ) : (
      <HuePicker
        hue={hue}
        saturation={saturation}
        onHue={(h) => {
          onHue(h)
          setPicking(null)
        }}
      />
    )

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
                      sub={r.tint ? `${r.sub} · ${r.tint}` : r.sub}
                      shown={shown}
                      color={r.color}
                      swatch={swatchesOn}
                      clash={r.clashes.length ? explain(r.clashes[0], r.pi) : ''}
                      picking={picking === r.key}
                      onPick={() => setPicking(picking === r.key ? null : r.key)}
                      onToggle={(v) => toggleChains(r.chains, v)}
                      picker={pickerFor(r.key, r.hue, (h) => setHue(r.key, h), a.saturation)}
                    />
                  )
                })}
                {info.ligands.length > 0 && (
                  <PartRow
                    name="Ligands"
                    sub={ligandSub(info.ligands, colours)}
                    shown={a.showLigands}
                    color={colours ? hex(colours.ligand) : hueColor(a.ligandHue, a.saturation)}
                    swatch={a.colorBy !== 'element'}
                    clash={ligandClashes.length ? explain(ligandClashes[0], -1) : ''}
                    picking={picking === 'ligand'}
                    onPick={() => setPicking(picking === 'ligand' ? null : 'ligand')}
                    onToggle={(v) => update((x) => ({ ...x, showLigands: v }))}
                    picker={pickerFor('ligand', a.ligandHue, (h) => update((x) => ({ ...x, ligandHue: h })), a.saturation, true)}
                  />
                )}
                {info.lipids.length > 0 && (
                  <PartRow
                    name={info.lipids.every((c) => DETERGENTS.has(c)) ? 'Detergents' : 'Lipids'}
                    sub={info.lipids.slice(0, 6).join(', ') + (info.lipids.length > 6 ? '…' : '')}
                    shown={a.showLipids}
                    color={colours ? hex(colours.lipid) : hueColor(a.lipidHue, a.lipidSaturation)}
                    swatch={a.colorBy !== 'element'}
                    picking={picking === 'lipid'}
                    onPick={() => setPicking(picking === 'lipid' ? null : 'lipid')}
                    onToggle={(v) => update((x) => ({ ...x, showLipids: v }))}
                    picker={
                      <HuePicker
                        hue={a.lipidHue}
                        saturation={a.lipidSaturation}
                        onHue={(h) => {
                          update((x) => ({ ...x, lipidHue: h }))
                          setPicking(null)
                        }}
                      />
                    }
                  />
                )}
                {info.ions.length > 0 && (
                  <PartRow
                    name="Ions"
                    sub={info.ions.join(', ')}
                    shown={a.showIons}
                    color={colours ? hex(colours.ion) : hueColor(a.ionHue, 0.85)}
                    swatch={a.colorBy !== 'element'}
                    picking={picking === 'ion'}
                    onPick={() => setPicking(picking === 'ion' ? null : 'ion')}
                    onToggle={(v) => update((x) => ({ ...x, showIons: v }))}
                    picker={pickerFor('ion', a.ionHue, (h) => update((x) => ({ ...x, ionHue: h })), 0.85, true)}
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
            <div className="label-row">Colours from</div>
            <Seg label="Colours from" full options={PALETTES} value={a.palette} onChange={(v) => update((x) => ({ ...x, palette: v, saturation: v === 'roles' ? strengthOf(x) : x.saturation }))} />
            <div className="label-row">Colour by</div>
            <Seg label="Colour by" full options={COLOR_BY.map((c) => ({ ...c }))} value={a.colorBy} onChange={(v) => update((x) => ({ ...x, colorBy: v }))} />
            {a.colorBy === 'single' &&
              (roles ? (
                <div className="hues" style={{ paddingLeft: 0, marginTop: 8 }}>
                  {FAMILIES.map((f) => {
                    const on = (a.picks.single ?? tenthsKey(FAMILIES[0].main)) === tenthsKey(f.main)
                    return (
                      <button
                        key={f.id}
                        type="button"
                        className="hue"
                        aria-label={f.name}
                        aria-pressed={on}
                        data-tip={`Draw every protein and nucleic acid in ${f.name.toLowerCase()}.`}
                        style={{ backgroundColor: hex(tone(f.main, strengthOf(a))) }}
                        onClick={() => setPick('single', f.main)}
                      />
                    )
                  })}
                </div>
              ) : (
                <div className="hues" style={{ paddingLeft: 0, marginTop: 8 }}>
                  {DEFAULT_HUES.map((h) => (
                    <button
                      key={h}
                      type="button"
                      className="hue"
                      aria-label={`Hue ${h}`}
                      aria-pressed={a.singleHue === h}
                      data-tip={`Draw everything in this colour (hue ${h}°).`}
                      style={{ backgroundColor: hueColor(h, a.saturation) }}
                      onClick={() => update((x) => ({ ...x, singleHue: h }))}
                    />
                  ))}
                </div>
              ))}
            {colours && a.colorBy !== 'element' && <ColourCheckLine colours={colours} appearance={a} update={update} partName={partName} />}
            {handPicked > 0 && (
              <div className="row two">
                <span className="muted" style={{ fontSize: 'var(--step--1)' }}>
                  {handPicked} colour{handPicked > 1 ? 's' : ''} chosen by hand
                </span>
                <Button small tip="Go back to the standard colours for every part." onClick={() => update((x) => ({ ...x, hueOverrides: {}, picks: {} }))}>
                  Reset colours
                </Button>
              </div>
            )}
            <div className="label-row">Preview as</div>
            <Seg label="Preview as" full options={SEE_AS} value={seeAs} onChange={onSeeAs} />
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
                data-tip="The file holds the coordinates as deposited: for most crystal structures one crystal asymmetric unit, for a virus only the unique part of its shell (1A34 holds 3 of its 60 protein chains). That may be part of the working molecule or more than one copy of it. An assembly builds the form the authors or software judge to be functional, from the file’s assembly operators, and is named as the file names it."
                onChange={(e) => update((x) => ({ ...x, assembly: e.target.value }))}
              >
                <option value="">As deposited in the file</option>
                {structure.assemblies.map((asm) => (
                  <option key={asm.id} value={asm.id}>
                    {assemblyLabel(asm)}
                  </option>
                ))}
              </select>
            </Section>
          )}
        </>
      )}
    </>
  )
}

/** Ligand codes for the parts table, with the ones drawn in their own colour (haem, chlorophyll) named. */
function ligandSub(codes: string[], colours: Colours | null): string {
  const text = codes.slice(0, 6).join(', ') + (codes.length > 6 ? '…' : '')
  const own = colours ? codes.filter((c) => colours.known.has(c)) : []
  return own.length ? `${text} · ${own.join(', ')} in ${own.length > 1 ? 'their' : 'its'} own colour` : text
}

function PartRow(p: {
  name: string
  sub: string
  shown: boolean
  color: string
  swatch: boolean
  /** Why the part's colour is too close to a part it touches; empty if it isn't. */
  clash?: string
  picking?: boolean
  onPick?: () => void
  onToggle: (v: boolean) => void
  picker?: ReactNode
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
              aria-label={`Colour of ${p.name}${p.clash ? `: ${p.clash}` : ''}`}
              aria-expanded={p.picking}
              data-clash={p.clash ? '' : undefined}
              data-tip={p.clash ? `${p.clash} Click to choose another colour.` : p.color === 'transparent' ? 'Not drawn. Choose the colour it will have.' : 'Choose this part’s colour.'}
              style={{ backgroundColor: p.color }}
              onClick={p.onPick}
            />
          ) : (
            <span className="swatch" style={{ backgroundColor: p.color }} />
          )}
        </td>
        <td className="name">
          {p.name}
          <div className="muted mono" style={{ fontSize: 'var(--step-note)' }}>
            {p.sub}
          </div>
        </td>
      </tr>
      {p.picking && p.picker && (
        <tr>
          <td colSpan={3} style={{ borderTop: 0 }}>
            {p.picker}
          </td>
        </tr>
      )}
    </>
  )
}

/** The 12 hues of the file-order colours, as before 0.5.0. */
function HuePicker({ hue, saturation, onHue }: { hue?: number; saturation: number; onHue: (h: number) => void }) {
  return (
    <div className="hues">
      {[...DEFAULT_HUES, 120].map((h) => (
        <button key={h} type="button" className="hue" aria-label={`Hue ${h}`} aria-pressed={hue === h} data-tip={`Hue ${h}°.`} style={{ backgroundColor: hueColor(h, saturation) }} onClick={() => onHue(h)} />
      ))}
    </div>
  )
}

/**
 * The roles system's picker: each family's four tints (two families to a row), then Auto, White and Grey. A tint
 * that would leave the part too close to one it touches, once the others have moved round it, is marked, and its
 * tip says which part and for whom; it can still be chosen.
 */
function TintPicker({
  strength,
  appearance: a,
  colours,
  pickKey,
  explain,
  onPick,
}: {
  strength: number
  appearance: Appearance
  colours: Colours
  pickKey: string
  explain: (k: ColourCheck) => string
  onPick: (t: Tenths | null) => void
}) {
  // One trial solve per tint, worked out again only when the drawing's colours or the choices change, and just
  // after the picker opens, so it opens at once even for a complex of fifty chains.
  const trials = useDeferredValue(useMemo(() => ({ a, colours, pickKey }), [a, colours, pickKey]), null)
  const tints = useMemo(() => pickerTints(strength).map((x) => ({ ...x, clash: trials ? trialPick(trials.a, trials.colours, trials.pickKey, x.t) : [] })), [strength, trials])
  const current = a.picks[pickKey]
  const button = (x: (typeof tints)[number]) => {
    const why = x.clash.length ? explain(x.clash[0]) : ''
    const context = x.family === 'context' ? ' A part in white or grey reads as context, behind the coloured ones.' : ''
    return (
      <button
        key={x.name}
        type="button"
        className="hue"
        aria-label={why ? `${x.name}: ${why}` : x.name}
        aria-pressed={current === tenthsKey(x.t)}
        data-clash={why ? '' : undefined}
        data-tip={`${x.name}.${why ? ` ${why}` : ''}${context}`}
        style={{ backgroundColor: hex(x.rgb) }}
        onClick={() => onPick(x.t)}
      />
    )
  }
  return (
    <div className="tints">
      <div className="tint-grid">{tints.filter((x) => x.family !== 'context').map(button)}</div>
      <div className="tint-extra">
        <button type="button" className="btn small" aria-pressed={!current} data-tip="Let the colour system choose, from the part’s role and what it touches." onClick={() => onPick(null)}>
          Auto
        </button>
        {tints.filter((x) => x.family === 'context').map(button)}
      </div>
    </div>
  )
}

/**
 * How well the parts that touch are told apart: all of them, or the worst pair and a way to fix it. Grayscale is
 * noted apart: Goodsell's own pictures often give two parts the same lightness.
 */
function ColourCheckLine({ colours, appearance: a, update, partName }: { colours: Colours; appearance: Appearance; update: (change: (a: Appearance) => Appearance) => void; partName: (pi: number) => string }) {
  const { clashes, gray } = colourProblems(colours)
  const pairs = colours.checks.length
  if (!pairs) return null
  const rule =
    'Parts that touch differ by at least 0.08 in OKLab, four times the smallest difference most people see, and copies of one molecule by 0.045; they are checked again with red–green colour blindness simulated (Machado and others 2009). Ligands stand apart by 0.12, as small marks need more.'
  if (!clashes.length)
    return (
      <p className="panel-hint colour-check" data-tip={`${rule} Grayscale is checked too, as a preference: Goodsell’s own pictures often give two parts the same lightness.`}>
        {pairs} touching pair{pairs > 1 ? 's' : ''}, all told apart
        {gray.length ? `; ${gray.length} alike in grayscale` : ''}.
      </p>
    )
  const worst = [...clashes].sort((x, y) => Math.min(x.d.normal, x.d.colourBlind) - Math.min(y.d.normal, y.d.colourBlind))[0]
  const names = worst.what === 'ligand' ? `the ligands and ${partName(worst.a)}` : `${partName(worst.a)} and ${partName(worst.b)}`
  // The fewest hand picks to drop for no failing pair to hold one: the colour system chooses round the rest.
  const kept = fixPicks(a, colours)
  const dropped = Object.keys(a.picks).filter((k) => !(k in kept)).length
  return (
    <div className="colour-check">
      <p className="panel-hint warn" data-tip={rule} role="status">
        {clashes.length} of {pairs} touching pair{pairs > 1 ? 's' : ''} too close: {names}, {whoFails(worst)}.
      </p>
      {colours.palette === 'classic' ? (
        <Button small tip="Give the colours from Goodsell’s roles instead, which keep touching parts apart." onClick={() => update((x) => ({ ...x, palette: 'roles' }))}>
          Use roles
        </Button>
      ) : (
        <Button
          small
          tip={`Let the colour system choose again for ${dropped === 1 ? 'one colour' : `${dropped} colours`} you chose, the fewest it takes; your other choices stay.`}
          disabled={!dropped}
          disabledTip="No colour chosen by hand is in these pairs: with this many parts touching, the families have run out of tints far enough apart. Colour by molecule, or draw some parts in white or grey as context, to need fewer colours."
          onClick={() => update((x) => ({ ...x, picks: fixPicks(x, colours) }))}
        >
          Fix colours
        </Button>
      )}
    </div>
  )
}
