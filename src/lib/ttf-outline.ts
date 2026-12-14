/**
 * TrueType glyf outline reader used by SVG text-to-path export.
 *
 * Supports simple contours, composite glyph transforms and point-matched
 * composite components. The parser deliberately accepts only TrueType
 * glyf fonts; CFF/OTF and WOFF files fail closed with a useful error.
 */

import type { ParsedTtf } from './pdf/ttf'

export interface OutlinePoint {
  x: number
  y: number
  onCurve: boolean
}

export type OutlineContour = OutlinePoint[]

const ARG_WORDS = 0x0001
const ARGS_XY = 0x0002
const ROUND_XY = 0x0004
const HAVE_SCALE = 0x0008
const MORE_COMPONENTS = 0x0020
const HAVE_XY_SCALE = 0x0040
const HAVE_2X2 = 0x0080
const HAVE_INSTRUCTIONS = 0x0100
const SCALED_OFFSET = 0x0800

class GlyphReader {
  offset = 0
  constructor(private readonly bytes: Uint8Array) {}
  get remaining(): number { return this.bytes.length - this.offset }
  u8(): number {
    if (this.offset >= this.bytes.length) throw new Error('Unexpected end of TrueType glyph data.')
    return this.bytes[this.offset++]
  }
  s8(): number {
    const value = this.u8()
    return value > 127 ? value - 256 : value
  }
  u16(): number {
    return (this.u8() << 8) | this.u8()
  }
  s16(): number {
    const value = this.u16()
    return value > 0x7fff ? value - 0x10000 : value
  }
}

function midpoint(a: OutlinePoint, b: OutlinePoint): OutlinePoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, onCurve: true }
}

function parseSimpleGlyph(data: Uint8Array, contourCount: number): OutlineContour[] {
  if (contourCount === 0) return []
  const reader = new GlyphReader(data)
  reader.s16()
  reader.s16(); reader.s16(); reader.s16(); reader.s16() // bbox
  const ends: number[] = []
  for (let i = 0; i < contourCount; i++) ends.push(reader.u16())
  const pointCount = (ends[ends.length - 1] ?? -1) + 1
  if (pointCount < 0 || pointCount > 200_000) throw new Error('Invalid TrueType contour point count.')
  const instructionLength = reader.u16()
  for (let i = 0; i < instructionLength; i++) reader.u8()

  const flags: number[] = []
  while (flags.length < pointCount) {
    const flag = reader.u8()
    flags.push(flag)
    if (flag & 0x08) {
      const repeats = reader.u8()
      if (flags.length + repeats > pointCount) throw new Error('Invalid TrueType repeated point flags.')
      for (let i = 0; i < repeats; i++) flags.push(flag)
    }
  }

  const xs: number[] = []
  let x = 0
  for (const flag of flags) {
    let delta = 0
    if (flag & 0x02) {
      const value = reader.u8()
      delta = flag & 0x10 ? value : -value
    } else if (!(flag & 0x10)) {
      delta = reader.s16()
    }
    x += delta
    xs.push(x)
  }

  const ys: number[] = []
  let y = 0
  for (const flag of flags) {
    let delta = 0
    if (flag & 0x04) {
      const value = reader.u8()
      delta = flag & 0x20 ? value : -value
    } else if (!(flag & 0x20)) {
      delta = reader.s16()
    }
    y += delta
    ys.push(y)
  }

  const points = flags.map((flag, i) => ({ x: xs[i], y: ys[i], onCurve: (flag & 0x01) !== 0 }))
  const contours: OutlineContour[] = []
  let start = 0
  for (const end of ends) {
    if (end < start || end >= points.length) throw new Error('Invalid TrueType contour endpoint.')
    contours.push(points.slice(start, end + 1))
    start = end + 1
  }
  return contours
}

function transformPoint(
  point: OutlinePoint,
  matrix: { a: number; b: number; c: number; d: number },
  dx: number,
  dy: number,
): OutlinePoint {
  return {
    x: matrix.a * point.x + matrix.c * point.y + dx,
    y: matrix.b * point.x + matrix.d * point.y + dy,
    onCurve: point.onCurve,
  }
}

function parseGlyphContours(
  font: ParsedTtf,
  glyphId: number,
  stack: Set<number>,
  depth: number,
): OutlineContour[] {
  if (depth > 24) throw new Error('TrueType composite glyph nesting is too deep.')
  if (stack.has(glyphId)) throw new Error('Cyclic TrueType composite glyph reference.')
  const data = font.glyphData(glyphId)
  if (data.length < 10) return []
  const reader = new GlyphReader(data)
  const contourCount = reader.s16()
  if (contourCount >= 0) return parseSimpleGlyph(data, contourCount)
  if (contourCount !== -1) throw new Error(`Unsupported TrueType glyph contour type: ${contourCount}.`)
  reader.s16(); reader.s16(); reader.s16(); reader.s16() // composite bbox

  const nextStack = new Set(stack)
  nextStack.add(glyphId)
  const contours: OutlineContour[] = []
  const parentPoints: OutlinePoint[] = []
  let flags = 0
  let guard = 0

  do {
    if (++guard > 128) throw new Error('Invalid TrueType composite glyph component list.')
    flags = reader.u16()
    const componentId = reader.u16()
    const xyArgs = (flags & ARGS_XY) !== 0
    let arg1: number
    let arg2: number
    if (flags & ARG_WORDS) {
      arg1 = xyArgs ? reader.s16() : reader.u16()
      arg2 = xyArgs ? reader.s16() : reader.u16()
    } else {
      arg1 = xyArgs ? reader.s8() : reader.u8()
      arg2 = xyArgs ? reader.s8() : reader.u8()
    }

    const matrix = { a: 1, b: 0, c: 0, d: 1 }
    if (flags & HAVE_SCALE) {
      matrix.a = matrix.d = reader.s16() / 16384
    } else if (flags & HAVE_XY_SCALE) {
      matrix.a = reader.s16() / 16384
      matrix.d = reader.s16() / 16384
    } else if (flags & HAVE_2X2) {
      matrix.a = reader.s16() / 16384
      matrix.c = reader.s16() / 16384
      matrix.b = reader.s16() / 16384
      matrix.d = reader.s16() / 16384
    }

    const componentContours = parseGlyphContours(font, componentId, nextStack, depth + 1)
    const componentPoints = componentContours.flat().map((p) => transformPoint(p, matrix, 0, 0))
    let dx = 0
    let dy = 0
    if (xyArgs) {
      dx = arg1
      dy = arg2
      if (flags & SCALED_OFFSET) {
        const tx = matrix.a * dx + matrix.c * dy
        const ty = matrix.b * dx + matrix.d * dy
        dx = tx
        dy = ty
      }
    } else {
      const parentAnchor = parentPoints[arg1]
      const componentAnchor = componentPoints[arg2]
      if (!parentAnchor || !componentAnchor) throw new Error('TrueType composite glyph uses an invalid point attachment.')
      dx = parentAnchor.x - componentAnchor.x
      dy = parentAnchor.y - componentAnchor.y
    }
    if (flags & ROUND_XY) {
      dx = Math.round(dx)
      dy = Math.round(dy)
    }

    const transformed = componentContours.map((contour) =>
      contour.map((point) => transformPoint(point, matrix, dx, dy)),
    )
    contours.push(...transformed)
    parentPoints.push(...transformed.flat())
  } while (flags & MORE_COMPONENTS)

  if (flags & HAVE_INSTRUCTIONS) {
    const instructionLength = reader.u16()
    for (let i = 0; i < instructionLength; i++) reader.u8()
  }
  return contours
}

function n(value: number): string {
  return Number(value.toFixed(3)).toString()
}

const glyphPathCache = new WeakMap<ParsedTtf, Map<number, string>>()

/** Convert one glyph's quadratic contours to SVG path data. */
export function glyphToSvgPath(font: ParsedTtf, glyphId: number): string {
  if (!Number.isInteger(glyphId) || glyphId < 0 || glyphId >= font.numGlyphs) {
    throw new Error('Invalid TrueType glyph id.')
  }
  let cache = glyphPathCache.get(font)
  if (!cache) {
    cache = new Map<number, string>()
    glyphPathCache.set(font, cache)
  }
  const cached = cache.get(glyphId)
  if (cached !== undefined) return cached
  const contours = parseGlyphContours(font, glyphId, new Set(), 0)
  const commands: string[] = []

  for (const contour of contours) {
    if (!contour.length) continue
    const first = contour[0]
    const last = contour[contour.length - 1]
    let start: OutlinePoint
    let sequence: OutlinePoint[]
    if (first.onCurve) {
      start = first
      sequence = contour.slice(1)
    } else if (last.onCurve) {
      start = last
      sequence = contour.slice(0, -1)
    } else {
      start = midpoint(last, first)
      sequence = contour
    }

    commands.push(`M${n(start.x)} ${n(-start.y)}`)
    let previousOff: OutlinePoint | null = null
    for (const point of sequence) {
      if (point.onCurve) {
        if (previousOff) {
          commands.push(`Q${n(previousOff.x)} ${n(-previousOff.y)} ${n(point.x)} ${n(-point.y)}`)
          previousOff = null
        } else {
          commands.push(`L${n(point.x)} ${n(-point.y)}`)
        }
      } else if (previousOff) {
        const implied = midpoint(previousOff, point)
        commands.push(`Q${n(previousOff.x)} ${n(-previousOff.y)} ${n(implied.x)} ${n(-implied.y)}`)
        previousOff = point
      } else {
        previousOff = point
      }
    }
    if (previousOff) {
      commands.push(`Q${n(previousOff.x)} ${n(-previousOff.y)} ${n(start.x)} ${n(-start.y)}`)
    } else {
      commands.push(`L${n(start.x)} ${n(-start.y)}`)
    }
    commands.push('Z')
  }
  const result = commands.join(' ')
  cache.set(glyphId, result)
  return result
}

export function glyphPathForText(font: ParsedTtf, character: string): string {
  const codepoint = character.codePointAt(0)
  if (codepoint === undefined) return ''
  const glyphId = font.glyphId(codepoint)
  if (glyphId === 0 && codepoint !== 0) {
    throw new Error(`The selected font does not contain “${character}” (U+${codepoint.toString(16).toUpperCase()}).`)
  }
  return glyphToSvgPath(font, glyphId)
}
