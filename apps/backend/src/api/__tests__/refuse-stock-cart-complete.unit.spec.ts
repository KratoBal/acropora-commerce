import middlewares from "../middlewares"
import { refuseStockCartComplete } from "../refuse-stock-cart-complete"

/**
 * MEDUSA'S STOCK COMPLETION ROUTE IS REFUSED (card ae3b5c4d; barracuda 77479, point 2). What must fail: the route answering an order
 * (a cart placed with cash on delivery at the prices of its last refresh, with no re-pricing and no gates, by anyone holding the
 * publishable key); the refusal calling `next`; the route left without the guard; the real door, `complete-split`, caught by the
 * refusal (the matcher is an exact path: `complete` is not `complete-split`).
 */
describe("the stock cart completion route", () => {
  const call = () => {
    const res = { statusCode: 0, body: undefined as unknown, status(c: number) { this.statusCode = c; return this }, json(b: unknown) { this.body = b } }
    const next = jest.fn()
    refuseStockCartComplete({} as never, res as never, next)
    return { res, next }
  }

  it("answers 404, names the route that exists, and does not go on", () => {
    const { res, next } = call()
    expect(res.statusCode).toBe(404)
    expect(JSON.stringify(res.body)).toContain("complete-split")
    expect(next).not.toHaveBeenCalled()
  })

  it("guards POST /store/carts/:id/complete, and not complete-split", () => {
    const route = (matcher: string) =>
      middlewares.routes?.find((r) => r.matcher === matcher && ((r as { methods?: string[] }).methods ?? []).includes("POST"))
    expect(route("/store/carts/:id/complete")?.middlewares).toContain(refuseStockCartComplete)
    expect(route("/store/carts/:id/complete-split")?.middlewares ?? []).not.toContain(refuseStockCartComplete)
  })
})
