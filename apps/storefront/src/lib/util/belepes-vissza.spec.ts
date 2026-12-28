import { describe, expect, it } from "vitest"

import { visszaKulcsE, visszaUt } from "./belepes-vissza"

/*
  WHAT TURNS THIS RED: anything but a listed key turning into an address (a path, a full address, a prototype name).
*/
describe("the way back after signing in", () => {
  it("knows the cart", () => {
    expect(visszaKulcsE("kosar")).toBe(true)
    expect(visszaUt("kosar")).toBe("/cart")
  })

  it("names nothing else", () => {
    for (const rossz of [
      "/cart",
      "https://example.com",
      "//example.com",
      "toString",
      "__proto__",
      "",
      undefined,
      null,
      ["kosar"],
    ]) {
      expect(visszaKulcsE(rossz)).toBe(false)
      expect(visszaUt(rossz)).toBeNull()
    }
  })
})
