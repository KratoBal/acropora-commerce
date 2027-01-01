import { describe, expect, it, vi } from "vitest"

const bolt = vi.hoisted(() => ({ kinaltModok: null as string[] | null }))
vi.mock("@lib/data/product-shipping", () => ({
  szallitasiOsztalyValasz: vi.fn(async () =>
    bolt.kinaltModok ? { sorok: [], kinaltModok: bolt.kinaltModok } : null,
  ),
}))
vi.mock("@modules/lablec-oldalak/szallitas-lap", () => ({
  SzallitasLap: () => null,
}))

import { generateMetadata } from "./page"

/** A keresőleírás a bolt által MOST kínált futárokat nevezi meg. Ami pirosít: kikapcsolt futár a leírásban, vagy kínált futár (MPL) kimarad. */
const leiras = async () =>
  (await generateMetadata({ params: Promise.resolve({ countryCode: "hu" }) }))
    .description

describe("a Szállítás lap keresőleírása", () => {
  it("az MPL-t csak akkor nevezi meg, ha a bolt kínálja", async () => {
    bolt.kinaltModok = ["GLS_HOME", "MPL_POSTAPONT"]
    expect(await leiras()).toContain("GLS házhozszállítás, MPL, valamint")

    bolt.kinaltModok = ["GLS_HOME", "FOXPOST"]
    expect(await leiras()).not.toContain("MPL")
  })

  it("a bolt válasza nélkül mind benne van", async () => {
    bolt.kinaltModok = null
    expect(await leiras()).toContain("Foxpost automata, MPL, valamint")
  })
})
