import type {
  AuthenticatedMedusaRequest,
  MedusaNextFunction,
  MedusaResponse,
} from "@medusajs/framework/http"

import { prepareOrderCancel } from "../workflows/utils/order-cancel-guard"
import { orderCancelOperations } from "../workflows/utils/order-cancel-guard-operations"

/**
 * MEDUSA'S OWN CANCEL CAN STILL FAIL after the guard took the sold gift card back, and its error knows nothing of the card: the note
 * goes on the end of that answer's sentence (card 2f06b6cb). A cancel that went through is answered as it is.
 */
const noteOnRefusal = (res: MedusaResponse, note: string) => {
  const json = res.json.bind(res)
  res.json = ((body: unknown) => {
    const message = (body as { message?: unknown } | null | undefined)?.message
    if (res.statusCode < 400 || typeof message !== "string") return json(body)
    return json({ ...(body as object), message: `${message.replace(/[.\s]+$/, "")}.${note}` })
  }) as typeof res.json
}

/**
 * Before Medusa cancels an order, its captured money is refunded with a call
 * that fails loudly (Medusa's own refund inside the cancel swallows a failure),
 * and a mixed cart's shipped order is not canceled while the pickup part still
 * rides on its hold. See `prepareOrderCancel`.
 */
export const refundBeforeOrderCancel = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) => {
  let result: Awaited<ReturnType<typeof prepareOrderCancel>>
  try {
    result = await prepareOrderCancel(
      req.params.id,
      orderCancelOperations(req.scope, req.auth_context?.actor_id)
    )
  } catch (error) {
    res.status(400).json({
      type: "not_allowed",
      message: `A rendelés nincs törölve: ${(error as Error)?.message ?? error}`,
    })
    return
  }
  if (result.action === "refuse") {
    res.status(400).json({ type: "not_allowed", message: result.message })
    return
  }
  if (result.cardNote) noteOnRefusal(res, result.cardNote)
  next()
}
