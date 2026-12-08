import type { DrawList } from '../molecule/appearance'
import type { RepGeometry, RepKind, RepOptions } from '../molecule/representation'
import type { Structure } from '../molecule/structure'

export interface ParseRequest {
  id: number
  name: string
  bytes: ArrayBuffer
}

export type ParseResponse =
  | { id: number; ok: true; structure: Structure; text: string }
  | { id: number; ok: false; message: string }

/** What the representation worker needs of a draw list: where each sphere is and which atom and copy it draws. */
export type RepSource = Pick<DrawList, 'count' | 'position' | 'radius' | 'atom' | 'copy' | 'subunit'>

export interface RepRequest {
  id: number
  /** Which structure; it is sent only when the worker doesn't hold it yet. */
  serial: number
  structure?: Structure
  list: RepSource
  kind: RepKind
  options: RepOptions
}

export type RepResponse = { id: number; ok: true; geometry: RepGeometry } | { id: number; ok: false; message: string }
