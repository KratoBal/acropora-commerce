import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  PromotionActions,
} from "@medusajs/framework/utils"
import { updateCartPromotionsWorkflow } from "@medusajs/medusa/core-flows"

import { pickupPromoCodes } from "./split-completion"

/**
 * ONE PURCHASE IS ONE USE OF A CODE (card 5e0756d5).
 *
 * A mixed cart is completed as two orders, and Medusa counts a code's use once
 * per order (`promotion.used`, or a campaign budget that counts uses). Measured
 * on the test shop 2026-12-25 with a single-use percentage code: the shipped
 * order took the use, the pickup cart was refused (`used >= limit` drops the
 * code on the next re-pricing), and the pickup order came out later without the
 * discount, at 6000 Ft instead of the 5400 Ft the customer had accepted.
 *
 * So before the pickup cart is completed, the use the shipped cart took for the
 * same code is given back; the completion of the pickup cart takes it again.
 * If there is no pickup order after all, the returned function takes it back.
 */

const CART_FIELDS = [
  "id",
  "email",
  "customer_id",
  "items.adjustments.code",
  "shipping_methods.adjustments.code",
  "promotions.code",
  "promotions.application_method.type",
  "promotions.application_method.allocation",
]

/** The budget types that count uses; a spend budget counts money, which each order rightly adds to. */
const COUNTING_BUDGETS = ["usage", "use_by_attribute"]

type Row = Record<string, any>

export const codesWithDiscount = (cart: Row | null | undefined): Set<string> =>
  new Set(
    [...(cart?.items ?? []), ...(cart?.shipping_methods ?? [])]
      .flatMap((line: Row) => line?.adjustments ?? [])
      .map((adjustment: Row) => adjustment?.code)
      .filter((code: unknown): code is string => typeof code === "string" && code !== "")
  )

export const countsUses = (promotion: Row): boolean =>
  typeof promotion.limit === "number" ||
  COUNTING_BUDGETS.includes(promotion.campaign?.budget?.type)

export const releaseSharedCodeUses = async (
  container: MedusaContainer,
  shippedCartId: string,
  pickupCartId: string
): Promise<() => Promise<void>> => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const promotions = container.resolve(Modules.PROMOTION)

  const load = async (id: string): Promise<Row | null> => {
    const { data } = await query.graph({ entity: "cart", filters: { id }, fields: CART_FIELDS })
    return (data?.[0] as Row) ?? null
  }
  const nothing = async () => {}

  const shipped = await load(shippedCartId)
  const taken = codesWithDiscount(shipped)
  const carried = pickupPromoCodes(
    (shipped?.promotions ?? []).filter(Boolean).map((promotion: Row) => ({
      code: promotion.code ?? null,
      type: promotion.application_method?.type ?? null,
      allocation: promotion.application_method?.allocation ?? null,
    }))
  ).filter((code) => taken.has(code))
  if (!carried.length) return nothing

  const counting = (
    await promotions.listPromotions(
      { code: carried },
      { relations: ["campaign", "campaign.budget"] }
    )
  )
    .filter((promotion: Row) => countsUses(promotion))
    .map((promotion: Row) => promotion.code as string)
  if (!counting.length) return nothing

  const context = {
    customer_id: shipped!.customer_id ?? null,
    customer_email: shipped!.email ?? null,
  }
  // amount 0: only the count moves, a spend budget on the same code stays as it is
  const actions = (codes: string[]) =>
    codes.map((code) => ({ action: "addItemAdjustment" as const, code, amount: 0, item_id: "" }))

  const take = async (codes: string[]) => {
    if (!codes.length) return
    try {
      await promotions.registerUsage(actions(codes), context)
    } catch (error) {
      logger.warn(
        `Split completion: the use of ${codes.join(", ")} could not be counted again for cart ${shippedCartId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  await promotions.revertUsage(actions(counting), context)

  let kept: string[] = []
  try {
    // an earlier attempt's re-pricing may have dropped the code while it was used up
    await updateCartPromotionsWorkflow(container).run({
      input: { cart_id: pickupCartId, promo_codes: counting, action: PromotionActions.ADD },
    })
    const discounted = codesWithDiscount(await load(pickupCartId))
    kept = counting.filter((code) => discounted.has(code))
  } finally {
    // a code the pickup cart takes no discount from is not counted by its completion: it stays used
    await take(counting.filter((code) => !kept.includes(code)))
  }

  return () => take(kept)
}
