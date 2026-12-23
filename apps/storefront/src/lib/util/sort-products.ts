import { HttpTypes } from "@medusajs/types"
import { SortOptions } from "@modules/store/components/refinement-list/sort-products"

interface MinPricedProduct extends HttpTypes.StoreProduct {
  _minPrice?: number | null
}

/**
 * The lowest price among the variants that have one, or null when none has: a missing price is not 0, so such a product
 * goes to the END in both price orders (card 6368dccd, acrobot 79425). A real 0 amount stays a price.
 */
const minPrice = (product: HttpTypes.StoreProduct): number | null => {
  const amounts = (product.variants ?? []).flatMap((variant) => {
    const amount = variant?.calculated_price?.calculated_amount
    return typeof amount === "number" ? [amount] : []
  })
  return amounts.length ? Math.min(...amounts) : null
}

/**
 * Helper function to sort products by price until the store API supports sorting by price
 * @param products
 * @param sortBy
 * @returns products sorted by price
 */
export function sortProducts(
  products: HttpTypes.StoreProduct[],
  sortBy: SortOptions,
): HttpTypes.StoreProduct[] {
  const sortedProducts = products as MinPricedProduct[]

  if (["price_asc", "price_desc"].includes(sortBy)) {
    // Precompute the minimum price for each product
    sortedProducts.forEach((product) => {
      product._minPrice = minPrice(product)
    })

    // The sort is stable: products without a price keep their order among themselves
    sortedProducts.sort((a, b) => {
      const left = a._minPrice ?? null
      const right = b._minPrice ?? null
      if (left === null || right === null)
        return left === right ? 0 : left === null ? 1 : -1
      return sortBy === "price_asc" ? left - right : right - left
    })
  }

  if (sortBy === "created_at") {
    sortedProducts.sort((a, b) => {
      return (
        new Date(b.created_at!).getTime() - new Date(a.created_at!).getTime()
      )
    })
  }

  return sortedProducts
}
