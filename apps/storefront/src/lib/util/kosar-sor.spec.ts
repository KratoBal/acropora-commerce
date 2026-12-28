import { describe, expect, it } from "vitest"

import { kosarSorCime, kosarSorNev } from "./kosar-sor"

/*
  WHAT TURNS THIS RED (card 125456f5, seen on the test shop: a gift-card cart line without a name, linking to
  `/termek/null`): a line without a product showing no name, or leading to a product address that does not exist.
*/
describe("a cart line's name and address", () => {
  const kartya = {
    product_title: null,
    title: "Ajándékkártya",
    product_handle: null,
    metadata: { acropora_line_item_kind: "gift_card" },
  }

  it("a gift card: its own title, the gift card page", () => {
    expect(kosarSorNev(kartya)).toBe("Ajándékkártya")
    expect(kosarSorCime(kartya)).toBe("/ajandekkartya")
  })

  it("a product: its product title and page", () => {
    const aru = {
      product_title: "Só 22 kg",
      title: "22 kg",
      product_handle: "so",
    }
    expect(kosarSorNev(aru)).toBe("Só 22 kg")
    expect(kosarSorCime(aru)).toBe("/termek/so")
  })

  it("anything else without a product leads to the shop, not to a missing page", () => {
    expect(kosarSorCime({ title: "Díj" })).toBe("/store")
  })
})
