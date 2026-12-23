import { HttpTypes } from "@medusajs/types"
import { describe, expect, it } from "vitest"

import { getProductPrice } from "./get-product-price"

/*
  THE CHEAPEST PRICE OF A MULTI-VARIANT PRODUCT (card 6368dccd). WHAT TURNS IT RED: if a variant whose price object has no
  amount (empty or zero) counts as the cheapest, so the page shows no price before a variant is chosen, although another has one.
*/
const variant = (id: string, amount: number | null) => ({
  id,
  calculated_price: {
    calculated_amount: amount,
    original_amount: amount,
    currency_code: "huf",
    calculated_price: { price_list_type: "default" },
  },
})

const product = (...variants: unknown[]) =>
  ({ id: "prod_1", variants }) as unknown as HttpTypes.StoreProduct

describe("getProductPrice cheapest price", () => {
  it("skips a variant without an amount", () => {
    for (const unpriced of [null, 0]) {
      const price = getProductPrice({
        product: product(
          variant("a", unpriced),
          variant("b", 9000),
          variant("c", 5000),
        ),
      }).cheapestPrice
      expect(price?.calculated_price_number).toBe(5000)
    }
  })

  it("is null when no variant has an amount", () => {
    expect(
      getProductPrice({ product: product(variant("a", null)) }).cheapestPrice,
    ).toBeNull()
  })
})
