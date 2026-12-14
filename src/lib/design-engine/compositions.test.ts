import { describe, expect, it } from 'vitest'
import { estimateTextWidth, wrapLines } from './compositions'

describe('design-engine CJK text geometry', () => {
  it('uses full-em advances for Chinese glyphs while retaining Latin estimates', () => {
    expect(estimateTextWidth('中文', 20)).toBe(40)
    expect(estimateTextWidth('AB', 20)).toBeCloseTo(24.8, 6)
  })

  it('wraps Chinese sentences at glyph boundaries without changing the copy', () => {
    const source = '上海健康医学院校园文化活动'
    const lines = wrapLines(source, 80, 40)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join('')).toBe(source)
    for (const line of lines) {
      expect(estimateTextWidth(line, 40)).toBeLessThanOrEqual(80)
    }
  })

  it('keeps normal space-delimited Latin wrapping', () => {
    const lines = wrapLines('A clean poster headline', 100, 20)
    expect(lines.join(' ')).toBe('A clean poster headline')
    expect(lines.length).toBeGreaterThan(1)
  })
})
