import { describe, expect, it } from "vitest"

import { kontrasztFeherrel, markaSzin } from "./marka-szin"

/** A MARKA SZINE A CSS-BEN (card 15b5ad54). MI PIROSIT: ha a negy marka egyik szine elveszne; ha a gyenge (a Modern Reef narancs, 2,2:1) vagy a rossz alaku ertek stilus-attributumba jutna; ha a fekete/feher kontraszt hibas. */
describe("markaSzin", () => {
  it("passes the four brands' colours, lower-cased", () => {
    for (const hex of ["#6b2f8f", "#1c5d8c", "#4a5159", "#1a4a86"])
      expect(markaSzin(hex)).toBe(hex)
    expect(markaSzin("#6B2F8F")).toBe("#6b2f8f")
  })

  it("drops a weak colour and anything that is not #rrggbb (it goes into a style attribute)", () => {
    expect(kontrasztFeherrel("#ff9500")).toBeLessThan(4.5)
    expect(markaSzin("#ff9500")).toBeNull()
    for (const rossz of [
      "red",
      "#fff",
      "#12345",
      "#1234567",
      "#6b2f8f; background:url(x)",
      "var(--x)",
      "",
      null,
      undefined,
      5,
    ])
      expect(markaSzin(rossz)).toBeNull()
  })

  it("black is 21:1, white 1:1", () => {
    expect(kontrasztFeherrel("#000000")).toBeCloseTo(21, 1)
    expect(kontrasztFeherrel("#ffffff")).toBeCloseTo(1, 5)
  })
})
