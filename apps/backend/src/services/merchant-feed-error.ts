import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * WHAT A PUBLIC FEED SAYS WHEN IT CANNOT BE BUILT (K21 security list, D3; acrobot 74761). The two feeds are public URLs (the Merchant Center and Meta fetch them, no key). A configuration
 * error carries a sentence for the OPERATOR (which setting is missing or wrong): sent to the caller it tells a stranger how the shop is configured. Outward: one general sentence and
 * 503; the detail goes to the server log, with the route, so the operator still finds it.
 */
export const FEED_UNAVAILABLE_MESSAGE = "A feed most nem érhető el."

export const respondFeedUnavailable = (req: MedusaRequest, res: MedusaResponse, error: Error): void => {
  try {
    const logger = req.scope.resolve<{ error: (message: string) => void }>("logger")
    logger.error(`[feed] ${req.path ?? "?"}: ${error.message}`)
  } catch {
    // no logger in this scope: the answer is still the general one, never the detail
  }
  res.status(503).json({ message: FEED_UNAVAILABLE_MESSAGE })
}
