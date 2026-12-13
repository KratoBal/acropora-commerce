import type { ShippingPricingSettings } from "../../modules/commerce-settings/accessor"
import type { ShippingClass } from "./compute-shipping-class"
import {
  allowedRolesFor,
  ShippingOptionRole,
} from "./shipping-eligibility"
import { calculateShippingPrice, freeShippingThresholdOf } from "./shipping-pricing"

/**
 * THE SHIPPING FEES A PRODUCT PAGE SHOWS (card eedb3e4e), WITHOUT A CART. The checkout prices a shipping option through
 * `calculateShippingPrice` and `freeShippingThresholdOf` from the commerce settings; this reads the SAME two functions and
 * the SAME settings, so there is no second copy of a fee or a threshold anywhere in the code, and a change in the Admin
 * moves the product page and the checkout together.
 *
 * What it answers: for a product of this shipping class, which delivery roles are open, what each costs below its free
 * threshold, and from which goods total it is free (`null`: never free, e.g. the heavy-goods carrier). Pickup is left out:
 * it is free and the page already says it. A role that is not bound in this environment (the MPL options before they exist)
 * or whose price is not configured is left out instead of failing the whole page: the checkout would refuse it too.
 */
export type ProductShippingLine = {
  role: ShippingOptionRole
  /** The fee below the free threshold, in forints. */
  amount_huf: number
  /** The goods total from which the fee is zero, or null when it never is. */
  free_from_huf: number | null
}

export const productShippingLines = (
  shippingClass: ShippingClass,
  settings: ShippingPricingSettings,
  boundRoles: ReadonlySet<ShippingOptionRole>
): ProductShippingLine[] =>
  allowedRolesFor(shippingClass)
    .filter((role) => role !== "PICKUP" && boundRoles.has(role))
    .flatMap((role) => {
      try {
        return [
          {
            role,
            amount_huf: calculateShippingPrice({ role, goodsTotalHuf: 0, settings }),
            free_from_huf: freeShippingThresholdOf(role, settings),
          },
        ]
      } catch {
        return []
      }
    })
