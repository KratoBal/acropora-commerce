import { describe, expect, it } from "vitest"

import { elavultLap } from "./elavult-lap"

/*
  AZ ELAVULT LAP FELISMERESE (V2, 2026-12-17). MI PIROSIT: ha a mert hibaszoveg (a Next.js 409-es "Server Action ... was not found on the
  server", `UnrecognizedActionError`) nem ismerheto fel; ha egy masik hiba (halozat, 500) is elavult lapnak latszik.
*/
describe("elavultLap", () => {
  it("felismeri a regi build Server Action hibajat, nevrol es szovegrol", () => {
    expect(elavultLap({ name: "UnrecognizedActionError", message: "x" })).toBe(
      true,
    )
    expect(
      elavultLap(
        new Error(
          'Server Action "6000125300cf42739fc900cdb67229175353ba2821" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action',
        ),
      ),
    ).toBe(true)
  })

  it("mas hibat nem tart elavult lapnak", () => {
    expect(elavultLap(new Error("fetch failed"))).toBe(false)
    expect(
      elavultLap(
        new Error("An error occurred in the Server Components render."),
      ),
    ).toBe(false)
    expect(elavultLap(null)).toBe(false)
  })
})
