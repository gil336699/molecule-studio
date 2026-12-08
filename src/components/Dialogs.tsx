// The dialogs: the quick start on a first visit, help with every shortcut, and asking before work is discarded.
import { SHORTCUTS } from '../app/shortcuts'
import { Modal } from './Modal'

export function HelpDialog({ version, onClose, onQuickStart }: { version: string; onClose: () => void; onQuickStart: () => void }) {
  return (
    <Modal labelledBy="help-title" onClose={onClose}>
      <header>
        <span className="num">?</span>
        <h2 id="help-title">Molecule Studio</h2>
        <span className="muted mono">{version}</span>
      </header>
      <div className="content">
        <p>
          Draws molecules from the Protein Data Bank as technical illustrations: David Goodsell’s flat colours and soft crevice shadows, with ink lines whose weight
          says what matters, as on an engineering drawing.
        </p>
        <table className="keys">
          <tbody>
            {SHORTCUTS.map(([k, what]) => (
              <tr key={k}>
                <td>
                  <kbd>{k}</kbd>
                </td>
                <td>{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted" style={{ fontSize: 'var(--step--1)' }}>
          The shading and outlines follow Goodsell’s Illustrate (Goodsell, Autin and Olson 2019, Apache-2.0). Structures come from the RCSB Protein Data Bank (data CC0).
          Everything runs in your browser: files you open stay on your computer.
        </p>
      </div>
      <footer>
        <button type="button" className="btn" onClick={onQuickStart}>
          Show the quick start
        </button>
        <button type="button" className="btn primary" data-autofocus onClick={onClose}>
          Close
        </button>
      </footer>
    </Modal>
  )
}

export function QuickStart({ onClose }: { onClose: () => void }) {
  return (
    <Modal labelledBy="qs-title" onClose={onClose}>
      <header>
        <span className="num">A-000</span>
        <h2 id="qs-title">Quick start</h2>
      </header>
      <div className="content">
        <ol className="steps">
          <li>
            <span>
              <b>Open a molecule.</b> Pick a sample, type a PDB ID such as 1AON and press Return, or drop a .pdb or .cif file on the page.
            </span>
          </li>
          <li>
            <span>
              <b>Choose the view.</b> Drag to turn it, or press 1 to 4 for the front, side, top and axonometric views. S shows all four on one sheet.
            </span>
          </li>
          <li>
            <span>
              <b>Choose what the lines emphasise, then export.</b> In Look, draw lines round every atom, each residue or each chain. In Sheet, export PNG or SVG at a size
              in mm, with its dimensions, scale bar and title block.
            </span>
          </li>
        </ol>
      </div>
      <footer>
        <button type="button" className="btn primary" data-autofocus onClick={onClose}>
          Start drawing
        </button>
      </footer>
    </Modal>
  )
}

export function ConfirmDialog({ title, body, confirm, onConfirm, onCancel }: { title: string; body: string; confirm: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Modal role="alertdialog" labelledBy="cf-title" describedBy="cf-body" onClose={onCancel}>
      <header>
        <h2 id="cf-title">{title}</h2>
      </header>
      <div className="content">
        <p id="cf-body">{body}</p>
      </div>
      <footer>
        <button type="button" className="btn" data-autofocus onClick={onCancel}>
          Keep working
        </button>
        <button type="button" className="btn primary" onClick={onConfirm}>
          {confirm}
        </button>
      </footer>
    </Modal>
  )
}
