import { ACCENT_MIN_CONTRAST, accentOrNull, contrastWithWhite, isHexColor } from "../../contrast"

/**
 * THE ACCENT COLOUR'S CONTRAST WITH WHITE (card 15b5ad54). What turns these red: one of the four brands' colours refused; a weak colour (the Modern Reef orange, 2.2:1) let through; a colour that is no #rrggbb let through;
 * the white itself computed wrong (21:1 for black, 1:1 for white).
 */
describe("contrastWithWhite", () => {
  it("is 21:1 for black and 1:1 for white", () => {
    expect(contrastWithWhite("#000000")).toBeCloseTo(21, 1)
    expect(contrastWithWhite("#ffffff")).toBeCloseTo(1, 5)
  })

  it("the four brands' colours carry white text (Picasso's table)", () => {
    for (const [hex, min] of [
      ["#6b2f8f", 8.6],
      ["#1c5d8c", 7.0],
      ["#4a5159", 8.0],
      ["#1a4a86", 8.8],
    ] as const) {
      expect(contrastWithWhite(hex)).toBeGreaterThanOrEqual(min)
      expect(accentOrNull(hex)).toBe(hex)
    }
  })

  it("a weak colour is dropped: the Modern Reef orange (about 2.2:1) and a light grey", () => {
    expect(contrastWithWhite("#ff9500")).toBeLessThan(ACCENT_MIN_CONTRAST)
    expect(accentOrNull("#ff9500")).toBeNull()
    expect(accentOrNull("#cccccc")).toBeNull()
  })

  it("only #rrggbb is a colour", () => {
    for (const bad of ["red", "#fff", "#12345", "#1234567", "6b2f8f", "", null, undefined, 5])
      expect(isHexColor(bad)).toBe(false)
    expect(accentOrNull("#6B2F8F")).toBe("#6b2f8f")
  })
})
