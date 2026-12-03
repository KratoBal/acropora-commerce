import { getHttpResponseFromError } from "@medusajs/framework/http"
import { MedusaError, serializeError } from "@medusajs/framework/utils"

import { answerRefusal } from "../refusal"

/**
 * WHAT `answerRefusal` ANSWERS. What must fail: a serialized CONFLICT (a
 * workflow's) left to the handler; a plain object with `type: "conflict"` that
 * is not a MedusaError answered as one; any other MedusaError answered here.
 */
const res = () => {
  const sent: unknown[] = []
  const statuses: number[] = []
  const r = {
    json: (body: unknown) => void sent.push(body),
    status: (code: number) => {
      statuses.push(code)
      return r
    },
  }
  return { sent, statuses, r }
}

describe("answerRefusal", () => {
  const sentence = "Ez a rendelés nem előre utalással fizet."

  it("the handler's own mapping loses the sentence for both shapes: this is why it exists", () => {
    const error = new MedusaError(MedusaError.Types.CONFLICT, sentence)
    expect(getHttpResponseFromError(error).body.message).not.toBe(sentence)
    expect(getHttpResponseFromError(serializeError(error)).body.message).not.toBe(sentence)
  })

  it.each([
    ["an instance", new MedusaError(MedusaError.Types.CONFLICT, sentence)],
    ["a serialized one", serializeError(new MedusaError(MedusaError.Types.CONFLICT, sentence))],
  ])("answers %s with 409 and its sentence", (_name, error) => {
    const { sent, statuses, r } = res()
    expect(answerRefusal(r as never, error)).toBe(true)
    expect(statuses).toEqual([409])
    expect(sent).toEqual([{ type: "conflict", code: "refused", message: sentence }])
  })

  it.each([
    ["a NOT_FOUND", new MedusaError(MedusaError.Types.NOT_FOUND, "x")],
    ["a plain Error", new Error("x")],
    ["a look-alike object", { type: "conflict", message: "x" }],
  ])("leaves %s to the handler", (_name, error) => {
    const { sent, statuses, r } = res()
    expect(answerRefusal(r as never, error)).toBe(false)
    expect([statuses, sent]).toEqual([[], []])
  })
})

/**
 * THE REFUSAL'S CODE (t-20261203-backend-4xx-kod). The admin routes (the OS) always answered `code: "refused"` and must keep doing
 * so; only a STORE route that shows the refusal to the customer passes the refusal's own code on (`keepCode`). What must fail: an
 * admin route's code changing (the OS reads it); a store route losing the code (the English shop then shows the Hungarian
 * sentence), for an instance or a serialized error; an empty or non-string code reaching the answer.
 */
describe("answerRefusal's code", () => {
  const sentence = "Ez a fizetési link lejárt. Írj nekünk, és segítünk."
  const withCode = (code?: string) => new MedusaError(MedusaError.Types.CONFLICT, sentence, code)

  it("without the option the code stays `refused`, even when the refusal has its own (the admin routes)", () => {
    const { sent, r } = res()
    expect(answerRefusal(r as never, withCode("payment_link_expired"))).toBe(true)
    expect(sent).toEqual([{ type: "conflict", code: "refused", message: sentence }])
  })

  it.each([
    ["an instance", withCode("payment_link_expired")],
    ["a serialized one", serializeError(withCode("payment_link_expired"))],
  ])("with keepCode the refusal's own code is the answer's code (%s)", (_name, error) => {
    const { sent, r } = res()
    expect(answerRefusal(r as never, error, { keepCode: true })).toBe(true)
    expect(sent).toEqual([{ type: "conflict", code: "payment_link_expired", message: sentence }])
  })

  it.each([["no code", withCode()], ["a blank code", withCode("  ")]])(
    "a refusal with %s still answers `refused`",
    (_name, error) => {
      const { sent, r } = res()
      answerRefusal(r as never, error, { keepCode: true })
      expect(sent).toEqual([{ type: "conflict", code: "refused", message: sentence }])
    }
  )
})

