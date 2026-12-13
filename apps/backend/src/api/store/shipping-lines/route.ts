import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"

import { COMMERCE_SETTINGS_MODULE } from "../../../modules/commerce-settings"
import { getShippingPricingSettings } from "../../../modules/commerce-settings/accessor"
import type { ShippingClass } from "../../../workflows/utils/compute-shipping-class"
import { productShippingLines } from "../../../workflows/utils/product-shipping-summary"
import { resolveShippingOptionRoleBindings } from "../../../workflows/utils/shipping-option-roles"

/**
 * GET /store/shipping-lines?shipping_class=NORMAL: the delivery fees and the free-shipping thresholds of ONE shipping class, without a
 * product and without a cart. The cart page asks it with the class the shop itself gave its cart (`/store/shipping-class`), to
 * show how far the goods total is from the free shipping. It is the product page's answer (`/store/product-shipping`) by the same
 * function over the same settings (`productShippingLines`), so a threshold changed in the Admin moves the product page, the cart
 * and the checkout together; there is no second copy of a number. Public like the other store reads; no customer data.
 */
export const GET = async (req: MedusaStoreRequest, res: MedusaResponse) => {
  const { shipping_class } = req.validatedQuery as {
    shipping_class: ShippingClass
  }
  const settings = await getShippingPricingSettings(
    req.scope.resolve(COMMERCE_SETTINGS_MODULE)
  )
  const bound = new Set(
    resolveShippingOptionRoleBindings().map((binding) => binding.role)
  )

  res.json({
    shipping_class,
    lines: productShippingLines(shipping_class, settings, bound),
  })
}
