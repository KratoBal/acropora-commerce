import { describe, expect, it } from "vitest"

import { feliratkozasFejlec } from "./feliratkozas-fejlec"

/*
  WHAT TURNS THIS RED: the value no longer the one the backend takes (`sign-up-gate.unit.spec.ts` holds the same recorded one); a header made of
  nothing when the secret is missing.
*/
describe("a feliratkozások fejléce", () => {
  it("a rögzített érték (a háttér ugyanezt fogadja)", () => {
    expect(
      feliratkozasFejlec(
        { STOREFRONT_REVALIDATE_SECRET: ` ${"t".repeat(32)} ` } as never,
        1_766_000_000_999,
      ),
    ).toEqual({
      "x-acropora-sign-up":
        "1766000000.dfe23c828064144fb622ba6dde701b43c91e54c5e7dcff67fc32df6fc8c01b45",
    })
  })
  it("titok nélkül nincs fejléc", () => {
    expect(feliratkozasFejlec({} as never)).toEqual({})
    expect(
      feliratkozasFejlec({ STOREFRONT_REVALIDATE_SECRET: " " } as never),
    ).toEqual({})
  })
})
