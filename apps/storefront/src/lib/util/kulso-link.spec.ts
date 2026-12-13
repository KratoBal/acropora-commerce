import { describe, expect, it } from "vitest"

import { kulsoCsatornaCim } from "./kulso-link"

/**
 * A SLIDE-GOMB KIFELE VEZETO CIME (A v2). MI PIROSIT: ha a nem YouTube/Facebook host, a http, a hasonlo host (`youtube.com.evil.example`), a hitelesites, a szokoz, a script-sema, a boltut vagy a
 * 300 karakternel hosszabb cim kulso linkke valna; ha a pontos csatorna-cimek valamelyike kiesne.
 */
describe("kulsoCsatornaCim", () => {
  it("an https address on exactly a YouTube or a Facebook host", () => {
    for (const ok of [
      "https://www.youtube.com/@acropora",
      "https://youtube.com/channel/UCtQwjyC9gaFl2kPsp5ZVxZQ",
      "https://m.youtube.com/watch?v=abc",
      "https://youtu.be/abcdefghijk",
      "https://www.facebook.com/acropora",
      "https://facebook.com/acropora",
      "https://m.facebook.com/acropora",
    ])
      expect(kulsoCsatornaCim(ok)).toBe(new URL(ok).toString())
  })

  it("nothing else", () => {
    for (const rossz of [
      "http://www.youtube.com/x",
      "https://youtube.com.evil.example/x",
      "https://www.youtube.com@evil.example/x",
      "https://user:pw@www.youtube.com/x",
      "https://evil.example/www.youtube.com",
      "https://instagram.com/acropora",
      "javascript:alert(1)",
      "https://www.youtube.com/a b",
      "/hu/termek/x",
      "//www.youtube.com/x",
      "https://www.youtube.com/" + "a".repeat(300),
      "",
      null,
      undefined,
      7,
    ])
      expect([rossz, kulsoCsatornaCim(rossz)]).toEqual([rossz, null])
  })
})
