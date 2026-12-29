/**
 * WHAT A THROWN VALUE SAYS (test shop, 2026-12-29: a refused capture told the operator "[object Object]"). Medusa's
 * workflow engine rethrows a failed step's error as a PLAIN OBJECT (`serializeError`: message, name, stack and the
 * error's own fields), so `error instanceof Error` is false there and `String(error)` says nothing. Read the message
 * from either shape.
 */
export const errorText = (error: unknown): string => {
  const message = (error as { message?: unknown } | null | undefined)?.message
  if (typeof message === "string") return message
  return typeof error === "object" ? "" : String(error)
}

/** The provider's own code on the thrown value (Stripe's `card_declined`, `charge_expired_for_capture`), else empty. */
export const errorCode = (error: unknown): string => {
  const code = (error as { code?: unknown } | null | undefined)?.code
  return typeof code === "string" ? code : ""
}
