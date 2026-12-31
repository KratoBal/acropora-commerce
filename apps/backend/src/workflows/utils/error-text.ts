/**
 * WHAT A THROWN VALUE SAYS (test shop, 2026-12-29: a refused capture told the operator "[object Object]"). Up to 2.24,
 * Medusa's workflow engine rethrew a failed step's error as a PLAIN OBJECT (`serializeError`: message, name, stack and
 * the error's own fields), where `error instanceof Error` is false and `String(error)` says nothing; 2.25 rebuilds an
 * Error. Read the message from either shape.
 */
export const errorText = (error: unknown): string => {
  const message = (error as { message?: unknown } | null | undefined)?.message
  if (typeof message === "string") return causeOf(message)
  return typeof error === "object" ? "" : causeOf(String(error))
}

/**
 * A DATABASE FAILURE CARRIES THE WHOLE STATEMENT, values and all, before the cause: knex writes the SQL, then " - ",
 * then what went wrong, and Medusa only rewrites five kinds of it (a deadlock or a lost connection goes through as it
 * is). The statement of a cart completion holds the buyer's email, name and address, so only the cause is kept, for the
 * log and for the operator alike (barracuda, #1340).
 */
const STATEMENT = /^\s*(insert\s+into\b|delete\s+from\b|update\s+\S+\s+set\b|(select|with)\b[\s\S]*?\bfrom\b)/i

const causeOf = (message: string): string => {
  if (!STATEMENT.test(message)) return message
  const at = message.lastIndexOf(" - ")
  return at < 0 ? "a database statement failed" : message.slice(at + 3)
}

/** The provider's own code on the thrown value (Stripe's `card_declined`, `charge_expired_for_capture`), else empty. */
export const errorCode = (error: unknown): string => {
  const code = (error as { code?: unknown } | null | undefined)?.code
  return typeof code === "string" ? code : ""
}
