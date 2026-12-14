import { describe, expect, it } from 'vitest'
import { containsCjkText, supportsCjkFontFamily } from './script'

describe('CJK script and font helpers', () => {
  it('detects Chinese, Japanese and Hangul copy', () => {
    expect(containsCjkText('上海健康医学院')).toBe(true)
    expect(containsCjkText('未来の医療')).toBe(true)
    expect(containsCjkText('건강한 디자인')).toBe(true)
    expect(containsCjkText('Canvix poster')).toBe(false)
  })

  it('recognizes CJK font families used by the editor catalog', () => {
    expect(supportsCjkFontFamily('Noto Sans SC')).toBe(true)
    expect(supportsCjkFontFamily('Noto Serif SC')).toBe(true)
    expect(supportsCjkFontFamily('LXGW WenKai')).toBe(true)
    expect(supportsCjkFontFamily('Poppins')).toBe(false)
  })
})
