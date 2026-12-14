import { describe, expect, it } from 'vitest'
import { compileSpec } from './compile'
import type { DesignSpec } from '@/lib/design-spec/types'
import type { TextElement } from '@/lib/types'

const spec: DesignSpec = {
  version: 'v2',
  name: '中文海报',
  format: { width: 1080, height: 1350, preset: 'poster' },
  palette: { seeds: ['#174A7E', '#02A6B2'], mood: 'cool' },
  typography: { scale: 1.25 },
  blocks: [{
    kind: 'hero',
    weight: 4,
    content: [
      { role: 'headline', source: 'user-required', text: '上海健康医学院' },
      { role: 'subline', source: 'user-required', text: '科学睡眠，健康生活' },
      { role: 'cta', source: 'user-required', text: '了解更多' },
    ],
  }],
}

describe('design-engine CJK generation', () => {
  it('keeps exact Chinese copy and assigns fonts with real glyph coverage', () => {
    const result = compileSpec(spec)
    const texts = result.pages[0].elements.filter((element): element is TextElement => element.type === 'text')
    expect(texts.map((element) => element.text)).toEqual([
      '上海健康医学院',
      '科学睡眠，健康生活',
      '了解更多',
    ])
    expect(texts.some((element) => element.fontFamily === 'Noto Sans SC')).toBe(true)
    expect(texts.every((element) => element.fontFamily === 'Noto Sans SC')).toBe(true)
    expect(result.checks.exactTexts.every((item) => item.found)).toBe(true)
  })
})
