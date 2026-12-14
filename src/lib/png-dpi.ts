/**
 * PNG output helpers: exact pixel dimensions and standards-compliant
 * pHYs metadata (pixels per metre, unit=metre).
 */

import { validatePngDimensions } from './export-size'

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])

function readU32(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0)
}

function writeU32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = (value >>> 24) & 0xff
  bytes[offset + 1] = (value >>> 16) & 0xff
  bytes[offset + 2] = (value >>> 8) & 0xff
  bytes[offset + 3] = value & 0xff
}

let crcTable: Uint32Array | null = null
function getCrcTable(): Uint32Array {
  if (crcTable) return crcTable
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[n] = c >>> 0
  }
  crcTable = table
  return table
}

function crc32(bytes: Uint8Array): number {
  const table = getCrcTable()
  let c = 0xffffffff
  for (const byte of bytes) c = table[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type)
  const out = new Uint8Array(12 + data.length)
  writeU32(out, 0, data.length)
  out.set(typeBytes, 4)
  out.set(data, 8)
  writeU32(out, 8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

export function getPngDimensions(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.length < 24 || !PNG_SIGNATURE.every((v, i) => bytes[i] === v)) {
    throw new Error('The exported image is not a valid PNG.')
  }
  if (new TextDecoder().decode(bytes.subarray(12, 16)) !== 'IHDR') {
    throw new Error('PNG is missing its IHDR header.')
  }
  return { width: readU32(bytes, 16), height: readU32(bytes, 20) }
}

/** Replace or insert a pHYs chunk. PNG stores pixels per metre, not DPI. */
export function injectPngDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  if (!Number.isFinite(dpi) || dpi < 1 || dpi > 2400) throw new Error('DPI must be between 1 and 2400.')
  getPngDimensions(bytes)

  const pixelsPerMetre = Math.round(dpi / 0.0254)
  const phys = new Uint8Array(9)
  writeU32(phys, 0, pixelsPerMetre)
  writeU32(phys, 4, pixelsPerMetre)
  phys[8] = 1
  const physChunk = makeChunk('pHYs', phys)

  const chunks: Uint8Array[] = [PNG_SIGNATURE]
  let offset = 8
  let inserted = false
  let foundEnd = false

  while (offset + 12 <= bytes.length) {
    const length = readU32(bytes, offset)
    const end = offset + 12 + length
    if (end > bytes.length) throw new Error('PNG contains a truncated chunk.')
    const type = new TextDecoder().decode(bytes.subarray(offset + 4, offset + 8))
    const chunk = bytes.subarray(offset, end)

    if (type !== 'pHYs') chunks.push(chunk)
    if (type === 'IHDR' && !inserted) {
      chunks.push(physChunk)
      inserted = true
    }
    offset = end
    if (type === 'IEND') {
      foundEnd = true
      break
    }
  }

  if (!inserted || !foundEnd) throw new Error('PNG is missing a required IHDR or IEND chunk.')
  const total = chunks.reduce((sum, part) => sum + part.length, 0)
  const result = new Uint8Array(total)
  let cursor = 0
  for (const part of chunks) {
    result.set(part, cursor)
    cursor += part.length
  }
  return result
}

async function imageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.decoding = 'async'
  image.src = dataUrl
  if (typeof image.decode === 'function') {
    await image.decode()
  } else {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('Could not decode the exported canvas image.'))
    })
  }
  return image
}

/**
 * Fit a captured canvas image into an exact PNG canvas without distorting
 * the artwork. If aspect ratios differ, the unused area is transparent or
 * white according to transparentBackground.
 */
export async function renderPngAtSize(
  dataUrl: string,
  width: number,
  height: number,
  transparentBackground: boolean,
): Promise<Uint8Array> {
  validatePngDimensions(width, height)
  // Most print exports already have the exact requested dimensions. Reuse
  // those PNG bytes directly so large A3/4K jobs do not allocate a second
  // full-size canvas just to add the pHYs metadata.
  try {
    const sourceResponse = await fetch(dataUrl)
    if (sourceResponse.ok) {
      const sourceBytes = new Uint8Array(await sourceResponse.arrayBuffer())
      const sourceSize = getPngDimensions(sourceBytes)
      if (sourceSize.width === width && sourceSize.height === height) return sourceBytes
    }
  } catch {
    // The Image/canvas fallback below handles browsers that cannot fetch data URLs.
  }
  const image = await imageFromDataUrl(dataUrl)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The browser could not allocate the PNG export canvas.')

  if (!transparentBackground) {
    context.fillStyle = '#FFFFFF'
    context.fillRect(0, 0, width, height)
  } else {
    context.clearRect(0, 0, width, height)
  }

  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight)
  const drawWidth = image.naturalWidth * scale
  const drawHeight = image.naturalHeight * scale
  context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => value ? resolve(value) : reject(new Error('PNG encoding failed.')), 'image/png')
  })
  return new Uint8Array(await blob.arrayBuffer())
}

export async function addPngDpi(data: Uint8Array, dpi: number): Promise<Uint8Array> {
  return injectPngDpi(data, dpi)
}
