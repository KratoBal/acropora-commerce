import middlewares from "../middlewares"
import { phoneBeforeCardSession, phoneBeforeCardStart, phoneBeforePlaceOrder } from "../require-delivery-phone"
import { DELIVERY_PHONE_MISSING_MESSAGE } from "../../workflows/utils/delivery-phone"
import { SHIPPING_OPTION_ROLE_BINDINGS } from "../../workflows/utils/shipping-option-roles"
import { STRIPE_PROVIDER_ID } from "../../workflows/utils/stripe-config"

const FOXPOST = SHIPPING_OPTION_ROLE_BINDINGS.find((b) => b.env === "ACROPORA_SO_FOXPOST")!.id

const cartRow = (phone: string | null) => ({
  id: "cart_1",
  shipping_address: { phone },
  billing_address: null,
  shipping_methods: [{ shipping_option_id: FOXPOST }],
  payment_collection: null,
})

const call = async (mw: typeof phoneBeforeCardStart, phone: string | null, body?: unknown) => {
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
  const graph = async ({ entity }: { entity: string }) => ({ data: [entity === "payment_collection" ? { id: "pc_1", cart: { id: "cart_1" } } : cartRow(phone)] })
  await mw({ params: { id: "cart_1" }, body, scope: { resolve: () => ({ graph }) } } as never, res as never, next)
  return { res, next }
}

/** MI PIROSÍT: ha egy útvonalon nem állna az őr, vagy szám nélkül a következő lépés (PaymentIntent, leadás) lefutna. */
describe("the delivery phone net on the store routes", () => {
  it("without a phone: 400 with the coded sentence, the route does not run", async () => {
    for (const mw of [phoneBeforeCardStart, phoneBeforePlaceOrder]) {
      const { res, next } = await call(mw, null)
      expect(res.statusCode).toBe(400)
      expect((res.sent as { message: string }).message).toBe(DELIVERY_PHONE_MISSING_MESSAGE)
      expect(next).not.toHaveBeenCalled()
    }
    const session = await call(phoneBeforeCardSession, null, { provider_id: STRIPE_PROVIDER_ID })
    expect(session.res.statusCode).toBe(400)
    expect(session.next).not.toHaveBeenCalled()
  })

  it("with a phone the route runs; a cash-on-delivery session is not stopped here", async () => {
    for (const mw of [phoneBeforeCardStart, phoneBeforePlaceOrder]) {
      expect((await call(mw, "+36201234567")).next).toHaveBeenCalledTimes(1)
    }
    expect((await call(phoneBeforeCardSession, null, { provider_id: "pp_acropora_cod" })).next).toHaveBeenCalledTimes(1)
  })

  it("stands on stripe-start, complete-split and the payment session route", () => {
    const on = (matcher: string) =>
      (middlewares.routes ?? []).find((r) => r.matcher === matcher && ((r as { methods?: string[] }).methods ?? (r as { method?: string | string[] }).method ?? []).includes("POST"))
        ?.middlewares
    expect(on("/store/carts/:id/stripe-start")).toContain(phoneBeforeCardStart)
    expect(on("/store/carts/:id/complete-split")).toContain(phoneBeforePlaceOrder)
    expect(on("/store/payment-collections/:id/payment-sessions")).toContain(phoneBeforeCardSession)
  })
})
