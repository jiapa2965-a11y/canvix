import { describe, expect, it } from 'vitest'
import { exportPageToSVG } from '@/lib/svg-export'
import { createTextElement, type PageData } from '@/lib/types'

describe('SVG export of Chinese text', () => {
  it('hard-wraps a space-free Chinese text node into vector text lines', () => {
    const text = createTextElement({
      text: '上海健康医学院校园文化活动',
      x: 0,
      y: 0,
      width: 120,
      height: 300,
      fontSize: 30,
      fontFamily: 'Noto Sans SC',
      fill: '#111111',
      align: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      spans: null,
    })
    const page: PageData = {
      id: 'cjk-page',
      background: { type: 'solid', color: '#FFFFFF' },
      elements: [text],
    }
    const svg = exportPageToSVG(page, 120, 300)
    const tspans = svg.match(/<tspan /g) ?? []
    expect(tspans.length).toBeGreaterThan(1)
    expect(svg).toContain('font-family="Noto Sans SC"')
    const textContent = svg
      .split(/<tspan[^>]*>/)
      .slice(1)
      .map((line) => line.split('</tspan>')[0] ?? '')
      .join('')
    expect(textContent).toBe('上海健康医学院校园文化活动')
  })
})
