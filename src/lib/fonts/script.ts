/**
 * Script detection and known Chinese-capable font families.
 *
 * The catalog contains many Latin fonts. Browser fallback can make
 * those fonts appear to render Chinese, but SVG outlining and PDF font
 * embedding need the selected family itself to contain the glyphs.
 * Keep the AI layout engine on an explicit Chinese family for Chinese copy.
 */

const CHINESE_TEXT_RE = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF01-\uFF60\uFFE0-\uFFE6\u{20000}-\u{3FFFD}]/u

const CHINESE_FONT_FAMILIES = new Set([
  'Noto Sans SC',
  'Noto Serif SC',
  'LXGW WenKai',
  'Liu Jian Mao Cao',
  'Long Cang',
  'Ma Shan Zheng',
  'ZCOOL XiaoWei',
  'ZCOOL QingKe HuangYou',
  'ZCOOL KuaiLe',
])

export function containsChineseText(text: string): boolean {
  return CHINESE_TEXT_RE.test(text)
}

export function supportsChineseFontFamily(family: string): boolean {
  return CHINESE_FONT_FAMILIES.has(family)
}
