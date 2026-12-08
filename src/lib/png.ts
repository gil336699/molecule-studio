// PNG helpers: the pHYs chunk that tells layout programs the print size (pixels per metre), so a 300 dpi export
// opens at its real size in Illustrator, InDesign and Affinity.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

/** Returns the PNG with a pHYs chunk for `dpi` after its IHDR, replacing any pHYs it had. */
export function withDpi(png: Uint8Array, dpi: number): Uint8Array {
  for (let i = 0; i < 8; i++) if (png[i] !== SIGNATURE[i]) throw new Error('Not a PNG file.')
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  const chunks: Uint8Array[] = [png.subarray(0, 8)]
  let p = 8
  while (p + 8 <= png.length) {
    const len = view.getUint32(p)
    const type = String.fromCharCode(png[p + 4], png[p + 5], png[p + 6], png[p + 7])
    const end = p + 12 + len
    if (type !== 'pHYs') chunks.push(png.subarray(p, end))
    if (type === 'IHDR') chunks.push(physChunk(dpi))
    p = end
  }
  const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0))
  let o = 0
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}

function physChunk(dpi: number): Uint8Array {
  const ppm = Math.round(dpi / 0.0254)
  const c = new Uint8Array(21)
  const v = new DataView(c.buffer)
  v.setUint32(0, 9)
  c.set([112, 72, 89, 115], 4) // "pHYs"
  v.setUint32(8, ppm)
  v.setUint32(12, ppm)
  c[16] = 1 // unit: metre
  v.setUint32(17, crc32(c, 4, 17))
  return c
}

/** Reads the pHYs chunk back as dpi, or null. */
export function readDpi(png: Uint8Array): number | null {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  let p = 8
  while (p + 8 <= png.length) {
    const len = view.getUint32(p)
    const type = String.fromCharCode(png[p + 4], png[p + 5], png[p + 6], png[p + 7])
    if (type === 'pHYs' && png[p + 16] === 1) return view.getUint32(p + 8) * 0.0254
    p += 12 + len
  }
  return null
}
