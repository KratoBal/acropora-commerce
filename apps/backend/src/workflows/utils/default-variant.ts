/**
 * THE ONE VARIANT OF A PRODUCT THAT HAS NONE TO CHOOSE FROM. Medusa needs a variant on every product, so the OS gives
 * such a product one, marked `Kivitel: Alap`, and names it after the product when it creates it. That name is not for the
 * buyer: it only goes stale when the product is renamed (measured on the test shop 2026-12-29: 140 of 1497 differ, two of
 * them naming another article). So it is never shown.
 *
 * The test is the product's option, not the names: one option, "Kivitel", with the one value "Alap". A product with
 * something to choose has a second value or another option, and its variant names stay.
 */
export const DEFAULT_VARIANT_FIELDS = [
  "items.variant.product.options.title",
  "items.variant.product.options.values.value",
]

type VariantWithOptions = {
  product?: { options?: ({ title?: string | null; values?: ({ value?: string | null } | null)[] | null } | null)[] | null } | null
} | null

export const isOnlyDefaultVariant = (variant: unknown): boolean => {
  const options = (variant as VariantWithOptions)?.product?.options
  if (options?.length !== 1) return false
  const values = options[0]?.values
  return options[0]?.title === "Kivitel" && values?.length === 1 && values[0]?.value === "Alap"
}
