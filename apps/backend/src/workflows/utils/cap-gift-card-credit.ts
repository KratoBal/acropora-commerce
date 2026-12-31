import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { GIFT_CARD_MODULE } from "../../modules/gift-card"
import type GiftCardModuleService from "../../modules/gift-card/service"
import {
  amountOf,
  giftCardCreditPlan,
  giftCardCredits,
  usableGiftCardBalance,
  type CreditLineRow,
} from "./gift-card-credit"
import { errorText } from "./error-text"

type Container = { resolve: <T = unknown>(key: string) => T }

/**
 * The cart module's credit-line methods. `ICartModuleService` does not declare them in 2.22, but the module is built
 * with `MedusaService({ ..., CreditLine })`, which generates them, and Medusa's own create/delete credit-line steps
 * call them by these names.
 */
type CartCreditLines = {
  deleteCreditLines(ids: string[]): Promise<void>
  createCreditLines(
    data: {
      cart_id: string
      amount: number
      reference: string | null
      reference_id: string | null
      metadata: Record<string, unknown> | null
    }[]
  ): Promise<unknown>
}

/**
 * FITS A CART'S GIFT CARD CREDIT TO WHAT IS LEFT TO PAY (card 495c0007). Runs in every cart refresh, just before the
 * payment collection is refreshed (the cash-on-delivery fee's hook), so a cart that got cheaper never has a negative
 * total and the payment collection reads the fitted one.
 *
 * IT ALSO RAISES, since card 0a1b0ee6: a cart that got dearer (the shipping, the cash-on-delivery fee) takes more from
 * the card, up to its usable balance, read here. Until then a card put on in the cart stayed at the items' price, and
 * the customer paid the shipping and the fee on top although the card held enough (measured on the test shop,
 * 2026-12-14). Nothing is taken from the card here: the balance moves only when the cart is completed, checked again.
 *
 * IT NEVER THROWS, for the cash-on-delivery fee's reason: every cart operation passes here, and an error would fail
 * adding an item. A card it cannot read is not raised (the credit stays); what it cannot repair it logs.
 */
export async function capGiftCardCredit(
  cartId: string,
  container: Container,
  logger: Logger
): Promise<void> {
  try {
    const query = container.resolve<{
      graph: (input: Record<string, unknown>) => Promise<{ data: Record<string, unknown>[] }>
    }>(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "cart",
      fields: ["id", "currency_code", "total", "credit_line_total", "credit_lines.*"],
      filters: { id: cartId },
    })
    const cart = data[0] as
      | {
          currency_code?: string | null
          total?: unknown
          credit_line_total?: unknown
          credit_lines?: CreditLineRow[] | null
        }
      | undefined
    if (!cart) return
    const credits = giftCardCredits(cart.credit_lines)
    if (!credits.length) return
    const plan = giftCardCreditPlan({
      totalWithCredits: amountOf(cart.total),
      creditLineTotal: amountOf(cart.credit_line_total),
      credits,
      cardBalance: await cardBalanceOf(credits, cart.currency_code, container),
    })
    if (plan.action === "keep") return

    const carts = container.resolve<CartCreditLines>(Modules.CART)
    await carts.deleteCreditLines(plan.removeIds)
    if (plan.action === "cap" || plan.action === "raise") {
      await carts.createCreditLines([
        {
          cart_id: cartId,
          amount: plan.amount,
          reference: plan.line.reference ?? null,
          reference_id: plan.line.reference_id ?? null,
          metadata: plan.line.metadata ?? null,
        },
      ])
      logger.info(
        plan.action === "cap"
          ? `Cart ${cartId}: gift card credit capped to ${plan.amount}, what is left to pay.`
          : `Cart ${cartId}: gift card credit raised to ${plan.amount}: the cart got dearer and the card has the balance.`
      )
    } else {
      logger.info(`Cart ${cartId}: gift card credit removed, nothing is left to pay.`)
    }
  } catch (error) {
    logger.error(
      `Cart ${cartId}: could not keep the gift card credit within the total. ${
        errorText(error)
      } The completion checks the card again.`
    )
  }
}

/** The usable balance of the one card behind the credit, or `null`: two lines, no card id, or a card that cannot be read. */
async function cardBalanceOf(
  credits: CreditLineRow[],
  currencyCode: string | null | undefined,
  container: Container
): Promise<number | null> {
  const cardId = credits.length === 1 ? credits[0]!.reference_id : null
  if (!cardId) return null
  const card = await container
    .resolve<GiftCardModuleService>(GIFT_CARD_MODULE)
    .retrieveGiftCard(cardId)
    .catch(() => null)
  return usableGiftCardBalance(card as never, currencyCode)
}
