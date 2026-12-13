import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { COMMERCE_SETTINGS_MODULE } from "../../../modules/commerce-settings"
import { getShippingPricingSettings } from "../../../modules/commerce-settings/accessor"
import { productShippingLines } from "../../../workflows/utils/product-shipping-summary"
import { resolveCartShippingClass } from "../../../workflows/utils/resolve-cart-shipping-class"
import { resolveShippingOptionRoleBindings } from "../../../workflows/utils/shipping-option-roles"

/**
 * GET /store/product-shipping?product_id=... (card eedb3e4e): the shipping fees of ONE product, for its page, without a
 * cart. The class comes from the cart resolver fed one synthetic line (so a product is classed by the very rule a cart
 * is), the fees and thresholds from the checkout's own functions and settings (`productShippingLines`). Public like the
 * other store reads; it carries no customer data.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { product_id } = req.validatedQuery as { product_id: string }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const { data: variants } = await query.graph({
    entity: "variant",
    filters: { product_id },
    fields: ["id"],
    pagination: { take: 1 },
  })
  const variantId = variants?.[0]?.id
  if (!variantId) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Product with id ${product_id} has no variant`
    )
  }

  const { shipping_class } = await resolveCartShippingClass(
    { items: [{ variant_id: variantId, requires_shipping: true }] },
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
