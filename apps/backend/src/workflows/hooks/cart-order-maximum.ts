import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  addToCartWorkflow,
  updateLineItemInCartWorkflow,
} from "@medusajs/medusa/core-flows"

import { holdOnAdd } from "../utils/cart-hold"
import { assertGiftCardAddAllowed } from "../utils/gift-card-purchase-guards"
import {
  releaseOmnibusReferences,
  restoreOmnibusReferences,
  type OmnibusSnapshotUpdate,
} from "../utils/omnibus-line-snapshot"
import { assertOrderMaximum } from "../utils/order-maximum"

/**
 * THE ORDER MAXIMUM ON EVERY WAY INTO THE CART (card 6994c9a3). The two
 * store routes that change a line's quantity both run through these
 * workflows; a hook refuses before anything is written. A workflow hook takes
 * one handler, and neither of these had one.
 */
addToCartWorkflow.hooks.validate(
  async ({ input, cart }, { container }) => {
    // fc2b3d19: a gift card is bought in its own cart; the hook takes one handler, so the rule lives here too
    await assertGiftCardAddAllowed(cart.id, (input.items ?? []) as never, container)
    const added = (input.items ?? []).flatMap((item: any) =>
      item?.variant_id
        ? [
            {
              kind: "add" as const,
              variant_id: item.variant_id as string,
              quantity: Number(item.quantity),
            },
          ]
        : []
    )
    await assertOrderMaximum(container, cart.id, added)
    const variantIds = added.map((change) => change.variant_id)
    // V2.3 (card 52024fc0): a unique piece is held for this cart, or refused when
    // another cart holds it. After the maximum, so a refused line makes no hold.
    await holdOnAdd(container, cart.id, variantIds)
    // 1451a856: last, after every refusal: the added variants' lines can take the new item (see the function)
    const released = await releaseOmnibusReferences(
      cart.id,
      variantIds,
      container,
      container.resolve(ContainerRegistrationKeys.LOGGER)
    )
    return new StepResponse(undefined, released)
  },
  // a later step of the add failed: the lines get their reference back
  async (released: OmnibusSnapshotUpdate[] | undefined, { container }) => {
    await restoreOmnibusReferences(released, container)
  }
)

updateLineItemInCartWorkflow.hooks.validate(
  async ({ input, cart }, { container }) => {
    const quantity = Number(input.update?.quantity)
    if (!Number.isFinite(quantity)) return
    await assertOrderMaximum(container, cart.id, [
      { kind: "set", line_id: input.item_id, quantity },
    ])
  }
)
