import { describe, expect, it } from 'vitest'
import { cmToPixels, fitScale, mmToPixels, validatePngDimensions } from './export-size'
import { getPngDimensions, injectPngDpi } from './png-dpi'

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(new TextEncoder().encode(type), 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

function findChunkOffsets(bytes: Uint8Array, target: string): number[] {
  const offsets: number[] = []
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 8
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset)
    const type = new TextDecoder().decode(bytes.subarray(offset + 4, offset + 8))
    if (type === target) offsets.push(offset)
    offset += 12 + length
    if (type === 'IEND') break
  }
  return offsets
}

function minimalPng(): Uint8Array {
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = new Uint8Array(13)
  const view = new DataView(ihdr.buffer)
  view.setUint32(0, 1)
  view.setUint32(4, 1)
  ihdr[8] = 8
  ihdr[9] = 6
  const parts = [signature, chunk('IHDR', ihdr), chunk('IDAT', new Uint8Array()), chunk('IEND', new Uint8Array())]
  const result = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const part of parts) { result.set(part, offset); offset += part.length }
  return result
}

describe('print export dimensions', () => {
  it('converts millimetres and centimetres to pixels', () => {
    expect(mmToPixels(210, 300)).toBe(2480)
    expect(mmToPixels(297, 300)).toBe(3508)
    expect(cmToPixels(10, 300)).toBe(1181)
  })

  it('fits without changing the source aspect ratio', () => {
    expect(fitScale(1080, 1920, 3840, 2160)).toBe(1.125)
  })

  it('rejects browser-unsafe dimensions', () => {
    expect(() => validatePngDimensions(20_000, 100)).toThrow(/limit/)
    expect(() => validatePngDimensions(10_000, 10_000)).toThrow(/megapixel/)
  })
})

describe('PNG DPI metadata', () => {
  it('writes a standards-compliant 300 DPI pHYs chunk', () => {
    const output = injectPngDpi(minimalPng(), 300)
    const dims = getPngDimensions(output)
    expect(dims).toEqual({ width: 1, height: 1 })
    const offsets = findChunkOffsets(output, 'pHYs')
    expect(offsets).toHaveLength(1)
    const at = offsets[0]
    const view = new DataView(output.buffer, output.byteOffset + at + 8, 9)
    expect(view.getUint32(0)).toBe(11_811)
    expect(view.getUint32(4)).toBe(11_811)
    expect(view.getUint8(8)).toBe(1)
    const crcOffset = at + 8 + 9
    const expectedCrc = crc32(output.subarray(at + 4, crcOffset))
    expect(new DataView(output.buffer, output.byteOffset + crcOffset, 4).getUint32(0)).toBe(expectedCrc)
  })

  it('replaces existing pHYs metadata instead of duplicating it', () => {
    const first = injectPngDpi(minimalPng(), 150)
    const second = injectPngDpi(first, 300)
    const offsets = findChunkOffsets(second, 'pHYs')
    expect(offsets).toHaveLength(1)
    expect(new DataView(second.buffer, second.byteOffset + offsets[0] + 8, 9).getUint32(0)).toBe(11_811)
  })
})
