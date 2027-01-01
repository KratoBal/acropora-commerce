import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { amountOf, giftCardCredits, type CreditLineRow } from "./gift-card-credit"
import { loyaltyCreditPlan, loyaltyCredits } from "./loyalty/loyalty-credit"
import { loadWebLoyaltySettings } from "./loyalty/loyalty-settings"
import { errorText } from "./error-text"
import { resolveCartShippingClass, type CartLineForShipping } from "./resolve-cart-shipping-class"

type Container = { resolve: <T = unknown>(key: string) => T }

type CartCreditLines = {
  deleteCreditLines(ids: string[]): Promise<void>
  createCreditLines(
    data: {
      cart_id: string
      amount: number
      reference: string | null
      reference_id: string | null
      metadata: Record<string, unknown> | null
    }[],
  ): Promise<unknown>
}

/** Not known counts as "no": the other limits still hold, and the placing asks again. */
async function becomesTwoOrders(
  cart: { items?: CartLineForShipping[] | null },
  cartId: string,
  container: Container,
  logger: Logger,
): Promise<boolean> {
  try {
    return (await resolveCartShippingClass(cart, container as never)).split_line_ids.length > 0
  } catch (error) {
    logger.error(`Cart ${cartId}: could not tell whether it becomes two orders. ${errorText(error)}`)
    return false
  }
}

/**
 * KEEPS A CART'S POINTS CREDIT WITHIN WHAT THE CART STILL QUALIFIES FOR (card dfb79916). The twin of
 * `capGiftCardCredit`: it runs in every cart refresh, only lowers (a cart that got dearer keeps its credit; the customer
 * redeems again to use more), and NEVER THROWS, because every cart operation passes here. What it cannot repair it logs;
 * the completion hook checks again before taking anything. Points are whole, so a cap rounds down; a cart that fell
 * under the order minimum, or whose share fell under the minimum points, loses the credit. So does a cart that got a live
 * animal beside parcels (it becomes two orders, and the checkout then says why the points are off), and one whose points
 * cannot be redeemed any more (switched off since): the completion would refuse it. A settings read that failed takes nothing off.
 */
export async function capLoyaltyCredit(cartId: string, container: Container, logger: Logger): Promise<void> {
  try {
    const query = container.resolve<{
      graph: (input: Record<string, unknown>) => Promise<{ data: Record<string, unknown>[] }>
    }>(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "cart",
      fields: ["id", "total", "credit_line_total", "credit_lines.*", "items.id", "items.variant_id", "items.requires_shipping"],
      filters: { id: cartId },
    })
    const cart = data[0] as
      | { total?: unknown; credit_line_total?: unknown; credit_lines?: CreditLineRow[] | null; items?: CartLineForShipping[] | null }
      | undefined
    if (!cart) return
    const credits = loyaltyCredits(cart.credit_lines)
    if (!credits.length) return
    const { settings, sources } = await loadWebLoyaltySettings(container)
    if (sources.enabled === "read_failed") return
    const plan = loyaltyCreditPlan({
      totalWithCredits: amountOf(cart.total),
      creditLineTotal: amountOf(cart.credit_line_total),
      otherCredits: giftCardCredits(cart.credit_lines).reduce((sum, line) => sum + amountOf(line.amount), 0),
      credits,
      settings,
      mixed: await becomesTwoOrders(cart, cartId, container, logger),
    })
    if (plan.action === "keep") return

    const carts = container.resolve<CartCreditLines>(Modules.CART)
    await carts.deleteCreditLines(plan.removeIds)
    if (plan.action === "cap") {
      await carts.createCreditLines([
        {
          cart_id: cartId,
          amount: plan.points * settings.value,
          reference: plan.line.reference ?? null,
          reference_id: plan.line.reference_id ?? null,
          metadata: { ...(plan.line.metadata ?? {}), points: plan.points },
        },
      ])
      logger.info(`Cart ${cartId}: points credit capped to ${plan.points} points, what the cart still takes.`)
    } else {
      logger.info(`Cart ${cartId}: points credit removed, the cart no longer qualifies.`)
    }
  } catch (error) {
    logger.error(
      `Cart ${cartId}: could not keep the points credit within the cart. ${
        errorText(error)
      } The completion checks again.`,
    )
  }
}
