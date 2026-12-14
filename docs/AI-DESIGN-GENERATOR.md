# AI design generator

The editor's top bar now includes **AI 设计**. It is also available from **File → AI design from prompt**.

## Setup

1. Sign in with an administrator account and open /admin/ai.
2. Configure a text provider and a model in the Text slot.
3. In Feature switches, enable **AI design generator**.
4. Optionally configure a Vision provider. The text model plans and revises the design; the Vision slot reviews a rendered preview. Without Vision, the UI reports that visual verification was unavailable and still shows the deterministic checks.

Provider credentials are resolved server-side. The browser calls the same-origin /api/ai/design-agent route and does not receive the provider API key.

## Create a design

1. Open a design in the editor and click **AI 设计**.
2. Describe the subject, exact required copy, palette, visual style and any restrictions.
3. Choose the current canvas size, a print/social preset, or custom pixel dimensions. A dimension written explicitly in the prompt takes precedence.
4. Generate. The agent extracts a brief, creates a DesignSpec, compiles editable native elements, checks exact text, colors, canvas bounds, overlap, text fit and contrast, then performs up to three bounded correction rounds.
5. Review the SVG preview, check report and warnings. Apply only when the deterministic checks pass.
6. Choose **替换当前页** or **添加为新页**. If the generated dimensions differ, applying the result updates the design dimensions.

The generated titles, body copy, shapes and color blocks remain editable in the editor. AI output is a starting design and should still receive a human visual review before printing or publication. A4 and A3 presets use a 150 dpi base; adding “300 DPI” to the prompt doubles their pixel dimensions while preserving the paper size. Explicit pixel dimensions take precedence.

## Chinese and CJK typography

The font catalog includes Noto Sans SC, Noto Serif SC, LXGW WenKai and ZCOOL display families. The deterministic compiler selects Noto Sans SC / Noto Serif SC for Chinese copy, and the AI plan normalizer replaces Latin-only font choices when a text node contains Chinese characters. Layout width estimation and SVG export wrapping account for full-width glyphs and space-free Chinese sentences.

For vector print output, use Noto Sans SC or Noto Serif SC and export through SVG Convert text to outlines or PDF. Google Fonts must be reachable for on-demand font loading and TrueType subset retrieval. PNG print-size export writes the selected DPI into the PNG pHYs metadata; select the pixel dimensions needed for the actual print size.

## Checks and limitations

- Exact required copy is preserved character-for-character.
- Required colors must appear in the generated page.
- Text that cannot fit is reported as a failure. The engine does not silently truncate required copy.
- Visual critique is optional and is reported honestly when unavailable.
- Chinese glyph outlining requires a supported TrueType font with the requested glyphs. Unsupported CFF/WOFF/color-emoji fonts fail closed.
