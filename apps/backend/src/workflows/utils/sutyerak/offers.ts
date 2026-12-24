import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, getVariantAvailability, QueryContext } from "@medusajs/framework/utils"

import { omnibusReferenceOf } from "./omnibus.generated"

/**
 * WHAT THE CUSTOMER READS ON THE PRODUCT'S PAGE, FOR THE ASSISTANT (card 99a83bee, acrobot 80899). It answered from the OS "az árát most nem látom, nincs raktáron" beside a
 * card with 19 000 Ft and "Rendelhető": the shop has prices the OS does not, and a zero in the OS does not mean sold out before the stocktake. So the price and the
 * availability of a product come from here, by the page's own rules:
 *
 *  - `priceHuf`: the variant's price now in the store's own region, a running sale's price included; null when it has none (the page then takes no order).
 *  - `availability`: the page's mark (`keszlet-jelzo.tsx`): `in_stock` "Raktáron", `orderable` "Rendelhető", `unavailable` when it cannot be bought. A count is never told.
 *  - `previousPriceHuf`, `discountPercent`: what the page writes beside a reduced price, „Korábbi legalacsonyabb ár" struck through and the percent; null when the page
 *    writes none, ALSO while a sale price list runs without the 30-day lowest price (the Omnibus rule, `arCsokkentesOf` in the storefront).
 *
 * Only published products of the store's own sales channel. A price meant for one customer group is not seen here: nobody's sign-in comes with the question.
 */
export type Offer = {
  sku: string
  variant: string
  priceHuf: number | null
  availability: "in_stock" | "orderable" | "unavailable"
  previousPriceHuf: number | null
  discountPercent: number | null
}

/** The AI refuses the whole question over a longer name (`LINE_MAX` there). */
const VARIANT_MAX = 300

type Row = {
  id: string
  sku?: string | null
  title?: string | null
  manage_inventory?: boolean | null
  allow_backorder?: boolean | null
  metadata?: Record<string, unknown> | null
  calculated_price?: { calculated_amount?: number | null; calculated_price?: { price_list_type?: string | null } | null } | null
  product?: { status?: string; sales_channels?: ({ id?: string } | null)[] | null } | null
}
type Query = Parameters<typeof getVariantAvailability>[0]

const availabilityOf = (row: Row, quantity: number): Offer["availability"] => {
  if (!row.calculated_price?.calculated_amount) return "unavailable"
  if (row.manage_inventory && quantity > 0) return "in_stock"
  return !row.manage_inventory || row.allow_backorder ? "orderable" : "unavailable"
}

/** THE PAGE'S REDUCTION (`arCsokkentesOf`): a sale price, a valid reference above it, the percent rounded DOWN. The route spec holds the two to one answer. */
const reductionOf = ({ calculated_price: price, metadata }: Row): Pick<Offer, "previousPriceHuf" | "discountPercent"> => {
  const amount = price?.calculated_amount
  const reference = amount && price.calculated_price?.price_list_type === "sale" ? omnibusReferenceOf(metadata, { amount, currencyCode: "huf" }) : null
  if (!amount || !reference) return { previousPriceHuf: null, discountPercent: null }
  const percent = Math.floor(((reference.amount - amount) / reference.amount) * 100)
  // whole forints, as the page writes it; the percent is of the unrounded amounts, as on the page
  return { previousPriceHuf: Math.round(reference.amount), discountPercent: percent > 0 ? percent : null }
}

export const shopOffers = async (scope: Pick<MedusaContainer, "resolve">, which: { sku: string[] } | { product: { handle: string } }): Promise<Offer[]> => {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY) as Query
  const { data: stores } = await query.graph({ entity: "store", fields: ["default_region_id", "default_sales_channel_id"] })
  const { default_region_id: regionId, default_sales_channel_id: channelId } = stores[0] ?? {}
  if (!regionId || !channelId) throw new Error("the store has no default region or sales channel")
  const { data: regions } = await query.graph({ entity: "region", fields: ["currency_code"], filters: { id: regionId } })
  if (regions[0]?.currency_code !== "huf") throw new Error("the store's default region is not in forints")

  const { data } = await query.graph({
    entity: "variant",
    filters: which as never,
    fields: ["id", "sku", "title", "manage_inventory", "allow_backorder", "metadata", "calculated_price.*", "product.status", "product.sales_channels.id"],
    context: { calculated_price: QueryContext({ region_id: regionId, currency_code: "huf" }) },
  })
  const rows = (data as Row[]).filter(
    ({ sku, product }) => sku && product?.status === "published" && product.sales_channels?.some((channel) => channel?.id === channelId)
  )
  if (rows.length === 0) return []
  const stock = await getVariantAvailability(query, { variant_ids: rows.map(({ id }) => id), sales_channel_id: channelId })
  return rows.map((row) => ({
    sku: row.sku!,
    variant: row.title?.trim().slice(0, VARIANT_MAX) ?? "",
    // whole forints, as the page writes it
    priceHuf: Math.round(row.calculated_price?.calculated_amount ?? 0) || null,
    availability: availabilityOf(row, Number(stock[row.id]?.availability) || 0),
    ...reductionOf(row),
  }))
}
