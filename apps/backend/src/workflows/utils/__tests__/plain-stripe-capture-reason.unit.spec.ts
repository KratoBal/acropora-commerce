import { MedusaError, serializeError } from "@medusajs/framework/utils"
import { createStep, createWorkflow, StepResponse } from "@medusajs/framework/workflows-sdk"

import { errorText } from "../error-text"
import { capturePlainStripePayment } from "../plain-stripe-capture"
import type { CapturePaymentSide, SharedCaptureOperations } from "../shared-stripe-capture"
import { STRIPE_PROVIDER_ID } from "../stripe-config"

/*
  A REFUSED CAPTURE SAYS WHY (test shop, 2026-12-29: the operator read "A szolgáltató válasza: [object Object]"). The
  capture runs in a Medusa workflow, and up to 2.24 `run()` rethrew the step's error as a plain object, not an Error;
  from 2.25 it rebuilds an Error. So these go through a REAL workflow, and the plain object has its own case below: a
  test that only throws `new Error` itself passes on the broken code.
*/
let thrown: Error
const refuse = createStep("refuse-capture-for-the-spec", async () => {
  if (thrown) throw thrown
  return new StepResponse(null)
})
const refusedCapture = createWorkflow("refused-capture-for-the-spec", () => {
  refuse()
})

const side: CapturePaymentSide = {
  order_id: "order_plain",
  total: 33490,
  currency_code: "huf",
  payment: {
    id: "pay_plain",
    amount: 33490,
    captured: 0,
    provider_id: STRIPE_PROVIDER_ID,
    data: { id: "pi_plain" },
  },
}

const sentenceFor = async (error: Error) => {
  thrown = error
  const ops: SharedCaptureOperations = {
    loadPair: async () => ({ shipped: side, pickup: null }),
    setPaymentData: async () => {},
    capture: async () => {
      await refusedCapture({} as never).run()
    },
  }
  return capturePlainStripePayment("order_plain", ops).then(
    () => "captured",
    (refusal: Error) => refusal.message
  )
}

// the shape of the Stripe SDK's error: an Error with its own `code` and `type`
const stripeError = (message: string, code: string) => Object.assign(new Error(message), { code, type: "StripeInvalidRequestError" })

describe("a refused capture, thrown through a Medusa workflow", () => {
  it("comes back from a real workflow, and still says what the provider said", async () => {
    thrown = new MedusaError(MedusaError.Types.NOT_ALLOWED, "The card payment cannot be captured for 33490 (status canceled)")
    const raw = await refusedCapture({} as never).run().then(
      () => null,
      (error: unknown) => error
    )
    // the engine's shape, pinned: if an upgrade changes it again, this says so
    expect(raw).toBeInstanceOf(Error)
    expect(errorText(raw)).toContain("status canceled")

    const sentence = await sentenceFor(thrown)
    expect(sentence).toContain("A szolgáltató válasza: The card payment cannot be captured for 33490 (status canceled).")
    expect(sentence).not.toContain("[object Object]")
    // a canceled intent is not one of the two named causes: no advice to ask for money again
    expect(sentence).toContain("Nem tudjuk, hogy az összeg")
    expect(sentence).not.toContain("küldj a rendelés oldalán fizetési linket.")
  })

  it("says what the provider said from a serialized error too (a plain object, not an Error)", async () => {
    const plain = serializeError(new MedusaError(MedusaError.Types.NOT_ALLOWED, "The card payment cannot be captured (status canceled)"))
    expect(plain).not.toBeInstanceOf(Error)
    const sentence = await capturePlainStripePayment("order_plain", {
      loadPair: async () => ({ shipped: side, pickup: null }),
      setPaymentData: async () => {},
      capture: async () => {
        throw plain
      },
    }).then(
      () => "captured",
      (refusal: Error) => refusal.message
    )
    expect(sentence).toContain("A szolgáltató válasza: The card payment cannot be captured (status canceled).")
  })

  // barracuda, #1340: a database failure puts the statement, with the buyer's data in it, before the cause
  it("shows a database failure's own words only, never the statement", async () => {
    const sentence = await sentenceFor(
      new Error(`insert into "order" ("email", "first_name") values ('vevo@example.invalid', 'Teszt Elek') - deadlock detected`)
    )
    expect(sentence).toContain("A szolgáltató válasza: deadlock detected.")
    expect(sentence).not.toMatch(/insert into|vevo@example\.invalid|Teszt Elek/)
    expect(sentence).toContain("Nem tudjuk, hogy az összeg a vevő kártyájáról lejött-e")
  })

  it.each([
    ["an expired hold, named by its text", stripeError("This PaymentIntent could not be captured because it has already expired.", "payment_intent_unexpected_state"), "A zárolás lejárt"],
    ["an expired hold, named by its code", stripeError("The capture failed.", "charge_expired_for_capture"), "A zárolás lejárt"],
    ["a declined card, named by its code", stripeError("The capture failed.", "card_declined"), "A kártyát elutasították"],
    ["a lost answer", stripeError("Request timed out", "api_connection_error"), "Nem tudjuk, hogy az összeg"],
  ])("%s", async (_name, error, advice) => {
    expect(await sentenceFor(error)).toContain(advice)
  })
})

describe("errorText", () => {
  it.each([
    [new Error("boom"), "boom"],
    [{ message: "plain" }, "plain"],
    ["words", "words"],
    [{}, ""],
    [null, ""],
    [undefined, "undefined"],
  ] as const)("%p", (input, expected) => {
    expect(errorText(input)).toBe(expected)
  })
})

// the knex shape: the statement, " - ", the cause
describe("errorText and a database statement", () => {
  it.each([
    [`insert into "order" ("email") values ('vevo@example.invalid - x') - deadlock detected`, "deadlock detected"],
    [`select "o".* from "order" as "o" where "o"."email" = 'vevo@example.invalid' - Connection terminated`, "Connection terminated"],
    [`update "cart" set "email" = 'vevo@example.invalid' - canceling statement due to statement timeout`, "canceling statement due to statement timeout"],
    [`delete from "cart" where "email" = 'vevo@example.invalid'`, "a database statement failed"],
  ])("keeps only the cause of %s", (message, cause) => {
    expect(errorText({ message })).toBe(cause)
    expect(errorText(new Error(message))).toBe(cause)
  })

  it.each(["Capture failed - the card was declined", "Update failed - try again", "With this coupon you cannot pay - remove it"])(
    "leaves an ordinary sentence as it is: %s",
    (sentence) => {
      expect(errorText(new Error(sentence))).toBe(sentence)
    }
  )
})
