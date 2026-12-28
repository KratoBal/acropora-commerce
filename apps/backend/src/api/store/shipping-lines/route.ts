import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { COMMERCE_SETTINGS_MODULE } from "../../../modules/commerce-settings"
import { getShippingPricingSettings } from "../../../modules/commerce-settings/accessor"
import type { ShippingClass } from "../../../workflows/utils/compute-shipping-class"
import { getCashOnDeliveryFee } from "../../../workflows/utils/cod-fee"
import { calculateGoodsTotal, type GoodsTotalLineItem } from "../../../workflows/utils/goods-total"
import {
  buildProviderRoleMap,
  mixedCartOffersCard,
  paymentRolesWithProvider,
} from "../../../workflows/utils/payment-providers"
import { loadShippingRolePayments } from "../../../workflows/utils/shipping-payment-rules"
import { loadOfferedBindings, modeOf, rolesOf } from "../../../workflows/utils/offered-shipping-options"
import { productShippingLines } from "../../../workflows/utils/product-shipping-summary"
import { resolveCartShippingClass } from "../../../workflows/utils/resolve-cart-shipping-class"
import {
  linesForCourierPrice,
  SPLIT_LINE_IDS_CONTEXT_KEY,
} from "../../../workflows/utils/split-pricing-context"

/**
 * GET /store/shipping-lines?shipping_class=NORMAL[&cart_id=...]: the delivery fees and the free-shipping thresholds of ONE shipping class,
 * without a product. The cart page asks it with the class the shop itself gave its cart (`/store/shipping-class`), to show how far the
 * goods total is from the free shipping. The lines are the product page's answer (`/store/product-shipping`) by the same function over the
 * same settings (`productShippingLines`), so a threshold changed in the Admin moves the product page, the cart and the checkout together;
 * there is no second copy of a number.
 *
 * WITH `cart_id` the answer also carries `goods_total_huf`: the very number the courier price is compared to the threshold with. It is NOT
 * computed in the storefront: it is `calculateGoodsTotal` over the cart's lines, minus the lines split off into the pickup order
 * (`linesForCourierPrice`, the same two calls `calculate price` makes in the fulfillment module), so a fee line (the cash-on-delivery fee) never counts and the
 * rounding is the checkout's own. When the total cannot be computed (a line without a known tax status) it is `null`, and the bar is simply not drawn.
 * Public like the other store reads; the cart id is the same unguessable id `/store/shipping-class` takes, and the answer is a class, thresholds and one number.
 */
export const GET = async (req: MedusaStoreRequest, res: MedusaResponse) => {
  const { shipping_class, cart_id } = req.validatedQuery as {
    shipping_class: ShippingClass
    cart_id?: string
  }
  const settings = await getShippingPricingSettings(
    req.scope.resolve(COMMERCE_SETTINGS_MODULE)
  )
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  // what the checkout would really list: a carrier switched off in the Admin leaves this answer, and with it every page that reads it
  const offered = await loadOfferedBindings(query)
  const lines = productShippingLines(shipping_class, settings, rolesOf(offered))
  /*
    THE OFFERED OPTIONS ONE BY ONE, of every class: the Szallitas page and the home page name the GLS courier and the GLS point apart, which one role line cannot do.
  */
  const offeredModes = offered.map(modeOf)
  /*
    THE CASH-ON-DELIVERY FEE (the shop's own setting, `cash_on_delivery_fee_huf`) rides along: the Fizetes page names it next to the delivery fees, so the customer reads the number the checkout
    charges. A fee that cannot be read is `null` (the page then says no amount), never a guess.
  */
  const cashOnDeliveryFeeHuf = await getCashOnDeliveryFee(
    req.scope.resolve(COMMERCE_SETTINGS_MODULE)
  ).catch(() => null)

  /*
    THE PAYMENT METHODS PER SHIPPING METHOD, as the `shipping_payment_rule` table holds them NOW (the Admin changes it; barracuda 71866): the Fizetes page draws its lists from this answer, so a method taken out in the
    Admin leaves the page too. `null` when the rows cannot be read: the page then names no payment methods, it never repeats a remembered list. A role no provider stands for is dropped (see `paymentRolesWithProvider`).
  */
  const paymentRoles = await loadShippingRolePayments(
    req.scope.resolve(COMMERCE_SETTINGS_MODULE)
  )
    // only the roles a provider stands for: the checkout offers no other (`allowed_payment_providers`), so the page must not name one
    .then((matrix) => paymentRolesWithProvider(matrix, buildProviderRoleMap()))
    .catch(() => null)

  /*
    THE MIXED CART'S CARD (acrobot 77636): the Fizetes page's mixed-cart paragraph promises one card payment for both orders; the checkout offers card to a mixed cart only for Stripe with the
    mixed-cart switch on (`providersForMixedCart`). The same function answers here, so the page names the card sentence only where the checkout will offer it.
  */
  const mixedCartCard = mixedCartOffersCard(buildProviderRoleMap())

  if (!cart_id) {
    res.json({
      shipping_class,
      lines,
      cash_on_delivery_fee_huf: cashOnDeliveryFeeHuf,
      payment_roles: paymentRoles,
      mixed_cart_card: mixedCartCard,
      offered_modes: offeredModes,
    })
    return
  }

  const { data: carts } = await query.graph({
    entity: "cart",
    filters: { id: cart_id },
    fields: [
      "id",
      "items.id",
      "items.variant_id",
      "items.requires_shipping",
      "items.unit_price",
      "items.quantity",
      "items.is_tax_inclusive",
      "items.metadata",
    ],
  })
  const cart = carts?.[0]
  if (!cart) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Cart with id ${cart_id} was not found`
    )
  }
  const items = (cart.items ?? []).filter(
    (item): item is NonNullable<typeof item> => Boolean(item)
  )
  const { split_line_ids } = await resolveCartShippingClass(
    {
      items: items.map((item) => ({
        id: item.id,
        variant_id: item.variant_id,
        requires_shipping: item.requires_shipping,
      })),
    },
    req.scope
  )

  // the lines in the shape the goods total reads (and their id, which the split uses): stated, not cast
  const goodsLines: (GoodsTotalLineItem & { id: string })[] = items.map((item) => ({
    id: item.id,
    unit_price: item.unit_price,
    quantity: item.quantity,
    is_tax_inclusive: item.is_tax_inclusive,
    metadata: item.metadata,
  }))

  let goodsTotalHuf: number | null
  try {
    goodsTotalHuf = calculateGoodsTotal(
      linesForCourierPrice(goodsLines, { [SPLIT_LINE_IDS_CONTEXT_KEY]: split_line_ids })
    )
  } catch {
    goodsTotalHuf = null
  }

  res.json({
    shipping_class,
    lines,
    cash_on_delivery_fee_huf: cashOnDeliveryFeeHuf,
    payment_roles: paymentRoles,
    mixed_cart_card: mixedCartCard,
    offered_modes: offeredModes,
    goods_total_huf: goodsTotalHuf,
  })
}
