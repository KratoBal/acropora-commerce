import { beforeEach, describe, expect, it, vi } from "vitest"

const fetch = vi.fn()
vi.mock("@lib/config", () => ({
  sdk: { client: { fetch: (...args: unknown[]) => fetch(...args) } },
}))

import { varRendelesreTetel } from "@lib/util/rendelesre-tetel"
import { kosarVarRendelesreTetelt } from "./rendelesre-tetel"

/*
  CSAK RENDELESRE JOVO TETEL A KOSARBAN (4941322a). MI PIROSIT: ha a 0 keszletu utanrendelheto tetel nem szamitana; ha
  keszleten levo, egyedi (nem utanrendelheto), nem keszletkezelt vagy ismeretlen keszletu tetel igen; ha ket sor egyutt
  tobbet ker a keszletnel, es ez elveszne; ha a lekeres hibaja "rendelesre" lenne.
*/

const valtozat = (
  over: Partial<Parameters<typeof varRendelesreTetel>[1][number]> = {},
) => ({
  id: "v1",
  manage_inventory: true,
  allow_backorder: true,
  inventory_quantity: 0,
  ...over,
})
const sor = (quantity = 1, variant_id = "v1") => ({ variant_id, quantity })

describe("varRendelesreTetel", () => {
  it("a keszleten felul kert utanrendelheto tetel rendelesre jon", () => {
    expect(varRendelesreTetel([sor()], [valtozat()])).toBe(true)
    expect(
      varRendelesreTetel(
        [sor(1), sor(2)],
        [valtozat({ inventory_quantity: 2 })],
      ),
    ).toBe(true)
    expect(
      varRendelesreTetel([sor(2)], [valtozat({ inventory_quantity: 2 })]),
    ).toBe(false)
  })

  it("az egyedi, a nem keszletkezelt es az ismeretlen keszletu tetel nem", () => {
    for (const over of [
      { allow_backorder: false },
      { manage_inventory: false },
      { inventory_quantity: null },
    ])
      expect(varRendelesreTetel([sor()], [valtozat(over)])).toBe(false)
    expect(varRendelesreTetel([sor(1, "masik")], [valtozat()])).toBe(false)
  })
})

describe("kosarVarRendelesreTetelt", () => {
  beforeEach(() => fetch.mockReset())
  const kosar = {
    items: [{ product_id: "p1", variant_id: "v1", quantity: 1 }],
  } as never

  it("friss, gyorsitotar nelkuli keszletbol donti el", async () => {
    fetch.mockResolvedValue({ products: [{ variants: [valtozat()] }] })
    await expect(kosarVarRendelesreTetelt(kosar)).resolves.toBe(true)
    expect(fetch.mock.calls[0]![0]).toBe("/store/products")
    expect(fetch.mock.calls[0]![1]).toMatchObject({
      cache: "no-store",
      query: { id: ["p1"] },
    })
    expect(fetch.mock.calls[0]![1].query.fields).toContain(
      "+variants.inventory_quantity",
    )
  })

  it("hibanal es ures kosarnal nem allit semmit", async () => {
    fetch.mockRejectedValue(new Error("503"))
    await expect(kosarVarRendelesreTetelt(kosar)).resolves.toBe(false)
    fetch.mockReset()
    await expect(
      kosarVarRendelesreTetelt({ items: [] } as never),
    ).resolves.toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })
})
