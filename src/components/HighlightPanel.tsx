// Highlights, in the Molecule tab: residues picked out in a colour of their own, each with an optional callout that
// names it. Residues are added by clicking them on the drawing or by chain and number; each can be turned to face
// the viewer, relabelled ("catalytic Tyr306") or dropped.
import { useState } from 'react'
import { hueColor, type MoleculeInfo } from '../app/model'
import { findResidue, HIGHLIGHT_SATURATION, highlightFor, highlightLabel, nextHighlightHue, residueName, type CalloutStyle, type Emphasis } from '../molecule/highlight'
import type { Colours } from '../molecule/appearance'
import type { RGB } from '../molecule/colour'
import type { Structure } from '../molecule/structure'
import { Button, Check, Section, Seg } from './controls'

interface Props {
  structure: Structure
  info: MoleculeInfo
  /** The colours drawn: a highlight's colour stands apart from its chain's and the ligands'. */
  colours: Colours | null
  emphasis: Emphasis
  update: (change: (e: Emphasis) => Emphasis) => void
  picking: boolean
  onPicking: (on: boolean) => void
  onFace: (index: number) => void
}

const STYLES: { value: CalloutStyle; label: string; tip: string }[] = [
  { value: 'note', label: 'Note', tip: 'A leader from a dot on the residue to its name beside the molecule, as notes on a technical drawing.' },
  { value: 'balloon', label: 'Balloon', tip: 'A leader to a numbered balloon beside the molecule; the legend lists the numbers.' },
  { value: 'label', label: 'Label', tip: 'The name written on the molecule just above the residue, with a white halo.' },
]

export function HighlightPanel({ structure, info, colours, emphasis, update, picking, onPicking, onFace }: Props) {
  /** What a highlight on atom `i` sits on, for its colour to avoid. */
  const under = (i: number): RGB[] => (colours && i >= 0 ? [colours.chain[structure.chain[i]], colours.ligand] : [])
  const chains = info.chains.filter((c) => c.polymer > 0)
  const [chain, setChain] = useState(chains[0]?.id ?? '')
  const [number, setNumber] = useState('')
  const typed = /^(-?\d+)\s*([A-Za-z]?)$/.exec(number.trim())
  const ins = typed ? typed[2].toUpperCase() : ''
  const atom = typed ? findResidue(structure, chain, +typed[1], ins) : -1
  const exists = atom >= 0 && emphasis.highlights.some((h) => h.chain === chain && h.resSeq === +typed![1] && h.insCode === ins)
  const addTip = !number.trim()
    ? 'Type a residue number from the file, such as 21, then add it.'
    : atom < 0
      ? `Chain ${chain || '–'} has no residue ${number.trim()} in this file. Numbers are the file’s own, which can differ from UniProt’s.`
      : exists
        ? 'That residue is highlighted already.'
        : `Highlight ${residueName(structure.resNames[structure.resName[atom]], +typed![1], ins)} in chain ${chain}.`
  const add = () => {
    if (atom < 0 || exists) return
    update((e) => ({ ...e, highlights: [...e.highlights, highlightFor(structure, atom, e.highlights, under(atom))] }))
    setNumber('')
  }
  const change = (k: number, patch: Partial<Emphasis['highlights'][number]>) =>
    update((e) => ({ ...e, highlights: e.highlights.map((h, i) => (i === k ? { ...h, ...patch } : h)) }))

  return (
    <Section title="Highlights">
      <Button
        tip={picking ? 'Stop picking. Esc also stops.' : 'Click residues on the drawing to highlight them; click one again to drop it.'}
        onClick={() => onPicking(!picking)}
        label={picking ? 'Stop picking residues' : 'Pick residues on the drawing'}
      >
        {picking ? 'Picking: click residues on the drawing' : 'Pick on the drawing'}
      </Button>
      <form
        className="row add-residue"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <label className="visually-hidden" htmlFor="hl-chain">
          Chain
        </label>
        <select id="hl-chain" className="field" value={chain} data-tip="The residue’s chain, as the file names it." onChange={(e) => setChain(e.target.value)}>
          {chains.map((c) => (
            <option key={c.id} value={c.id}>
              Chain {c.id.trim() || '–'}
            </option>
          ))}
        </select>
        <label className="visually-hidden" htmlFor="hl-number">
          Residue number
        </label>
        <input id="hl-number" className="field" inputMode="numeric" placeholder="Residue no." value={number} data-tip="The residue’s number as the file gives it, with its insertion letter if it has one (100A)." onChange={(e) => setNumber(e.target.value)} />
        <Button small tip={addTip} disabled={atom < 0 || exists} disabledTip={addTip} onClick={add}>
          Add
        </Button>
      </form>
      {emphasis.highlights.length > 0 && (
        <>
          <ul className="highlights">
            {emphasis.highlights.map((h, k) => {
              const name = highlightLabel(structure, { ...h, label: '' })
              const next = nextHighlightHue(h.hue, under(findResidue(structure, h.chain, h.resSeq, h.insCode)))
              return (
                <li key={`${h.chain}|${h.resSeq}|${h.insCode}`}>
                  <button
                    type="button"
                    className="hue"
                    aria-label={`Colour of ${name}; click for the next colour`}
                    data-tip="Its colour. Click for the next one."
                    style={{ backgroundColor: hueColor(h.hue, HIGHLIGHT_SATURATION) }}
                    onClick={() => change(k, { hue: next })}
                  />
                  <span className="hl-name">
                    {name}
                    <span className="muted"> · {h.chain.trim() || '–'}</span>
                  </span>
                  <label className="visually-hidden" htmlFor={`hl-label-${k}`}>
                    Callout text for {name}
                  </label>
                  <input
                    id={`hl-label-${k}`}
                    className="field"
                    placeholder={name}
                    value={h.label}
                    data-tip="The callout’s text. Leave it empty for the residue’s name and number as the file gives them."
                    onChange={(e) => change(k, { label: e.target.value })}
                  />
                  <Check label="Callout" tip="Name this residue on the drawing." checked={h.callout} onChange={(v) => change(k, { callout: v })} />
                  <Button small tip="Turn the molecule so this residue faces you." onClick={() => onFace(k)}>
                    Face
                  </Button>
                  <Button small label={`Remove ${name}`} tip="Drop this highlight." onClick={() => update((e) => ({ ...e, highlights: e.highlights.filter((_, i) => i !== k) }))}>
                    ×
                  </Button>
                </li>
              )
            })}
          </ul>
          <Seg label="Callouts" full options={STYLES} value={emphasis.style} onChange={(v) => update((e) => ({ ...e, style: v }))} />
          <p className="panel-hint">Callouts are drawn on a single view. A drawing set names the highlighted residues in its legend instead.</p>
          <div className="row two">
            <Check label="Mute the rest" tip="Pale every other atom, so the highlighted residues stand out." checked={emphasis.mute} onChange={(v) => update((e) => ({ ...e, mute: v }))} />
          </div>
        </>
      )}
    </Section>
  )
}
