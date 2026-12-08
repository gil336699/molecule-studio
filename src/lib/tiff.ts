// TIFF, the format most journals ask for: 8-bit RGB (or RGBA for cut-outs), one Deflate-compressed strip with the
// horizontal predictor, and the print resolution in dots per inch, so it places at its real size.

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  // CompressionStream's "deflate" is the zlib format that TIFF's Adobe Deflate compression (8) uses.
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Encodes straight RGBA pixels, top row first. With `alpha` false the alpha channel is left out. */
export async function encodeTiff(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, dpi: number, alpha: boolean): Promise<Uint8Array> {
  const spp = alpha ? 4 : 3
  const raw = new Uint8Array(width * height * spp)
  for (let i = 0, j = 0; i < width * height; i++) {
    raw[j++] = rgba[i * 4]
    raw[j++] = rgba[i * 4 + 1]
    raw[j++] = rgba[i * 4 + 2]
    if (alpha) raw[j++] = rgba[i * 4 + 3]
  }
  // Horizontal predictor: each sample less the same sample of the pixel to its left, row by row.
  const row = width * spp
  for (let y = 0; y < height; y++) for (let x = row - 1; x >= spp; x--) raw[y * row + x] = (raw[y * row + x] - raw[y * row + x - spp]) & 255
  const strip = await deflate(raw)

  const tags: [number, number, number, number | number[]][] = [
    // tag, type (3 SHORT, 4 LONG, 5 RATIONAL), count, value
    [256, 4, 1, width],
    [257, 4, 1, height],
    [258, 3, spp, Array(spp).fill(8)],
    [259, 3, 1, 8],
    [262, 3, 1, 2],
    [273, 4, 1, 0],
    [277, 3, 1, spp],
    [278, 4, 1, height],
    [279, 4, 1, strip.length],
    [282, 5, 1, 0],
    [283, 5, 1, 0],
    [284, 3, 1, 1],
    [296, 3, 1, 2],
    [317, 3, 1, 2],
  ]
  if (alpha) tags.push([338, 3, 1, 2])
  const ifdSize = 2 + tags.length * 12 + 4
  const bitsAt = 8 + ifdSize
  const xResAt = bitsAt + spp * 2
  const yResAt = xResAt + 8
  const stripAt = yResAt + 8
  const out = new Uint8Array(stripAt + strip.length)
  const v = new DataView(out.buffer)
  out.set([0x49, 0x49, 42, 0])
  v.setUint32(4, 8, true)
  v.setUint16(8, tags.length, true)
  const [num, den] = Number.isInteger(dpi) ? [dpi, 1] : [Math.round(dpi * 1000), 1000]
  tags.forEach(([tag, type, count, value], k) => {
    const at = 10 + k * 12
    v.setUint16(at, tag, true)
    v.setUint16(at + 2, type, true)
    v.setUint32(at + 4, count, true)
    if (tag === 258) {
      if (spp * 2 <= 4) (value as number[]).forEach((b, i) => v.setUint16(at + 8 + i * 2, b, true))
      else v.setUint32(at + 8, bitsAt, true)
    } else if (tag === 273) v.setUint32(at + 8, stripAt, true)
    else if (tag === 282) v.setUint32(at + 8, xResAt, true)
    else if (tag === 283) v.setUint32(at + 8, yResAt, true)
    else if (type === 3) v.setUint16(at + 8, value as number, true)
    else v.setUint32(at + 8, value as number, true)
  })
  v.setUint32(10 + tags.length * 12, 0, true)
  for (let i = 0; i < spp; i++) v.setUint16(bitsAt + i * 2, 8, true)
  v.setUint32(xResAt, num, true)
  v.setUint32(xResAt + 4, den, true)
  v.setUint32(yResAt, num, true)
  v.setUint32(yResAt + 4, den, true)
  out.set(strip, stripAt)
  return out
}
