import type { Structure } from '../molecule/structure'

export interface ParseRequest {
  id: number
  name: string
  bytes: ArrayBuffer
}

export type ParseResponse =
  | { id: number; ok: true; structure: Structure; text: string }
  | { id: number; ok: false; message: string }
