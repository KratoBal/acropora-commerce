import { getHttpResponseFromError } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { GoogleLoginError } from "../complete"
import { googleCompleteError } from "../complete-error"

/**
 * THE ANSWER OF A FAILED COMPLETE (Balázs's real sign-in 2026-12-16 17:38 UTC). What must fail: a rule's refusal losing its own code; an unexpected failure
 * answering with its message or stack (internal details) or without a code; the error's CLASS NAME in the answer's code (it ends up in an address: the general `unexpected`
 * is all the visitor gets, the kind goes to the log only); an unexpected failure that is not marked for the log; a refusal that is marked for the log.
 */
describe("googleCompleteError", () => {
  it.each(["not_google", "no_email", "no_account"] as const)(
    "a rule's refusal (%s) keeps its code and its sentence, and is not logged as unexpected",
    (code) => {
      const { answer, kind } = googleCompleteError(new GoogleLoginError(code, "A sentence."))
      expect(kind).toBeUndefined()
      expect(answer.type).toBe(MedusaError.Types.NOT_ALLOWED)
      expect(answer.code).toBe(code)
      expect(answer.message).toBe("A sentence.")
    }
  )

  it("any other failure: a stable sentence and the GENERAL code, the kind only for the log, the real message stays out", () => {
    class WeirdFailure extends Error {
      constructor() {
        super("secret detail at anna@example.hu with token TOKEN-ZZ9")
        this.name = "Weird_Failure-2"
      }
    }
    const { answer, kind } = googleCompleteError(new WeirdFailure())
    expect(kind).toBe("weirdfailure")
    expect(answer.code).toBe("unexpected")
    expect(answer.message).toBe("The sign-in could not be completed.")
    expect(JSON.stringify(answer)).not.toContain("anna@example.hu")
    expect(JSON.stringify(answer)).not.toContain("TOKEN-ZZ9")
    // the class name is not in the answer at all
    expect(JSON.stringify(answer)).not.toMatch(/weird/i)
  })

  it("a thrown non-Error and a nameless one get the kind `unknown` (for the log) and the same general code", () => {
    const boom = googleCompleteError("boom")
    expect(boom.answer.code).toBe("unexpected")
    expect(boom.kind).toBe("unknown")
    const nameless = new Error("x")
    nameless.name = "123"
    const odd = googleCompleteError(nameless)
    expect(odd.answer.code).toBe("unexpected")
    expect(odd.kind).toBe("unknown")
  })

  it("the HTTP answer carries the code in the body", () => {
    const refusal = getHttpResponseFromError(
      googleCompleteError(new GoogleLoginError("no_email", "Google gave no email address.")).answer
    )
    expect(refusal.body.code).toBe("no_email")
    expect(refusal.statusCode).toBe(400)
    const unexpected = getHttpResponseFromError(googleCompleteError(new TypeError("x")).answer)
    expect(unexpected.body.code).toBe("unexpected")
    expect(unexpected.statusCode).toBe(500)
  })
})
