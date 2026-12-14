/**
 * Browser-side SVG text-to-outline export.
 *
 * The SVG is temporarily attached to an off-screen DOM node so the browser
 * can resolve SVG text layout (tspan positions, anchors, textPath and
 * rotation). Glyph outlines are then read from the exact TrueType face
 * requested through /api/fonts/ttf and emitted as ordinary SVG <path>s.
 */

import { parseTtf } from './pdf/ttf'
import { glyphToSvgPath } from './ttf-outline'
import type { ParsedTtf } from './pdf/ttf'
import type { PageData } from './types'
import { exportDesignToSVGs } from './svg-export'

const SVG_NS = 'http://www.w3.org/2000/svg'
const MAX_OUTLINE_TEXT_CHARS = 4_000

interface TextRun {
  node: Text
  parent: Element
  text: string
  family: string
  weight: number
  italic: boolean
  alias: string
}

interface LoadedOutlineFont {
  font: ParsedTtf
  alias: string
  syntheticItalic: boolean
}

const fontCache = new Map<string, Promise<LoadedOutlineFont>>()

function firstFamily(stack: string): string {
  const first = stack.split(',')[0]?.trim().replace(/^['"]|['"]$/g, '')
  return first || 'Inter'
}

function stableHash(value: string): string {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function styleFor(element: Element): CSSStyleDeclaration {
  return window.getComputedStyle(element)
}

function collectTextRuns(textElement: SVGTextElement): TextRun[] {
  const runs: TextRun[] = []
  const walk = (node: Node): void => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent ?? ''
        if (!text) continue
        const parent = child.parentElement ?? textElement
        const style = styleFor(parent)
        const weightValue = Number.parseInt(style.fontWeight, 10)
        const weight = Number.isFinite(weightValue)
          ? Math.max(400, Math.min(900, Math.round(weightValue / 100) * 100))
          : style.fontWeight === 'bold' ? 700 : 400
        runs.push({
          node: child as Text,
          parent,
          text,
          family: firstFamily(style.fontFamily),
          weight,
          italic: style.fontStyle === 'italic' || style.fontStyle === 'oblique',
          alias: '',
        })
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        walk(child)
      }
    }
  }
  walk(textElement)
  return runs
}

async function fetchOutlineFont(
  family: string,
  weight: number,
  italic: boolean,
  text: string,
): Promise<LoadedOutlineFont> {
  const key = `${family}|w${weight}|${italic ? 1 : 0}|${text}`
  const cached = fontCache.get(key)
  if (cached) return cached

  const promise = (async () => {
    const params = new URLSearchParams({
      family,
      weight: String(weight),
      italic: italic ? '1' : '0',
      text,
    })
    let lookup = await fetch(`/api/fonts/ttf?${params.toString()}`, { cache: 'force-cache' })
    // Some families (including many CJK families) have no native italic
    // face. Fall back to regular TTF and synthesize the slant in SVG paths.
    if (!lookup.ok && italic) {
      params.set('italic', '0')
      lookup = await fetch(`/api/fonts/ttf?${params.toString()}`, { cache: 'force-cache' })
    }
    if (!lookup.ok) throw new Error(`Could not find a TrueType font for “${family}” (HTTP ${lookup.status}). Register a full-coverage local TTF font or choose another font.`)
    const data = (await lookup.json()) as { url?: string; italic?: boolean }
    if (
      typeof data.url !== 'string' ||
      !(data.url.startsWith('https://fonts.gstatic.com/') || data.url.startsWith('/api/fonts/site/'))
    ) {
      throw new Error(`The font resolver returned an unsupported URL for “${family}”.`)
    }

    const response = await fetch(data.url, { cache: 'force-cache' })
    if (!response.ok) throw new Error(`Could not download the TrueType font for “${family}”.`)
    const buffer = await response.arrayBuffer()
    if (buffer.byteLength > 32 * 1024 * 1024) throw new Error(`The font file for “${family}” is larger than 32 MB.`)
    const bytes = new Uint8Array(buffer)
    const font = parseTtf(bytes)
    const alias = `CanvixOutline_${stableHash(key)}`
    // Site-font manifests currently provide weight files but no separate
    // italic files. Let the browser synthesize oblique for those faces and
    // apply the same small shear to the vector outline.
    const actualItalic = data.italic === true
    const face = new FontFace(alias, buffer, {
      weight: String(weight),
      style: actualItalic ? 'italic' : 'normal',
    })
    await face.load()
    document.fonts.add(face)
    return { font, alias, syntheticItalic: italic && !actualItalic }
  })()

  fontCache.set(key, promise)
  try {
    return await promise
  } catch (error) {
    fontCache.delete(key)
    throw error
  }
}

function normalizePaint(value: string): string {
  if (!value.startsWith('url(')) return value
  const fragment = value.match(/#([^)'"]+)/)
  return fragment ? `url(#${fragment[1]})` : value
}

function setPathStyle(path: SVGPathElement, style: CSSStyleDeclaration): void {
  const properties = [
    'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width',
    'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
    'stroke-dasharray', 'paint-order', 'opacity', 'visibility', 'display',
  ]
  for (const name of properties) {
    const value = style.getPropertyValue(name)
    if (value && value !== 'normal') {
      path.setAttribute(name, name === 'fill' || name === 'stroke' ? normalizePaint(value) : value)
    }
  }
}

const TEXT_ONLY_ATTRS = new Set([
  'x', 'y', 'dx', 'dy', 'rotate', 'textLength', 'lengthAdjust',
  'text-anchor', 'dominant-baseline', 'alignment-baseline',
  'font-family', 'font-size', 'font-weight', 'font-style',
  'font-variant', 'font-stretch', 'letter-spacing', 'word-spacing',
  'text-decoration', 'direction', 'unicode-bidi', 'writing-mode',
  'xml:space',
])

function makeOutlineGroup(source: SVGTextElement): SVGGElement {
  const group = document.createElementNS(SVG_NS, 'g')
  for (const attribute of Array.from(source.attributes)) {
    if (!TEXT_ONLY_ATTRS.has(attribute.name)) group.setAttribute(attribute.name, attribute.value)
  }
  return group
}

function toCodepoints(text: string): string[] {
  return Array.from(text)
}

function isControlWhitespace(char: string): boolean {
  return char === '\n' || char === '\r' || char === '\t'
}

function isEmoji(char: string): boolean {
  return /\p{Extended_Pictographic}/u.test(char)
}

/**
 * Convert every SVG text node in a standalone SVG string into path geometry.
 * Fails closed when a font is missing or a requested glyph is absent; it
 * never silently exports a partially outlined document.
 */
export async function outlineSvgText(svg: string): Promise<{ svg: string; converted: number }> {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    throw new Error('SVG text outlining is available in the browser only.')
  }

  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
  if (parsed.querySelector('parsererror')) throw new Error('Could not parse the generated SVG.')
  const root = parsed.documentElement as unknown as SVGSVGElement
  if (root.localName !== 'svg') throw new Error('The generated document is not an SVG.')

  const width = Number.parseFloat(root.getAttribute('width') ?? '1080') || 1080
  const height = Number.parseFloat(root.getAttribute('height') ?? '1080') || 1080
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:${height}px;overflow:hidden;visibility:hidden;pointer-events:none;`
  root.style.width = `${width}px`
  root.style.height = `${height}px`
  host.appendChild(root)
  document.body.appendChild(host)

  try {
    const textElements = Array.from(root.querySelectorAll('text')) as SVGTextElement[]
    const allRuns = textElements.map(collectTextRuns)
    const totalChars = allRuns.flat().reduce((sum, run) => sum + toCodepoints(run.text).length, 0)
    const emojiRun = allRuns.flat().find((run) => toCodepoints(run.text).some(isEmoji))
    if (emojiRun) throw new Error('Color emoji cannot be converted to monochrome font outlines. Replace emoji stickers with vector icons or images before outlining.')
    if (totalChars > MAX_OUTLINE_TEXT_CHARS) {
      throw new Error(`This design contains ${totalChars.toLocaleString()} text characters. SVG outline export currently supports up to ${MAX_OUTLINE_TEXT_CHARS.toLocaleString()} characters per file.`)
    }

    const requests = new Map<string, { family: string; weight: number; italic: boolean; text: Set<string> }>()
    for (const run of allRuns.flat()) {
      const key = `${run.family}|w${run.weight}|${run.italic ? 1 : 0}`
      let request = requests.get(key)
      if (!request) {
        request = { family: run.family, weight: run.weight, italic: run.italic, text: new Set() }
        requests.set(key, request)
      }
      for (const char of toCodepoints(run.text)) {
        if (!isControlWhitespace(char)) request.text.add(char)
      }
    }

    const loaded = new Map<string, LoadedOutlineFont>()
    await Promise.all(Array.from(requests.entries()).map(async ([key, request]) => {
      const text = Array.from(request.text).join('')
      if (!text) return
      loaded.set(key, await fetchOutlineFont(request.family, request.weight, request.italic, text))
    }))

    for (const runs of allRuns) {
      for (const run of runs) {
        const key = `${run.family}|w${run.weight}|${run.italic ? 1 : 0}`
        const face = loaded.get(key)
        if (!face) continue
        run.alias = face.alias
        ;(run.parent as SVGElement).style.fontFamily = face.alias
      }
    }
    await document.fonts.ready

    let converted = 0
    for (let elementIndex = 0; elementIndex < textElements.length; elementIndex++) {
      const textElement = textElements[elementIndex]
      const runs = allRuns[elementIndex]
      if (!runs.length) {
        textElement.remove()
        continue
      }
      const numberOfChars = textElement.getNumberOfChars()
      const expected = runs.reduce((sum, run) => sum + toCodepoints(run.text).length, 0)
      if (numberOfChars !== expected) {
        throw new Error('The browser could not map SVG text positions reliably. Try removing unusual ligatures or emoji before outlining.')
      }

      const group = makeOutlineGroup(textElement)
      let charIndex = 0
      for (const run of runs) {
        const key = `${run.family}|w${run.weight}|${run.italic ? 1 : 0}`
        const face = loaded.get(key)
        if (!face) {
          charIndex += toCodepoints(run.text).length
          continue
        }
        const style = styleFor(run.parent)
        const fontSize = Number.parseFloat(style.fontSize) || 16
        const scale = fontSize / face.font.unitsPerEm
        const chars = toCodepoints(run.text)
        for (const char of chars) {
          const currentIndex = charIndex++
          if (isControlWhitespace(char)) continue
          if (isEmoji(char)) throw new Error(`Color emoji “${char}” cannot be converted to a monochrome font outline. Replace it with a vector icon or image and retry.`)
          const position = textElement.getStartPositionOfChar(currentIndex)
          const rotation = textElement.getRotationOfChar(currentIndex)
          const codepoint = char.codePointAt(0)
          if (codepoint === undefined) continue
          const glyphId = face.font.glyphId(codepoint)
          if (glyphId === 0 && codepoint !== 0) {
            throw new Error(`Font “${run.family}” does not contain “${char}”. Configure a full-coverage local TTF in CANVIX_CUSTOM_FONTS and retry.`)
          }
          const pathData = glyphToSvgPath(face.font, glyphId)
          if (!pathData) continue
          const path = document.createElementNS(SVG_NS, 'path')
          path.setAttribute('d', pathData)
          path.setAttribute(
            'transform',
            `translate(${position.x.toFixed(3)} ${position.y.toFixed(3)}) rotate(${rotation.toFixed(3)})${face.syntheticItalic ? ' skewX(-12)' : ''} scale(${scale.toFixed(7)} ${scale.toFixed(7)})`,
          )
          setPathStyle(path, style)
          group.appendChild(path)
          converted += 1
        }
      }
      textElement.replaceWith(group)
    }

    return {
      svg: new XMLSerializer().serializeToString(root),
      converted,
    }
  } finally {
    host.remove()
  }
}


/** Serialize pages and convert every supported text glyph to vector paths. */
export async function exportDesignToOutlinedSVGs(
  pages: PageData[],
  designWidth: number,
  designHeight: number,
): Promise<string[]> {
  const editable = exportDesignToSVGs(pages, designWidth, designHeight)
  const outlined = await Promise.all(editable.map((svg) => outlineSvgText(svg)))
  return outlined.map((result) => result.svg)
}
