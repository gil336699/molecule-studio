// The page's side of the representation worker. One build at a time: a new request stops the one before it (the
// worker is replaced, so a slow surface never holds up the next choice).
import type { RepGeometry, RepKind, RepOptions } from '../molecule/representation'
import type { Structure } from '../molecule/structure'
import type { RepRequest, RepResponse, RepSource } from './messages'

let worker: Worker | null = null
let heldSerial = -1
let next = 1
let pending: { id: number; resolve: (g: RepGeometry) => void; reject: (e: Error) => void } | null = null

function start() {
  const w = new Worker(new URL('./rep.worker.ts', import.meta.url), { type: 'module' })
  w.onmessage = (event: MessageEvent<RepResponse>) => {
    const r = event.data
    if (!pending || pending.id !== r.id) return
    const p = pending
    pending = null
    if (r.ok) p.resolve(r.geometry)
    else p.reject(new Error(r.message))
  }
  w.onerror = (event) => {
    pending?.reject(new Error(event.message || 'The drawing engine stopped unexpectedly.'))
    pending = null
    stopRepresentation()
  }
  return w
}

/** Stops any build in progress; its promise never settles. */
export function stopRepresentation() {
  worker?.terminate()
  worker = null
  heldSerial = -1
  pending = null
}

export function buildInWorker(serial: number, structure: Structure, list: RepSource, kind: RepKind, options: RepOptions): Promise<RepGeometry> {
  if (pending) stopRepresentation()
  if (!worker) worker = start()
  const id = next++
  const send = heldSerial !== serial
  heldSerial = serial
  return new Promise((resolve, reject) => {
    pending = { id, resolve, reject }
    const req: RepRequest = {
      id,
      serial,
      structure: send ? structure : undefined,
      list: { count: list.count, position: list.position, radius: list.radius, atom: list.atom, copy: list.copy, subunit: list.subunit },
      kind,
      options,
    }
    worker!.postMessage(req)
  })
}
