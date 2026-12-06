import { beforeEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({
  fetch: vi.fn(),
}))
vi.mock("@lib/config", () => ({
  BOLT_CIME: "https://bolt.test",
  BOLT_KULCS: "pk_test",
  sdk: { client: { fetch: sdk.fetch } },
}))
vi.mock("@lib/util/bolt-keres", () => ({ boltKeres: vi.fn() }))

import { LINK_TUL_SOK } from "@lib/util/rendeles-fizetese"

import { linkOsszegzes } from "./rendeles-fizetese"

/**
 * A LINK OSSZEGZESE A HATTER VALASZABOL (B56). Ami pirosit: a hatter 429-e (probalkozas-korlat) tovabbra is altalanos hibaba
 * (kivetel) valik, a vevo nem kapja a sajat mondatat; a 404 mar nem null; egy 5xx nem kivetelt dob.
 */
const hiba = (status: number) => Object.assign(new Error("x"), { status })

describe("linkOsszegzes", () => {
  beforeEach(() => sdk.fetch.mockReset())

  it("a 200 valaszt valtoztatas nelkul adja", async () => {
    const valasz = { state: "open", amount: 1 }
    sdk.fetch.mockResolvedValue(valasz)
    expect(await linkOsszegzes("t.s")).toBe(valasz)
  })

  it("404: null; 429: a probalkozas-korlat jelzoje; mas hiba: tovabbdobja", async () => {
    sdk.fetch.mockRejectedValueOnce(hiba(404))
    expect(await linkOsszegzes("t.s")).toBeNull()
    sdk.fetch.mockRejectedValueOnce(hiba(429))
    expect(await linkOsszegzes("t.s")).toBe(LINK_TUL_SOK)
    const szerver = hiba(500)
    sdk.fetch.mockRejectedValueOnce(szerver)
    await expect(linkOsszegzes("t.s")).rejects.toBe(szerver)
  })
})
