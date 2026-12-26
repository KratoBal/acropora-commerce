import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  PromotionActions,
} from "@medusajs/framework/utils"
import { updateCartPromotionsWorkflow } from "@medusajs/medusa/core-flows"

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
 *
 * AND THE PICKUP ORDER IS NEVER DEARER THAN ACCEPTED (acrobot, 82380): the
 * codes that discounted the pickup cart at the split are written on it, and
 * without their discount there is no pickup order; the cart stays pending and
 * the OS lists it for a person. The same when a campaign budget that counts
 * MONEY runs out with the shipped order: nothing is given back for it, the
 * pickup cart stays pending, and a person decides.
 */

/** On the pickup cart: the codes that gave it a discount when the cart was split. */
export const PICKUP_CODES_KEY = "acropora_pickup_codes"
/** On the pickup cart: the codes whose use is given back and not yet counted again. */
export const RELEASED_USES_KEY = "acropora_released_code_uses"

const CART_FIELDS = [
  "id",
  "email",
  "customer_id",
  "metadata",
  "items.adjustments.code",
  "shipping_methods.adjustments.code",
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

const codeList = (value: unknown): string[] | null =>
  Array.isArray(value) ? value.filter((code): code is string => typeof code === "string") : null

const loadCart = async (container: MedusaContainer, id: string): Promise<Row | null> => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "cart", filters: { id }, fields: CART_FIELDS })
  return (data?.[0] as Row) ?? null
}

const writeOnCart = async (container: MedusaContainer, id: string, key: string, codes: string[]) => {
  const cart = await loadCart(container, id)
  await container
    .resolve(Modules.CART)
    .updateCarts([{ id, metadata: { ...(cart?.metadata ?? {}), [key]: codes } }])
}

/** At the split, after the lines moved and the discount was found unchanged. */
export const recordPickupCodes = async (container: MedusaContainer, pickupCartId: string) => {
  const pickup = await loadCart(container, pickupCartId)
  await writeOnCart(container, pickupCartId, PICKUP_CODES_KEY, [...codesWithDiscount(pickup)])
}

export type CodeUses = {
  /** Throws when a code of the split no longer discounts the pickup cart. */
  assertDiscounted(): Promise<void>
  /** No pickup order was made: counts the given back uses again. */
  takeBack(): Promise<void>
}

export const releaseSharedCodeUses = async (
  container: MedusaContainer,
  shippedCartId: string,
  pickupCartId: string,
  sharedPayment: boolean
): Promise<CodeUses> => {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const promotions = container.resolve(Modules.PROMOTION)

  const pickup = await loadCart(container, pickupCartId)
  // a cart split before the codes were written down holds what discounts it now
  const codes = codeList(pickup?.metadata?.[PICKUP_CODES_KEY]) ?? [...codesWithDiscount(pickup)]
  if (!codes.length) return { assertDiscounted: async () => {}, takeBack: async () => {} }

  const shipped = await loadCart(container, shippedCartId)
  const taken = codesWithDiscount(shipped)
  // given back by an attempt that stopped before it could finish or take them again
  const released = codeList(pickup?.metadata?.[RELEASED_USES_KEY]) ?? []
  const shared = codes.filter((code) => taken.has(code) && !released.includes(code))
  const counting = shared.length
    ? (
        await promotions.listPromotions({ code: shared }, { relations: ["campaign", "campaign.budget"] })
      )
        .filter((promotion: Row) => countsUses(promotion))
        .map((promotion: Row) => promotion.code as string)
    : []

  const context = {
    customer_id: shipped?.customer_id ?? null,
    customer_email: shipped?.email ?? null,
  }
  // amount 0: only the count moves, a spend budget on the same code stays as it is
  const actions = (list: string[]) =>
    list.map((code) => ({ action: "addItemAdjustment" as const, code, amount: 0, item_id: "" }))
  const given = [...released, ...counting]

  const takeBack = async () => {
    if (!given.length) return
    try {
      await promotions.registerUsage(actions(given), context)
    } catch (error) {
      logger.warn(
        `Split completion: the use of ${given.join(", ")} could not be counted again for cart ${shippedCartId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
    // cleared even when it could not be counted: a mark left behind would stop the next attempt from giving it back.
    // Not clearing it must not fail the customer either: the shipped order exists by now.
    try {
      await writeOnCart(container, pickupCartId, RELEASED_USES_KEY, [])
    } catch (error) {
      logger.warn(
        `Split completion: the mark of the given back use of ${given.join(", ")} stayed on pickup cart ${pickupCartId}, and the next attempt takes it as still given back: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  const missing = async () => {
    const discounted = codesWithDiscount(await loadCart(container, pickupCartId))
    return codes.filter((code) => !discounted.has(code))
  }

  const assertDiscounted = async () => {
    const lost = await missing()
    if (lost.length) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `The code ${lost.join(", ")} no longer discounts the pickup cart ${pickupCartId}; no pickup order is made at a higher price`
      )
    }
  }

  if (counting.length) await promotions.revertUsage(actions(counting), context)

  try {
    // inside the try: a use given back and not marked is counted again right away
    if (counting.length) await writeOnCart(container, pickupCartId, RELEASED_USES_KEY, given)
    const lost = await missing()
    if (lost.length) {
      // an earlier re-pricing dropped it while it was used up
      await updateCartPromotionsWorkflow(container).run({
        input: {
          cart_id: pickupCartId,
          promo_codes: lost,
          action: PromotionActions.ADD,
          // the shop payment's amount must follow the total; a shared card payment is fixed, and a refresh would cancel it
          force_refresh_payment_collection: !sharedPayment,
        },
      })
      await assertDiscounted()
    }
  } catch (error) {
    await takeBack()
    throw error
  }

  return { assertDiscounted, takeBack }
}
