jest.mock("../../workflows/utils/order-cancel-guard", () => ({
  prepareOrderCancel: jest.fn(),
}))
jest.mock("../../workflows/utils/order-cancel-guard-operations", () => ({
  orderCancelOperations: jest.fn(() => ({})),
}))

import { prepareOrderCancel } from "../../workflows/utils/order-cancel-guard"
import middlewares from "../middlewares"
import { refundBeforeOrderCancel } from "../refund-before-order-cancel"

const decide = prepareOrderCancel as jest.Mock

const call = async () => {
  const res = {
    statusCode: 0,
    sent: undefined as unknown,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(b: unknown) {
      this.sent = b
    },
  }
  const next = jest.fn()
  await refundBeforeOrderCancel(
    { params: { id: "order_1" }, scope: {}, auth_context: { actor_id: "user_1" } } as never,
    res as never,
    next
  )
  return { res, next }
}

/**
 * MI PIROSÍT: ha egy elutasított vagy hibás előkészítés után a Medusa törlése
 * mégis lefutna; ha egy rendben lévő nem futna le; ha az őr nincs a törlés útján; ha a Medusa saját lemondásának
 * hibája nem mondja meg, mi lett az eladott ajándékkártyával, vagy egy sikeres válasz megváltozik.
 */
describe("the admin order cancel", () => {
  it("a refusal stops with 400, the cancel does not run", async () => {
    decide.mockResolvedValueOnce({ action: "refuse", message: "A rendelés nincs törölve: x" })
    const { res, next } = await call()
    expect([res.statusCode, next.mock.calls.length]).toEqual([400, 0])
  })

  it("a failure stops with 400 too", async () => {
    decide.mockRejectedValueOnce(new Error("query down"))
    const { res, next } = await call()
    expect([res.statusCode, next.mock.calls.length]).toEqual([400, 0])
  })

  it("a prepared cancel runs", async () => {
    decide.mockResolvedValueOnce({ action: "pass", refunded: [] })
    const { res, next } = await call()
    expect([res.statusCode, next.mock.calls.length]).toEqual([0, 1])
  })

  it("Medusa's own refusal after it says what happened to the sold gift card; a good answer and an order without one stay as they are", async () => {
    const answered = async (cardNote: string | undefined, status: number, body: unknown) => {
      decide.mockResolvedValueOnce({ action: "pass", refunded: [], cardNote })
      const { res } = await call()
      res.status(status).json(body)
      return [res.statusCode, res.sent]
    }
    const note = " A kiadott ajándékkártya már ki van kapcsolva."
    const refused = { type: "not_allowed", message: "All fulfillments must be canceled." }
    expect(await answered(note, 400, refused)).toEqual([
      400,
      { type: "not_allowed", message: "All fulfillments must be canceled. A kiadott ajándékkártya már ki van kapcsolva." },
    ])
    expect(await answered(note, 500, { message: "down" })).toEqual([500, { message: "down. A kiadott ajándékkártya már ki van kapcsolva." }])
    expect(await answered(undefined, 400, refused)).toEqual([400, refused])
    const good = { order: { id: "order_1" }, message: "ok" }
    expect(await answered(note, 200, good)).toEqual([200, good])
  })

  it("guards the admin cancel route", () => {
    const route = middlewares.routes?.find(
      (r) =>
        r.matcher === "/admin/orders/:id/cancel" &&
        ((r as { methods?: string[] }).methods ?? []).includes("POST")
    )
    expect(route?.middlewares).toContain(refundBeforeOrderCancel)
  })
})
