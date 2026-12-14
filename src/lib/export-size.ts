/**
 * Physical and raster export sizing helpers.
 * Browser-safe: no Node APIs or native canvas dependencies.
 */

export const MAX_PNG_DIMENSION = 16_384
export const MAX_PNG_PIXELS = 64_000_000

export function mmToPixels(mm: number, dpi: number): number {
  if (!Number.isFinite(mm) || mm <= 0) throw new Error('Physical dimensions must be positive numbers.')
  if (!Number.isFinite(dpi) || dpi <= 0 || dpi > 2400) throw new Error('DPI must be between 1 and 2400.')
  return Math.max(1, Math.round((mm / 25.4) * dpi))
}

export function cmToPixels(cm: number, dpi: number): number {
  return mmToPixels(cm * 10, dpi)
}

export function fitScale(
  designWidth: number,
  designHeight: number,
  targetWidth: number,
  targetHeight: number,
): number {
  if (![designWidth, designHeight, targetWidth, targetHeight].every((n) => Number.isFinite(n) && n > 0)) {
    throw new Error('Canvas and output dimensions must be positive numbers.')
  }
  return Math.min(targetWidth / designWidth, targetHeight / designHeight)
}

export function validatePngDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('PNG width and height must be positive whole pixels.')
  }
  if (width > MAX_PNG_DIMENSION || height > MAX_PNG_DIMENSION) {
    throw new Error(`PNG dimensions exceed the browser-safe limit of ${MAX_PNG_DIMENSION.toLocaleString()} px per side.`)
  }
  if (width * height > MAX_PNG_PIXELS) {
    throw new Error(`PNG export exceeds the ${(MAX_PNG_PIXELS / 1_000_000).toFixed(0)} megapixel browser-safe limit. Use a lower DPI or export SVG/PDF.`)
  }
}
