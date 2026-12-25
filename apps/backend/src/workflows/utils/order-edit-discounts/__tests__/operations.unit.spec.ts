import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

const addActions = jest.fn(async () => ({}))
jest.mock("@medusajs/medusa/core-flows", () => ({
  createOrderChangeActionsWorkflow: () => ({ run: addActions }),
}))

import { keepDiscountsOnEdit } from "../operations"

/*
  WHAT IS WRITTEN ON THE OPEN EDIT (card 8580f7f4). RED: nothing is written although a discounted line lost a piece, the edit that
  carries its promotions over is written on too, or a switched off coupon is not looked up.
*/
const world = (change: Record<string, unknown> | null, pieces = 1) => {
  const listPromotions = jest.fn(async () => [{ id: "promo_1", type: "standard", application_method: { type: "percentage" } }])
  const container = {
    resolve: (name: string) => {
      if (name === ContainerRegistrationKeys.QUERY)
        return {
          graph: async ({ entity }: { entity: string }) =>
            entity === "order_change"
              ? { data: change ? [change] : [] }
              : {
                  data: [
                    {
                      id: "order_1",
                      items: [{ id: "a", quantity: 3, unit_price: 1000, adjustments: [{ amount: 300, promotion_id: "promo_1", code: "PCT" }] }],
                    },
                  ],
                },
        }
      if (name === Modules.ORDER) return { previewOrderChange: async () => ({ items: [{ id: "a", quantity: pieces, unit_price: 1000 }] }) }
      if (name === Modules.PROMOTION) return { listPromotions }
      throw new Error(`not resolvable in this test: ${name}`)
    },
  } as never
  return { container, listPromotions }
}
const edit = { id: "ordch_1", version: 2, change_type: "edit", status: "requested" }

describe("keepDiscountsOnEdit", () => {
  beforeEach(() => {
    addActions.mockClear()
  })

  it("puts the line's new discount on the open edit, a switched off coupon read too", async () => {
    const { container, listPromotions } = world(edit)
    expect(await keepDiscountsOnEdit(container, "order_1")).toBe(1)
    expect(listPromotions).toHaveBeenCalledWith({ id: ["promo_1"] }, { relations: ["application_method"], withDeleted: true })
    expect(addActions).toHaveBeenCalledWith({
      input: [
        {
          order_change_id: "ordch_1",
          order_id: "order_1",
          version: 2,
          action: "ITEM_ADJUSTMENTS_REPLACE",
          details: { reference_id: "a", adjustments: [expect.objectContaining({ item_id: "a", amount: 100, code: "PCT" })] },
        },
      ],
    })
  })

  it("writes over an earlier answer on the same edit, even when the pieces are back", async () => {
    expect(await keepDiscountsOnEdit(world(edit, 3).container, "order_1")).toBe(0)
    const again = { ...edit, actions: [{ action: "ITEM_UPDATE" }, { action: "ITEM_ADJUSTMENTS_REPLACE" }] }
    expect(await keepDiscountsOnEdit(world(again, 3).container, "order_1")).toBe(1)
    expect(addActions).toHaveBeenCalledTimes(1)
  })

  it("writes nothing without an open edit, and on an edit Medusa computes the promotions of", async () => {
    for (const change of [null, { ...edit, change_type: "return" }, { ...edit, carry_over_promotions: true }])
      expect(await keepDiscountsOnEdit(world(change).container, "order_1")).toBe(0)
    expect(addActions).not.toHaveBeenCalled()
  })
})
