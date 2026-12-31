/**
 * THE SAME PRODUCT ADDED TWICE IS ONE LINE, ALSO DURING A SALE (card 1451a856). Medusa merges a new item into a line only when their
 * metadata match; during a sale the shop writes the price reference onto the line, so every add opened a new line. The add-to-cart
 * hook takes the reference off first (`releaseOmnibusReferences`); here it runs on a line as the shop's own snapshot leaves it, and
 * Medusa's own merge step follows. What must fail: the reference left on (two lines again); another key taken off with it (a gift
 * card's recipient); a failed release stopping the add; the restore not putting back what was there.
 */
import { getLineItemActionsStep } from "@medusajs/medusa/core-flows"
import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { createMedusaContainer, mergeMetadata, Modules } from "@medusajs/framework/utils"
import { asValue } from "@medusajs/framework/awilix"

import {
  OMNIBUS_LINE_KEY,
  planOmnibusSnapshots,
  releaseOmnibusReferences,
  restoreOmnibusReferences,
} from "../omnibus-line-snapshot"

type Line = { id: string; variant_id: string; quantity: number; unit_price: number; metadata: Record<string, unknown> }

let lines: Line[] = []

/** The cart module as far as these need it, merging metadata the way the module does (an empty text deletes the key). */
const cartModule = {
  listLineItems: async () => structuredClone(lines),
  updateLineItems: async (updates: { id: string; metadata: Record<string, unknown> }[]) => {
    for (const update of updates) {
      const line = lines.find((l) => l.id === update.id)!
      line.metadata = mergeMetadata(line.metadata, update.metadata)
    }
  },
}
const container = createMedusaContainer()
container.register(Modules.CART, asValue(cartModule))
const logger = { error: jest.fn() }

const merge = createWorkflow("test-omnibus-line-merge", (input: { id: string; items: any[] }) =>
  new WorkflowResponse(getLineItemActionsStep(input as never))
)

const add = async (item: Record<string, unknown>) => {
  const { result } = await merge(container).run({ input: { id: "cart_1", items: [item] } })
  return result as { itemsToCreate: unknown[]; itemsToUpdate: { id: string; quantity: unknown }[] }
}

/** A line of a variant on sale, after the cart refresh: the shop's own snapshot wrote the reference onto it. */
const onSale = (metadata: Record<string, unknown> = {}): Line => {
  const line = { id: "item_1", variant_id: "variant_1", quantity: 1, unit_price: 900, metadata, variant: { metadata: { [OMNIBUS_LINE_KEY]: "ref" } } }
  const [update] = planOmnibusSnapshots([line], new Set(["variant_1"]))
  return { id: line.id, variant_id: line.variant_id, quantity: 1, unit_price: 900, metadata: { ...metadata, ...update.metadata } }
}

const release = () => releaseOmnibusReferences("cart_1", ["variant_1"], container, logger)
const second = (more: Record<string, unknown> = {}) => ({ variant_id: "variant_1", quantity: 1, ...more })

it("after the release the second add goes onto the line; without it a second line opened", async () => {
  lines = [onSale()]
  expect((await add(second())).itemsToCreate).toHaveLength(1)

  await release()
  const { itemsToCreate, itemsToUpdate } = await add(second())

  expect(itemsToCreate).toEqual([])
  expect([itemsToUpdate[0].id, Number(itemsToUpdate[0].quantity)]).toEqual(["item_1", 2])
})

it("takes off this key only: another recipient's gift card stays a line of its own", async () => {
  lines = [onSale({ recipient_email: "a@example.test" })]
  await release()

  expect(lines[0].metadata).toEqual({ recipient_email: "a@example.test" })
  expect((await add(second({ metadata: { recipient_email: "b@example.test" } }))).itemsToCreate).toHaveLength(1)
})

it("the restore puts the reference back", async () => {
  lines = [onSale()]
  await restoreOmnibusReferences(await release(), container)

  expect(lines[0].metadata).toEqual({ [OMNIBUS_LINE_KEY]: "ref" })
})

it("a failing read is logged and the add goes on", async () => {
  const broken = createMedusaContainer()
  broken.register(Modules.CART, asValue({ listLineItems: async () => Promise.reject(new Error("db")) }))

  await expect(releaseOmnibusReferences("cart_1", ["variant_1"], broken, logger)).resolves.toEqual([])
  expect(logger.error).toHaveBeenCalledTimes(1)
})
