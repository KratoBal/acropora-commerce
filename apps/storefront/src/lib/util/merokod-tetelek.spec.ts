import { describe, expect, it } from "vitest"

import {
  kosarEsemeny,
  rendelesEsemeny,
  termekEsemeny,
  termekTetel,
} from "./merokod-tetelek"

const termek = {
  title: "Aquaforest Reef Salt 4 kg",
  handle: "aquaforest-reef-salt",
  collection: { title: "Aquaforest" },
  categories: [
    { id: "c1", name: "Termékek", parent_category_id: null },
    { id: "c2", name: "Tengeri só", parent_category_id: "c1" },
  ],
}
const valtozat = {
  id: "variant_1",
  sku: " RS-4000 ",
  calculated_price: { calculated_amount: 8990 },
}

/**
 * A MEROESEMENYEK TETELEI A BOLT SAJAT ADATABOL (dc8cabd2 folytatasa). MI PIROSIT: ha a cikkszam helyett az azonosito jonne, vagy fordítva; ha az ar nelkuli, nev nelkuli vagy azonosito nelkuli
 * tetelbol esemeny lenne (kitalalt szam); ha a legmelyebb kategoria helyett a gyoker jonne; ha az ertek nem az ar szorozva a mennyiseggel; ha a rendeles tranzakcio-azonositoja nem a vevonek mutatott
 * rendelesszam (display_id) lenne; ha a kosar-esemeny erteke nem a sorok osszege lenne.
 */
describe("termekTetel / termekEsemeny", () => {
  it("the SKU (trimmed) is the id, the deepest category and the collection fill the rest", () => {
    expect(termekTetel(termek, valtozat, 2)).toEqual({
      id: "RS-4000",
      name: "Aquaforest Reef Salt 4 kg",
      price: 8990,
      quantity: 2,
      category: "Tengeri só",
      brand: "Aquaforest",
    })
  })

  it("without a SKU the variant id stands; without a price, a name or any id there is no item", () => {
    expect(termekTetel(termek, { ...valtozat, sku: null }, 1)?.id).toBe(
      "variant_1",
    )
    expect(
      termekTetel(termek, { ...valtozat, calculated_price: null }, 1),
    ).toBeNull()
    expect(termekTetel({ ...termek, title: " " }, valtozat, 1)).toBeNull()
    expect(
      termekTetel(termek, { calculated_price: { calculated_amount: 5 } }, 1),
    ).toBeNull()
    expect(termekTetel(termek, undefined, 1)).toBeNull()
  })

  it("the event's value is price times quantity; a product without categories or a collection has neither", () => {
    expect(termekEsemeny("add_to_cart", termek, valtozat, 3)).toMatchObject({
      nev: "add_to_cart",
      value: 26970,
    })
    const csupasz = termekEsemeny("view_item", { title: "X" }, valtozat)
    expect(csupasz?.tetelek[0]).toMatchObject({
      category: null,
      brand: null,
      quantity: 1,
    })
    expect(csupasz?.value).toBe(8990)
  })

  it("no usable item, no event", () => {
    expect(termekEsemeny("view_item", termek, undefined)).toBeNull()
  })
})

const sor = (over: Record<string, unknown> = {}) => ({
  variant_sku: "RS-4000",
  variant_id: "variant_1",
  product_title: "Aquaforest Reef Salt 4 kg",
  unit_price: 8990,
  quantity: 2,
  ...over,
})

describe("kosarEsemeny (begin_checkout)", () => {
  it("the value is the sum of price times quantity over the usable lines", () => {
    const e = kosarEsemeny([
      sor(),
      sor({ variant_sku: "X-1", unit_price: 1000, quantity: 3 }),
    ])
    expect(e?.nev).toBe("begin_checkout")
    expect(e?.tetelek.map((t) => t.id)).toEqual(["RS-4000", "X-1"])
    expect(e?.value).toBe(2 * 8990 + 3 * 1000)
  })

  it("a line without a name or a price is left out; an empty or missing cart is no event", () => {
    expect(
      kosarEsemeny([
        sor({ product_title: null, title: null }),
        sor({ unit_price: null }),
      ]),
    ).toBeNull()
    expect(kosarEsemeny([])).toBeNull()
    expect(kosarEsemeny(null)).toBeNull()
    expect(
      kosarEsemeny([sor({ product_title: null, title: "Cím" })])?.tetelek[0]
        ?.name,
    ).toBe("Cím")
  })
})

describe("rendelesEsemeny (purchase)", () => {
  it("the transaction id is the order number the buyer sees, the value what the order totals", () => {
    const e = rendelesEsemeny({
      display_id: 1234,
      total: 20980,
      items: [sor()],
    })
    expect(e).toMatchObject({
      nev: "purchase",
      tranzakcio: "1234",
      value: 20980,
    })
  })

  it("without a total the value is the lines' sum; without a number or any usable line there is no event", () => {
    expect(rendelesEsemeny({ display_id: 7, items: [sor()] })?.value).toBe(
      17980,
    )
    expect(
      rendelesEsemeny({ display_id: null, total: 1, items: [sor()] }),
    ).toBeNull()
    expect(rendelesEsemeny({ display_id: 7, total: 1, items: [] })).toBeNull()
    expect(rendelesEsemeny(null)).toBeNull()
  })
})
