/**
 * Script detection and known CJK-capable font families.
 *
 * The catalog contains many Latin fonts. Browser fallback can make
 * those fonts appear to render Chinese, but SVG outlining and PDF font
 * embedding need the selected family itself to contain the glyphs.
 * Keep the AI layout engine on an explicit CJK family for CJK copy.
 */

const CJK_TEXT_RE = /[\u1100-\u11FF\u2E80-\uA4CF\uA960-\uA97F\uAC00-\uD7FF\uF900-\uFAFF\uFE10-\uFE6F\uFF01-\uFF60\uFFE0-\uFFE6\u{20000}-\u{3FFFD}]/u

const CJK_FONT_FAMILIES = new Set([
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

export function containsCjkText(text: string): boolean {
  return CJK_TEXT_RE.test(text)
}

export function supportsCjkFontFamily(family: string): boolean {
  return CJK_FONT_FAMILIES.has(family)
}
