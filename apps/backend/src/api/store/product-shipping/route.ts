import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { COMMERCE_SETTINGS_MODULE } from "../../../modules/commerce-settings"
import { getShippingPricingSettings } from "../../../modules/commerce-settings/accessor"
import { productShippingLines } from "../../../workflows/utils/product-shipping-summary"
import { resolveCartShippingClass } from "../../../workflows/utils/resolve-cart-shipping-class"
import { resolveShippingOptionRoleBindings } from "../../../workflows/utils/shipping-option-roles"

/**
 * GET /store/product-shipping?product_id=... (card eedb3e4e): the shipping fees of ONE product, for its page, without a
 * cart. The class comes from the cart resolver fed one synthetic line per variant (so a product is classed by the very rule a cart
 * is), the fees and thresholds from the checkout's own functions and settings (`productShippingLines`). Public like the
 * other store reads; it carries no customer data.
 */
export const GET = async (req: MedusaStoreRequest, res: MedusaResponse) => {
  const { product_id } = req.validatedQuery as { product_id: string }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  // The store routes' rule: a published product on the key's sales channel, nothing else (a draft id must not even say it exists)
  const { data: products } = await query.graph({
    entity: "product",
    filters: { id: product_id, status: "published" },
    fields: ["id", "variants.id", "sales_channels.id"],
  })
  const product = products?.[0] as
    | { id: string; variants?: { id: string }[] | null; sales_channels?: { id: string }[] | null }
    | undefined
  const channels = req.publishable_key_context?.sales_channel_ids ?? []
  const onChannel =
    !channels.length || (product?.sales_channels ?? []).some((c) => c && channels.includes(c.id))
  const variantIds = (product?.variants ?? []).flatMap((v) => (v?.id ? [v.id] : []))
  if (!product || !onChannel || !variantIds.length) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Product with id ${product_id} was not found`)
  }

  // ALL the variants as lines of one cart: the strictest class decides, so a heavy size is not hidden behind a light first one
  const { shipping_class } = await resolveCartShippingClass(
    { items: variantIds.map((variant_id) => ({ variant_id, requires_shipping: true })) },
    req.scope
  )
  const settings = await getShippingPricingSettings(
    req.scope.resolve(COMMERCE_SETTINGS_MODULE)
  )
  const bound = new Set(resolveShippingOptionRoleBindings().map((binding) => binding.role))

  res.json({
    shipping_class,
    lines: productShippingLines(shipping_class, settings, bound),
  })
}
