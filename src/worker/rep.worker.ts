// Builds representations (cartoons, tubes, bonds, surfaces) off the page's thread, so a surface of a large assembly
// never freezes the page. The structure stays here between requests; meshes go back without copying.
import { backboneOf, type Backbone } from '../molecule/secondary'
import { buildRepresentation } from '../molecule/representation'
import type { Structure } from '../molecule/structure'
import type { RepRequest, RepResponse } from './messages'

let held: { serial: number; structure: Structure; backbone: Backbone | null } | null = null

self.onmessage = (event: MessageEvent<RepRequest>) => {
  const { id, serial, structure, list, kind, options } = event.data
  try {
    if (structure) held = { serial, structure, backbone: null }
    if (!held || held.serial !== serial) throw new Error('The drawing engine lost the molecule. Open it again.')
    if (kind !== 'ballstick' && kind !== 'sticks' && kind !== 'spacefill') held.backbone ??= backboneOf(held.structure)
    const geometry = buildRepresentation(held.structure, list, kind, held.backbone ?? undefined, options)
    const reply: RepResponse = { id, ok: true, geometry }
    const transfer: ArrayBuffer[] = []
    if (geometry.mesh) for (const a of [geometry.mesh.position, geometry.mesh.normal, geometry.mesh.group, geometry.mesh.index]) transfer.push(a.buffer as ArrayBuffer)
    if (geometry.spheres) transfer.push(geometry.spheres.index.buffer as ArrayBuffer, geometry.spheres.radius.buffer as ArrayBuffer)
    if (geometry.reach) transfer.push(geometry.reach.buffer as ArrayBuffer)
    ;(self as unknown as Worker).postMessage(reply, transfer)
  } catch (error) {
    const reply: RepResponse = { id, ok: false, message: error instanceof Error ? error.message : String(error) }
    ;(self as unknown as Worker).postMessage(reply)
  }
}
