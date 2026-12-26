import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { asValue, createContainer } from "awilix"

import { ORDER_BUSINESS_STATUS_MODULE } from "../../modules/order-business-status"
import { transitionOrderBusinessStatusWorkflow } from "../transition-order-business-status"
import { recordTransferRefund, TRANSFER_REFUND_METADATA_KEY } from "../utils/transfer-refund-mark"

/*
  WHAT TURNS THIS RED (card 33b57a00): "Visszautaltuk" and the reopening of a returned parcel's order pressed at once both going
  through, so goods whose price went back are prepared again. The real workflow and the real record, one lock between them; the
  first of the two is held in the middle of its write while the second is pressed.
*/
const NOW = new Date("2026-12-25T11:00:00.000Z")
const input = { amount: 5000, refunded_on: "2026-12-25", by: "Balázs" }

const gate = () => {
  let open = () => {}
  const opened = new Promise<void>((resolve) => (open = resolve))
  return { open, opened }
}
const pause = () => new Promise((resolve) => setTimeout(resolve, 50))

/** One returned parcel's order; `held` names the write that waits for the gate. */
const shop = (held: "record" | "reopen") => {
  const state = { business: "closed_unsuccessfully", metadata: {} as Record<string, unknown> }
  const reached = gate()
  const release = gate()
  const holdIf = async (who: "record" | "reopen") => {
    if (who !== held) return
    reached.open()
    await release.opened
  }
  const queues = new Map<string, Promise<unknown>>()
  const container = createContainer()
  container.register({
    logger: asValue({ info: () => {}, warn: () => {}, error: () => {} }),
    [ContainerRegistrationKeys.QUERY]: asValue({
      graph: async () => ({
        data: [
          {
            id: "order_1",
            status: "pending",
            metadata: { ...state.metadata },
            payment_collections: [
              { payments: [{ provider_id: "pp_acropora_transfer", captures: [{ amount: 5000 }], refunds: [] }] },
            ],
          },
        ],
      }),
    }),
    [ORDER_BUSINESS_STATUS_MODULE]: asValue({
      assertTransitionAllowed: async () => {},
      listOrderBusinessStatusModels: async () => [{ status: state.business }],
      transitionOrderBusinessStatus: async (move: { to: string }) => {
        await holdIf("reopen")
        state.business = move.to
        return { id: "obs_1", status: move.to }
      },
    }),
    [Modules.ORDER]: asValue({
      updateOrders: async (rows: { metadata: Record<string, unknown> }[]) => {
        await holdIf("record")
        Object.assign(state.metadata, rows[0].metadata)
      },
    }),
    [Modules.LOCKING]: asValue({
      execute: (key: string, job: () => Promise<unknown>) => {
        const run = (queues.get(key) ?? Promise.resolve()).then(job)
        queues.set(key, run.catch(() => {}))
        return run
      },
    }),
  })
  const record = () => recordTransferRefund(container as never, "order_1", input, "user_1", NOW)
  // the workflow engine rejects with a plain object: the message, or "moved"
  const reopen = () =>
    transitionOrderBusinessStatusWorkflow(container as never)
      .run({ input: { order_id: "order_1", to: "stocking", actor: "admin", source: "admin" } })
      .then(
        () => "moved",
        (error: { message?: string }) => String(error?.message ?? error),
      )
  return { state, record, reopen, reached: reached.opened, release: release.open }
}

describe("the record of a transfer sent back and the reopening pressed at once", () => {
  it("the record first: the reopening waits for it and is refused", async () => {
    const { state, record, reopen, reached, release } = shop("record")
    const recorded = record()
    await reached
    const reopened = reopen()
    await pause()
    release()

    expect((await recorded).status).toBe("recorded")
    expect(await reopened).toMatch(/átutalás már visszament/)
    expect(state.business).toBe("closed_unsuccessfully")
  })

  it("the reopening first: the record waits for it and finds an order that is no longer called off", async () => {
    const { state, record, reopen, reached, release } = shop("reopen")
    const reopened = reopen()
    await reached
    const recorded = record()
    await pause()
    release()

    expect(await reopened).toBe("moved")
    expect((await recorded).status).toBe("not_called_off")
    expect(state.metadata[TRANSFER_REFUND_METADATA_KEY]).toBeUndefined()
  })
})
