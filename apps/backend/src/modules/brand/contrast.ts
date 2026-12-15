/**
 * THE BRAND PAGE'S ACCENT COLOUR MUST CARRY WHITE TEXT AT 4.5:1 (card 15b5ad54, Picasso's template: acrobot 73935). The OS checks it when the brand is saved; the shop checks it
 * AGAIN (a second lock): a weaker colour from any writer never reaches the storefront's CSS. WCAG 2.x relative luminance, the contrast of the colour with white.
 */
export const ACCENT_MIN_CONTRAST = 4.5

const HEX = /^#[0-9a-fA-F]{6}$/

export const isHexColor = (value: unknown): value is string =>
  typeof value === "string" && HEX.test(value)

const channel = (c: number): number => {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}

export const contrastWithWhite = (hex: string): number => {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  const luminance = 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
  return 1.05 / (luminance + 0.05)
}

/** `#rrggbb` that carries white text at 4.5:1, or `null`. */
export const accentOrNull = (value: unknown): string | null =>
  isHexColor(value) && contrastWithWhite(value) >= ACCENT_MIN_CONTRAST ? value.toLowerCase() : null
