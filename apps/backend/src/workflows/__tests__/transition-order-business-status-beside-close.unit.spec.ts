import { Modules } from "@medusajs/framework/utils"
import { asValue, createContainer } from "awilix"

const cancelRun = jest.fn()
jest.mock("@medusajs/medusa/core-flows", () => ({
  ...jest.requireActual("@medusajs/medusa/core-flows"),
  cancelOrderWorkflow: jest.fn(() => ({ run: cancelRun })),
}))

import { GIFT_CARD_MODULE } from "../../modules/gift-card"
import { ORDER_BUSINESS_STATUS_MODULE } from "../../modules/order-business-status"
import { transitionOrderBusinessStatusWorkflow } from "../transition-order-business-status"

/*
  A STEP PRESSED WHILE "SIKERTELENÜL LEZÁRT" IS RUNNING (card 7b11a5c8). The close cancels the order under the payment lock and moves the
  status after it. The real workflow for both; the close is held at a named point while the other step is pressed.

  WHAT TURNS THIS RED: "Visszaigazolva" or "Készletezés" taking a canceled order on, whichever side of the close's own move it lands; a step
  waiting for a lock its own request holds (the lock here lets nobody in twice, and the test would time out).
*/
const gate = () => {
  let open = () => {}
  const opened = new Promise<void>((resolve) => (open = resolve))
  return { open, opened }
}
const pause = () => new Promise((resolve) => setTimeout(resolve, 50))

type Hold = "cancel" | "close_move" | "seen"
const shop = (hold?: Hold) => {
  const state = { order: "pending", business: "pending_processing", locks: 0 }
  const reached = gate()
  const release = gate()
  const holdAt = async (where: Hold) => {
    if (where !== hold) return
    reached.open()
    await release.opened
  }
  cancelRun.mockReset().mockImplementation(async () => {
    await holdAt("cancel")
    state.order = "canceled"
  })
  const queues = new Map<string, Promise<unknown>>()
  const container = createContainer()
  container.register({
    logger: asValue({ info: () => {}, warn: () => {}, error: () => {} }),
    query: asValue({
      graph: async () => ({
        data: [{ id: "order_1", status: state.order, metadata: {}, fulfillments: [], credit_lines: [], payment_collections: [] }],
      }),
    }),
    [Modules.ORDER]: asValue({ updateOrders: async () => {} }),
    [GIFT_CARD_MODULE]: asValue({ recallPurchasedGiftCard: async () => ({ action: "none" }) }),
    [ORDER_BUSINESS_STATUS_MODULE]: asValue({
      assertTransitionAllowed: async () => {},
      listOrderBusinessStatusModels: async () => [{ status: state.business }],
      // as the service: bound to the status the check saw
      transitionOrderBusinessStatus: async (move: { to: string; seen?: string | null }) => {
        if (move.to === "closed_unsuccessfully") await holdAt("close_move")
        else await holdAt("seen")
        if (move.seen !== undefined && move.seen !== state.business) throw new Error("közben megváltozott")
        state.business = move.to
        return { id: "obs_1", status: move.to }
      },
    }),
    [Modules.LOCKING]: asValue({
      execute: (key: string, job: () => Promise<unknown>) => {
        state.locks++
        const run = (queues.get(key) ?? Promise.resolve()).then(job)
        queues.set(key, run.catch(() => {}))
        return run
      },
    }),
  })
  // the workflow engine rejects with a plain object: the message, or "moved"
  const press = (to: string) =>
    transitionOrderBusinessStatusWorkflow(container as never)
      .run({ input: { order_id: "order_1", to: to as never, actor: "admin", source: "admin" } })
      .then(
        () => "moved",
        (error: { message?: string }) => String(error?.message ?? error),
      )
  return { state, press, reached: reached.opened, release: release.open }
}

describe("a step pressed while the unsuccessful close is running", () => {
  it.each(["confirmed", "stocking"])("%s, during the cancel: waits for it and is refused", async (to) => {
    const { state, press, reached, release } = shop("cancel")
    const close = press("closed_unsuccessfully")
    await reached
    const step = press(to)
    await pause()
    release()
    expect(await step).toMatch(/le van mondva|le lett mondva/)
    expect(await close).toBe("moved")
    expect(state).toMatchObject({ order: "canceled", business: "closed_unsuccessfully" })
  })

  it.each(["confirmed", "stocking"])("%s, between the cancel and the close's own move: refused, though the status still reads as in progress", async (to) => {
    const { state, press, reached, release } = shop("close_move")
    const close = press("closed_unsuccessfully")
    await reached
    expect(state.business).toBe("pending_processing")
    expect(await press(to)).toMatch(/le van mondva/)
    release()
    expect(await close).toBe("moved")
    expect(state.business).toBe("closed_unsuccessfully")
  })

  it("the status moved after the check: the move is bound to what the check saw", async () => {
    const { state, press, reached, release } = shop("seen")
    const step = press("stocking")
    await reached
    state.business = "closed_unsuccessfully"
    release()
    expect(await step).toMatch(/közben megváltozott/)
    expect(state.business).toBe("closed_unsuccessfully")
  })

  it("alone, each step goes through and takes the lock once: it never waits for itself", async () => {
    const { state, press } = shop()
    for (const to of ["confirmed", "stocking", "closed_unsuccessfully"]) {
      state.locks = 0
      expect(await press(to)).toBe("moved")
      expect(state.locks).toBe(1)
    }
    // no money and no way back in these: no lock
    state.locks = 0
    expect(await press("ready_for_pickup")).toBe("moved")
    expect(state.locks).toBe(0)
  })
})
