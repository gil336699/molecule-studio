// The page's side of the parse worker: one promise per file.
import type { Structure } from '../molecule/structure'
import type { ParseRequest, ParseResponse } from './messages'

let worker: Worker | null = null
let next = 1
const pending = new Map<number, { resolve: (v: { structure: Structure; text: string }) => void; reject: (e: Error) => void }>()

function get() {
  if (!worker) {
    worker = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<ParseResponse>) => {
      const r = event.data
      const p = pending.get(r.id)
      if (!p) return
      pending.delete(r.id)
      if (r.ok) p.resolve({ structure: r.structure, text: r.text })
      else p.reject(new Error(r.message))
    }
    worker.onerror = (event) => {
      for (const p of pending.values()) p.reject(new Error(event.message || 'The file reader stopped unexpectedly.'))
      pending.clear()
      worker?.terminate()
      worker = null
    }
  }
  return worker
}

/** Parses a PDB or mmCIF file, plain or gzipped. `name` decides the format when the text doesn't. */
export function parseInWorker(bytes: ArrayBuffer, name: string): Promise<{ structure: Structure; text: string }> {
  const id = next++
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    const req: ParseRequest = { id, name, bytes }
    get().postMessage(req, [bytes])
  })
}
