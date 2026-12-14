import { describe, expect, it } from 'vitest'
import { extractBrief } from './brief'

describe('Chinese poster format detection', () => {
  it('recognizes A4 portrait and preserves exact Chinese title text', () => {
    const brief = extractBrief('设计一张A4竖版海报，主标题“青春逐梦”')
    expect(brief.format).toBe('a4')
    expect(brief.dimensions).toMatchObject({ width: 1240, height: 1754 })
    expect(brief.requiredTexts.map((item) => item.text)).toContain('青春逐梦')
    expect(brief.designType).toBe('poster')
  })

  it('recognizes A4 landscape before the generic A4 preset', () => {
    const brief = extractBrief('设计一张A4横版海报')
    expect(brief.format).toBe('a4-landscape')
    expect(brief.dimensions).toMatchObject({ width: 1754, height: 1240 })
  })

  it('recognizes A3 portrait and landscape', () => {
    expect(extractBrief('A3竖版海报').dimensions).toMatchObject({ width: 1754, height: 2480 })
    expect(extractBrief('A3横版海报').dimensions).toMatchObject({ width: 2480, height: 1754 })
  })

  it('recognizes Chinese vertical, horizontal, square and 16:9 formats', () => {
    expect(extractBrief('设计一张竖版海报').dimensions).toMatchObject({ width: 1080, height: 1920 })
    expect(extractBrief('设计一张横版主视觉').dimensions).toMatchObject({ width: 1920, height: 1080 })
    expect(extractBrief('设计一张方形海报').dimensions).toMatchObject({ width: 1080, height: 1080 })
    expect(extractBrief('设计一张16:9横版主视觉').dimensions).toMatchObject({ width: 1920, height: 1080 })
  })

  it('scales print paper presets when the prompt specifies DPI', () => {
    expect(extractBrief('A4海报，300DPI').dimensions).toMatchObject({ width: 2480, height: 3508 })
    expect(extractBrief('A4横版海报，300 dpi').dimensions).toMatchObject({ width: 3508, height: 2480 })
    expect(extractBrief('宣传海报，300dpi').dimensions).toMatchObject({ width: 2480, height: 3508 })
  })

  it('keeps explicit pixel dimensions ahead of a named paper preset', () => {
    const brief = extractBrief('设计一张A4海报，画布尺寸1920×1080 px')
    expect(brief.dimensions).toMatchObject({ width: 1920, height: 1080 })
  })
})
