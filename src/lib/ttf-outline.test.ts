import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseTtf } from './pdf/ttf'
import { glyphPathForText } from './ttf-outline'

describe('TrueType SVG outlines', () => {
  const bytes = new Uint8Array(readFileSync(join(process.cwd(), 'tests/fixtures/fonts/inter-700.ttf')))
  const font = parseTtf(bytes)

  it('converts a simple Latin glyph to quadratic SVG paths', () => {
    const path = glyphPathForText(font, 'O')
    expect(path).toMatch(/^M/)
    expect(path).toContain('Q')
    expect(path).toContain('Z')
  })

  it('resolves composite accented glyph components', () => {
    expect(glyphPathForText(font, 'é')).toContain('Q')
  })

  it('keeps empty space glyphs empty', () => {
    expect(glyphPathForText(font, ' ')).toBe('')
  })

  it('rejects a missing glyph instead of silently substituting a different shape', () => {
    expect(() => glyphPathForText(font, '中')).toThrow(/does not contain/)
  })
})
