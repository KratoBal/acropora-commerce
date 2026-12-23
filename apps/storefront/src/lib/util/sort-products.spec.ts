import { HttpTypes } from "@medusajs/types"
import { describe, expect, it } from "vitest"

import { sortProducts } from "./sort-products"

/*
  PRICE ORDER AND PRODUCTS WITHOUT A PRICE (card 6368dccd, acrobot 79425). WHAT TURNS IT RED: a product without a price (no
  price object, an empty amount, or no variant) landing at the start of an ascending list, a real 0 treated as missing, or
  the unpriced ones changing their order.
*/
const product = (id: string, ...amounts: (number | null | undefined)[]) =>
  ({
    id,
    variants: amounts.map((amount) =>
      amount === undefined
        ? { calculated_price: null }
        : { calculated_price: { calculated_amount: amount } },
    ),
  }) as unknown as HttpTypes.StoreProduct

const list = () => [
  product("none-object", undefined),
  product("cheap", 1000),
  product("none-amount", null),
  product("no-variant"),
  product("zero", 0),
  product("mixed", null, 3000),
  product("expensive", 9000),
]

const ids = (sorted: HttpTypes.StoreProduct[]) => sorted.map((p) => p.id)

describe("sortProducts by price", () => {
  it("puts products without a price at the end, ascending", () => {
    expect(ids(sortProducts(list(), "price_asc"))).toEqual([
      "zero",
      "cheap",
      "mixed",
      "expensive",
      "none-object",
      "none-amount",
      "no-variant",
    ])
  })

  it("puts them at the end descending too, in the same order", () => {
    expect(ids(sortProducts(list(), "price_desc"))).toEqual([
      "expensive",
      "mixed",
      "cheap",
      "zero",
      "none-object",
      "none-amount",
      "no-variant",
    ])
  })
})
