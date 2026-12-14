import { describe, expect, it } from 'vitest'
import { containsChineseText, supportsChineseFontFamily } from './script'

describe('CJK script and font helpers', () => {
  it('detects Chinese copy', () => {
    expect(containsChineseText('上海健康医学院')).toBe(true)
    expect(containsChineseText('Canvix poster')).toBe(false)
  })

  it('recognizes Chinese font families used by the editor catalog', () => {
    expect(supportsChineseFontFamily('Noto Sans SC')).toBe(true)
    expect(supportsChineseFontFamily('Noto Serif SC')).toBe(true)
    expect(supportsChineseFontFamily('LXGW WenKai')).toBe(true)
    expect(supportsChineseFontFamily('Poppins')).toBe(false)
  })
})
