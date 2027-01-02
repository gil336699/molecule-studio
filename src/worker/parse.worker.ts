// Reads molecule files off the page's thread: unzips .gz, decodes the text and parses PDB or mmCIF, then sends the
// structure's typed arrays back without copying them.
import { parseStructure } from '../molecule/mmcif'
import type { ParseRequest, ParseResponse } from './messages'

self.onmessage = async (event: MessageEvent<ParseRequest>) => {
  const { id, name, bytes } = event.data
  try {
    const text = await decode(bytes)
    const structure = parseStructure(text, name)
    const reply: ParseResponse = { id, ok: true, structure, text }
    const transfer = [structure.x, structure.y, structure.z, structure.element, structure.atomName, structure.resName, structure.resSeq, structure.chain, structure.kind, structure.isHet].map((a) => a.buffer)
    if (structure.blur) transfer.push(structure.blur.buffer)
    ;(self as unknown as Worker).postMessage(reply, transfer)
  } catch (error) {
    const reply: ParseResponse = { id, ok: false, message: error instanceof Error ? error.message : String(error) }
    ;(self as unknown as Worker).postMessage(reply)
  }
}

async function decode(bytes: ArrayBuffer): Promise<string> {
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength))
  if (head[0] === 0x1f && head[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    try {
      return await new Response(stream).text()
    } catch {
      throw new Error('The gzipped file is damaged or cut short, so it can’t be unzipped. Download it again.')
    }
  }
  return new TextDecoder().decode(bytes)
}
