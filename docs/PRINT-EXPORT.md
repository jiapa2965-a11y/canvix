# Print-ready PNG and SVG text outlines

This fork adds two export controls to the editor's Download dialog.

## PNG: exact pixels and print metadata

Select **PNG**, then choose one of three sizing modes:

- **Scale** keeps the existing 1× / 2× / 3× workflow.
- **Pixels** accepts exact width and height in pixels and includes 4K landscape and portrait presets.
- **Print size** accepts millimetres and calculates pixel dimensions from the selected DPI.

The PNG writer adds a standards-compliant `pHYs` chunk. PNG stores resolution as pixels per metre, so the exporter converts DPI using `round(dpi / 0.0254)`. The image pixel dimensions are rendered separately; DPI metadata does not create detail that is absent from the source design.

Artwork is fitted without distortion. When the requested output aspect ratio differs from the design, the remaining area is white or transparent according to the background setting.

### Browser safety limits

To avoid tab crashes, raster export is limited to 16,384 pixels per side and 64 megapixels per file. A3 at 300 DPI fits within this limit. Large-format banners and roll-ups should use the print provider's recommended resolution; the 800 × 2,000 mm preset selects 150 DPI.

For very large print jobs, prefer SVG or PDF when the artwork is primarily vector. Photographs remain raster images and need sufficient source resolution.

## SVG: editable text or outlined text

Select **SVG → Convert text to outlines** to convert text glyphs to SVG path geometry. The exporter:

1. Uses the browser's SVG text layout to preserve line breaks, tspan positioning, text anchors and textPath placement.
2. Requests a text-specific TrueType subset from `/api/fonts/ttf` so the returned font contains the poster's used characters.
3. Parses TrueType `glyf` contours and emits quadratic Bézier path commands.
4. Fails closed if a font or glyph is missing. It does not silently replace missing glyphs with a different character.

The glyph parser supports TrueType glyf outlines, simple contours, composite glyph transforms and point-matched composite components. CFF-flavoured OTF, WOFF/WOFF2, color emoji and unsupported font formats cannot be outlined by this first implementation. Replace color emoji with a vector icon or image before exporting.

### Reliable Chinese font setup

The font catalog includes **Noto Sans SC**, **Noto Serif SC**, **LXGW WenKai**, **ZCOOL XiaoWei**, **ZCOOL QingKe HuangYou** and **ZCOOL KuaiLe**, alongside the existing Chinese handwriting families. The AI design generator detects CJK copy and chooses Noto Sans SC / Noto Serif SC automatically. The general AI plan normalizer also replaces Latin-only font selections when the text contains CJK characters.

For a Netlify-hosted deployment, start with these catalog families. They load on demand through Google Fonts, and the SVG outline route requests a character-specific TrueType subset. The browser and server must be able to reach Google Fonts for font loading and outlining. If the deployment needs offline font access or Google Fonts is unreachable, register full-coverage local TrueType files as described below.

Google Fonts can return text-specific subsets. For the most reliable Chinese print workflow, register a full-coverage TrueType font on the Canvix server:

```json
[
  {
    "family": "Noto Sans SC Local",
    "category": "sans",
    "weights": {
      "400": "NotoSansSC-Regular.ttf",
      "700": "NotoSansSC-Bold.ttf"
    }
  },
  {
    "family": "Noto Serif SC Local",
    "category": "serif",
    "weights": {
      "400": "NotoSerifSC-Regular.ttf",
      "700": "NotoSerifSC-Bold.ttf"
    }
  }
]
```

Mount the manifest and licensed `.ttf` files in the directory configured by `CANVIX_CUSTOM_FONTS`. The existing site-font registry exposes the files through the same-origin font route. Keep the font licence notices with the deployment.

SVG outlining currently supports up to 4,000 text characters per file. If a selected font does not contain a used character, the export stops and identifies the missing glyph rather than producing an incomplete outline.

## Validation checklist

- PNG output dimensions equal the requested pixel dimensions.
- PNG `pHYs` metadata contains the requested DPI (within PNG's integer pixels-per-metre precision).
- Aspect ratio is preserved; no artwork is stretched.
- SVG outlined mode emits paths instead of text elements for supported text.
- SVG editable mode retains text elements.
- Missing glyphs, unsupported color emoji and oversized exports produce actionable errors.
